import {
  Anchor,
  Title,
  Image,
  Paper,
  Box,
  Group,
  Stack,
  Text,
  Badge,
  Tooltip,
} from "@mantine/core";
import { IconInfoCircle } from "@tabler/icons-react";
import { open as openLink } from "@tauri-apps/plugin-shell";
import { getMapName, getMapsUrlOnCDN } from "../../../utils/utils";
import { GameDataTypes, MapViewSettings } from "../../../game-data-provider/GameData-types";
import { useMapViewSettings, useShowMapSectors } from "../../../game-data-provider/configValues";
import { useContext, useMemo } from "react";
import { Trans, useTranslation } from "react-i18next";
import { MapStatsContext } from "../../../providers/MapStatsProvider";
import { MpMapsContext } from "../../../providers/MpMapsProvider";
import {
  formatMpMapIncome,
  getMpMapResourceSummary,
  getMpMapSectorPaths,
  MpMapResource,
  MpMapResourceComparison,
  MpMapResourceLevel,
  MpMapResourceSummary,
} from "../../../utils/mp-maps";
import config from "../../../config";
import classes from "./map-card.module.css";

const MAP_HEIGHT = 270;
/** Width of the resource panel next to the map, plus the gap between them. */
const RESOURCE_PANEL_WIDTH = 150;
/** Same size as the faction icons of the summary card next to the map. */
const RESOURCE_ICON_SIZE = 35;
const RESOURCE_PANEL_SPACE = RESOURCE_PANEL_WIDTH + 16;

const RESOURCE_ICONS: Record<MpMapResource, string> = {
  fuel: `${config.CDN_ASSETS_HOSTING}/export/icons/common/resources/resource_fuel.webp`,
  munition: `${config.CDN_ASSETS_HOSTING}/export/icons/common/resources/resource_munition.webp`,
  manpower: `${config.CDN_ASSETS_HOSTING}/export/icons/common/resources/resource_manpower.webp`,
};

const LEVEL_COLORS: Record<MpMapResourceLevel, string> = {
  veryHigh: "teal",
  high: "green",
  medium: "gray",
  low: "orange",
  veryLow: "red",
};

/** The resource details only live in the tooltips, so they open on keyboard focus too. */
const TOOLTIP_EVENTS = { hover: true, focus: true, touch: false };

interface MapCardProps {
  gameData: GameDataTypes;
}

const ResourceRow: React.FC<{ entry: MpMapResourceComparison; teamLayout: string }> = ({
  entry,
  teamLayout,
}) => {
  const { t, i18n } = useTranslation("game");
  const language = i18n.language;
  const percent = Math.round(entry.difference * 100);

  return (
    <Tooltip
      withArrow
      multiline
      w={260}
      events={TOOLTIP_EVENTS}
      position="left"
      label={
        <Stack gap={2}>
          <Text size="xs" fw={700}>
            {t(`mapCard.resources.${entry.resource}`)}
          </Text>
          <Text size="xs">
            {t("mapCard.resources.pointsTooltip", {
              count: entry.pointCount,
              income: formatMpMapIncome(entry.income, language),
            })}
          </Text>
          <Text size="xs">
            {t("mapCard.resources.perSideTooltip", {
              income: formatMpMapIncome(entry.income / 2, language),
            })}
          </Text>
          <Text size="xs">
            {t("mapCard.resources.medianTooltip", {
              layout: teamLayout,
              median: formatMpMapIncome(entry.median, language),
              difference: `${percent > 0 ? "+" : ""}${percent.toLocaleString(language)}%`,
            })}
          </Text>
        </Stack>
      }
    >
      <Group
        gap={8}
        wrap="nowrap"
        tabIndex={0}
        className={classes.tooltipTarget}
        data-testid={`map-resource-${entry.resource}`}
      >
        <Image
          src={RESOURCE_ICONS[entry.resource]}
          w={RESOURCE_ICON_SIZE}
          h={RESOURCE_ICON_SIZE}
          alt=""
        />
        <Stack gap={0}>
          <Text size="sm" fw={600} lh={1.2}>
            {t("mapCard.resources.incomePerMinute", {
              value: formatMpMapIncome(entry.income, language),
            })}
          </Text>
          <Badge
            size="sm"
            variant="light"
            color={LEVEL_COLORS[entry.level]}
            data-testid={`map-resource-${entry.resource}-level`}
            data-level={entry.level}
          >
            {t(`mapCard.levels.${entry.level}`)}
          </Badge>
        </Stack>
      </Group>
    </Tooltip>
  );
};

