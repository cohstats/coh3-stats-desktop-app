/**
 * Helpers for the multiplayer maps data file (`mp-maps.json` from the coh3-data repo), which the
 * backend downloads and caches - see `get_coh3_data_file` in `src-tauri/src/coh3_data.rs`.
 *
 * The types only cover the fields the app uses. The full description of the file lives in the
 * coh3-stats frontend repo (`src/explorer/maps/mp-maps-types.ts`), the sector drawing here is a port
 * of `getMpMapSectorPaths` from there.
 */

/** Resources generated per minute. Only the resources the map has are present. */
type MpMapIncomePerMinute = {
  fuel?: number;
  manpower?: number;
  /** Note: the data file uses singular `munition` here. */
  munition?: number;
};

/** A territory sector - its outline as closed loops of world space `[x, y]` coordinates. */
type MpMapSector = {
  id: number;
  isBase: boolean;
  rings: Array<Array<[number, number]>>;
};

type MpMap = {
  id: string;
  /** `mp` = regular multiplayer map, `hoff` = Final Stand (co-op vs AI). */
  category: string;
  isLobbyVisible: boolean;
  /** `1v1`, `2v2`, `3v3`, `4v4`. Null for Final Stand maps. */
  teamLayout: string | null;
  mapSize: { width: number; height: number };
  resources: {
    /** Amount of points per kind, eg. `{ fuel: 6, munitions: 8, strategic: 4 }`. */
    counts: Partial<Record<string, number>>;
    /** Total income of all the capturable points on the map. */
    incomePerMinute: MpMapIncomePerMinute;
  };
  /** Missing in the data files of older patches. */
  sectors?: MpMapSector[];
};

/** The data file - `__meta` plus one entry per map, keyed by the map id (eg. `across_the_rhine_6p`). */
type MpMapsFile = Record<string, MpMap | unknown>;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isPositiveNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

/** An object of numbers, eg. the income per resource - absent keys are fine, other values are not. */
const isNumberRecord = (value: unknown): value is Record<string, number> =>
  isObject(value) &&
  Object.values(value).every((entry) => typeof entry === "number" && Number.isFinite(entry));

/**
 * Whether an entry of the data file has the fields the app reads. Only the top level is checked
 * here, malformed sectors are skipped one by one when they are drawn - see `getMpMapSectorPaths`.
 * The map size sets the layout of the minimap and the incomes feed the comparison with the other
 * maps, a bad value in either would break the map card or skew the levels of the other maps.
 */
const isMpMap = (value: unknown): value is MpMap =>
  isObject(value) &&
  typeof value.id === "string" &&
  isObject(value.mapSize) &&
  isPositiveNumber(value.mapSize.width) &&
  isPositiveNumber(value.mapSize.height) &&
  isObject(value.resources) &&
  isNumberRecord(value.resources.counts) &&
  isNumberRecord(value.resources.incomePerMinute) &&
  (value.sectors === undefined || Array.isArray(value.sectors));

/** Maps of the data file keyed by their id, the `__meta` entry and anything malformed left out. */
const parseMpMapsFile = (file: MpMapsFile | null): Record<string, MpMap> => {
  const maps: Record<string, MpMap> = {};
  if (!file) return maps;

  for (const [id, value] of Object.entries(file)) {
    if (id !== "__meta" && isMpMap(value)) maps[id] = value;
  }
  return maps;
};

/* -------------------------------------------------------------------------- */
/* Sectors                                                                    */
/* -------------------------------------------------------------------------- */

type MpMapSectorPath = {
  id: number;
  isBase: boolean;
  /** `d` attribute of the outline - one closed subpath per ring of the sector. */
  d: string;
};

const isPoint = (value: unknown): value is [number, number] =>
  Array.isArray(value) &&
  value.length >= 2 &&
  Number.isFinite(value[0]) &&
  Number.isFinite(value[1]);

/** A ring which can be drawn - an array of points, at least three of them so it has an area. */
const isDrawableRing = (ring: unknown): ring is Array<[number, number]> =>
  Array.isArray(ring) && ring.length > 2 && ring.every(isPoint);

/**
 * Outlines of the territory sectors in the coordinate system of the minimap image, ie. a viewBox of
 * `0 0 mapSize.width mapSize.height`.
 *
 * The rings are world coordinates centred on `0,0`, so the origin is shifted to the top left corner
 * and the Y axis flipped - in the game world Y grows northwards, on the image it grows downwards.
 */
const getMpMapSectorPaths = (map: Pick<MpMap, "mapSize" | "sectors">): MpMapSectorPath[] => {
  const { width, height } = map.mapSize;
  if (!width || !height) return [];

  return (
    (map.sectors ?? [])
      // A malformed sector is left out on its own, the rest of the map is still drawn.
      .filter((sector) => isObject(sector) && Array.isArray(sector.rings))
      .map((sector) => ({
        id: sector.id,
        isBase: sector.isBase,
        d: sector.rings
          .filter(isDrawableRing)
          .map(
            (ring) => `M${ring.map(([x, y]) => `${x + width / 2} ${height / 2 - y}`).join("L")}Z`,
          )
          .join(""),
      }))
      .filter(({ d }) => d.length > 0)
  );
};

/* -------------------------------------------------------------------------- */
/* Resources compared to the other maps                                       */
/* -------------------------------------------------------------------------- */