/** Fuel, munition and manpower of the map compared to the other maps of the same size. */
const ResourcePanel: React.FC<{ summary: MpMapResourceSummary }> = ({ summary }) => {
  const { t } = useTranslation("game");

  return (
    <Stack
      gap="sm"
      w={RESOURCE_PANEL_WIDTH}
      className={classes.resources}
      data-testid="map-resources"
    >
      <Tooltip
        withArrow
        multiline
        w={280}
        events={TOOLTIP_EVENTS}
        position="left"
        label={t("mapCard.resources.comparedToTooltip", {
          count: summary.comparedMapCount,
          layout: summary.teamLayout,
        })}
      >
        <Group gap={4} wrap="nowrap" c="dimmed" tabIndex={0} className={classes.tooltipTarget}>
          <Text size="sm" c="dimmed" data-testid="map-resources-compared-to">
            {t("mapCard.resources.comparedTo", { layout: summary.teamLayout })}
          </Text>
          <IconInfoCircle size={16} />
        </Group>
      </Tooltip>
      {summary.resources.map((entry) => (
        <ResourceRow key={entry.resource} entry={entry} teamLayout={summary.teamLayout} />
      ))}
    </Stack>
  );
};

const MapCard: React.FC<MapCardProps> = ({ gameData }) => {
  const { t } = useTranslation("game");
  const { data } = useContext(MapStatsContext);
  const mpMaps = useContext(MpMapsContext);
  const [mapViewSettings] = useMapViewSettings();
  const [showMapSectors] = useShowMapSectors();

  const mapId = gameData?.gameData.map;
  const mpMap = mapId ? mpMaps[mapId] : undefined;

  // Final Stand maps keep the plain map image, only the regular multiplayer maps get the sectors.
  const sectors = useMemo(
    () => (mpMap?.category === "mp" ? getMpMapSectorPaths(mpMap) : []),
    [mpMap],
  );
  const explorerUrl = mpMap
    ? `${config.COH3STATS_BASE_ULR}/explorer/maps/${encodeURIComponent(mpMap.id)}`
    : undefined;
  const resourceSummary = useMemo(
    () => (mapId ? getMpMapResourceSummary(mapId, mpMaps) : null),
    [mapId, mpMaps],
  );

  if (!gameData) return null;

  let fallBackSrc = getMapsUrlOnCDN(gameData.gameData.map, "none");

  if (getMapName(gameData.gameData.map, data) === gameData.gameData.map) {
    // This means we don't have a name for this map, most likely we don't have custom image for it
    fallBackSrc = "icons/placeholder.svg";
  }

  const imageSrc = getMapsUrlOnCDN(gameData.gameData.map, mapViewSettings as MapViewSettings);

  return (
    <Paper pl={"xs"} w="auto" mih="320">
      <Title order={3} data-testid="map-card-title">
        <Trans
          t={t}
          i18nKey="mapCard.title"
          values={{ name: getMapName(gameData.gameData.map, data) }}
          components={{
            // The coh3stats map explorer has a page for every map of the data file.
            anchor: explorerUrl ? (
              <Anchor
                inherit
                href={explorerUrl}
                data-testid="map-card-link"
                onClick={(event) => {
                  // Open it in the browser, not in the app window.
                  event.preventDefault();
                  openLink(explorerUrl);
                }}
              />
            ) : (
              <span />
            ),
          }}
        />
      </Title>
      <Group
        p="xs"
        gap={RESOURCE_PANEL_SPACE - RESOURCE_PANEL_WIDTH}
        wrap="nowrap"
        align="flex-start"
      >
        {mpMap ? (
          // The minimap images cover exactly the map size, so with the aspect ratio of the map size
          // the sector outlines (viewBox = map size) line up with the terrain.
          <Box
            className={classes.minimap}
            // Full height when there is room, on narrow windows the map gives way to the resource
            // panel - the aspect ratio keeps the height in step.
            style={{
              aspectRatio: `${mpMap.mapSize.width} / ${mpMap.mapSize.height}`,
              width: `min(${(MAP_HEIGHT * mpMap.mapSize.width) / mpMap.mapSize.height}px, 100% - ${resourceSummary ? RESOURCE_PANEL_SPACE : 0}px)`,
            }}
          >
            <Image
              className={classes.image}
              fallbackSrc={fallBackSrc}
              src={imageSrc}
              alt={gameData.gameData.map}
            />
            {showMapSectors && sectors.length > 0 && (
              <svg
                className={classes.sectors}
                viewBox={`0 0 ${mpMap.mapSize.width} ${mpMap.mapSize.height}`}
                preserveAspectRatio="none"
                aria-hidden="true"
                data-testid="map-sectors"
              >
                {sectors.map((sector) => (
                  <path key={sector.id} d={sector.d} />
                ))}
              </svg>
            )}
          </Box>
        ) : (
          <Image
            w="auto"
            h={MAP_HEIGHT}
            fallbackSrc={fallBackSrc}
            src={imageSrc}
            alt={gameData.gameData.map}
          />
        )}
        {resourceSummary && <ResourcePanel summary={resourceSummary} />}
      </Group>
    </Paper>
  );
};

export default MapCard;