type MpMapResource = "fuel" | "munition" | "manpower";

/** Resources in display order, with the point kind which generates them. */
const MP_MAP_RESOURCES: Array<{ resource: MpMapResource; pointKind: string }> = [
  { resource: "fuel", pointKind: "fuel" },
  { resource: "munition", pointKind: "munitions" },
  // The data file calls the manpower points `strategic`.
  { resource: "manpower", pointKind: "strategic" },
];

type MpMapResourceLevel = "veryHigh" | "high" | "medium" | "low" | "veryLow";

/**
 * How far from the typical map a map has to be to count as high / low, and as very high / very low.
 * Most maps sit on the same handful of values (eg. 32 fuel), 10% is enough to leave those at medium
 * while the maps which give noticeably more or less stand out. The outliers are mostly 25% - 50%
 * away from the typical map, those get the "very" levels.
 */
const LEVEL_THRESHOLD = 0.1;
const STRONG_LEVEL_THRESHOLD = 0.25;
/** The income values have rounding errors baked in (eg. `5.001`), a 25% map can come out at 24.99%. */
const LEVEL_EPSILON = 0.005;

type MpMapResourceComparison = {
  resource: MpMapResource;
  /** Income per minute of all the points of the map combined. */
  income: number;
  /** Amount of points generating this resource. */
  pointCount: number;
  /** Median income of the maps of the same team layout - the typical map. */
  median: number;
  /** Difference to the median as a fraction, `0.25` = 25% more than the typical map. */
  difference: number;
  level: MpMapResourceLevel;
};

type MpMapResourceSummary = {
  /** Team layout the map was compared within, eg. `3v3`. */
  teamLayout: string;
  /** Amount of maps it was compared with, the map itself included. */
  comparedMapCount: number;
  resources: MpMapResourceComparison[];
};

/**
 * Maps the comparison runs over: the regular multiplayer maps of a team layout which are in the
 * lobby and have resource points (`hill_400_8p` is in the file but has none).
 */
const getComparableMaps = (maps: Record<string, MpMap>, teamLayout: string): MpMap[] =>
  Object.values(maps).filter(
    (map) =>
      map.category === "mp" &&
      map.teamLayout === teamLayout &&
      map.isLobbyVisible &&
      Object.keys(map.resources.incomePerMinute ?? {}).length > 0,
  );

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

const getLevel = (difference: number): MpMapResourceLevel => {
  if (difference >= STRONG_LEVEL_THRESHOLD - LEVEL_EPSILON) return "veryHigh";
  if (difference >= LEVEL_THRESHOLD - LEVEL_EPSILON) return "high";
  if (difference <= -STRONG_LEVEL_THRESHOLD + LEVEL_EPSILON) return "veryLow";
  if (difference <= -LEVEL_THRESHOLD + LEVEL_EPSILON) return "low";
  return "medium";
};

/**
 * Fuel, munition and manpower income of a map compared to the other maps of the same team layout -
 * 1v1 maps against 1v1 maps and so on, the income of the maps grows with their size.
 *
 * The baseline is the median, not the mean: most maps share the same values and a couple of
 * outliers (eg. a 1v1 map without manpower points) would otherwise drag the mean far enough for the
 * typical map to show up as high or low.
 *
 * Returns null for maps we have nothing to compare with (Final Stand, maps without resources).
 */
const getMpMapResourceSummary = (
  mapId: string,
  maps: Record<string, MpMap>,
): MpMapResourceSummary | null => {
  const map = maps[mapId];
  if (!map || map.category !== "mp" || !map.teamLayout) return null;
  if (Object.keys(map.resources.incomePerMinute ?? {}).length === 0) return null;

  const comparable = getComparableMaps(maps, map.teamLayout);
  // The map itself may not be in the lobby, it is still part of its own comparison.
  if (!comparable.includes(map)) comparable.push(map);
  if (comparable.length < 2) return null;

  const resources = MP_MAP_RESOURCES.map(({ resource, pointKind }) => {
    const income = map.resources.incomePerMinute[resource] ?? 0;
    const typical = median(
      comparable.map((other) => other.resources.incomePerMinute[resource] ?? 0),
    );
    const difference = typical > 0 ? income / typical - 1 : 0;

    return {
      resource,
      income,
      pointCount: map.resources.counts[pointKind] ?? 0,
      median: typical,
      difference,
      level: getLevel(difference),
    };
  });

  return { teamLayout: map.teamLayout, comparedMapCount: comparable.length, resources };
};

/**
 * Formats an income value. The data file has rounding errors baked in (a low fuel point is `5.001`),
 * so anything within a rounding error of an integer is shown as one.
 */
const formatMpMapIncome = (value: number, language?: string): string => {
  const rounded = Math.round(value * 10) / 10;
  return rounded.toLocaleString(language, { maximumFractionDigits: 1 });
};

export {
  MP_MAP_RESOURCES,
  formatMpMapIncome,
  getMpMapResourceSummary,
  getMpMapSectorPaths,
  parseMpMapsFile,
};
export type {
  MpMap,
  MpMapResource,
  MpMapResourceComparison,
  MpMapResourceLevel,
  MpMapResourceSummary,
  MpMapSectorPath,
  MpMapsFile,
};
