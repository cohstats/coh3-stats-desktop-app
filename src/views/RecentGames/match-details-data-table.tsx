import React from "react";
import { Trans, useTranslation } from "react-i18next";
import { DataTable, DataTableColumnGroup } from "mantine-datatable";
import { PlayerReport } from "../../utils/data-types";
import { Group, Image, Badge, Tooltip, Anchor, Text } from "@mantine/core";
import { getMatchDurationGameTime, getIconsPathOnCDN } from "../../utils/match-detail-helpers";
import { raceIDs } from "../../utils/match-helpers";
import { getFactionName } from "../../utils/renameLabels";
import { open } from "@tauri-apps/plugin-shell";
import { coh3statsPlayerProfile } from "../../utils/external-routes";
import { IconInfoCircle } from "@tabler/icons-react";

interface PlayerMatchesDataTableProps {
  data: PlayerReport[];
}

const MatchDetailsDataTable = ({ data }: PlayerMatchesDataTableProps) => {
  const { t, i18n } = useTranslation("recentGames");
  const formatNumber = (value: number) => value.toLocaleString(i18n.language);
  const formatDecimal = (value: number) =>
    value.toLocaleString(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const notAvailable = t("players.notAvailable");

  // Custom games might have no player data
  if (data.length === 0) {
    return <></>;
  }

  const tableGroups: DataTableColumnGroup<PlayerReport>[] = [
    {
      id: "playergroup",
      textAlign: "center",
      title: (
        <Group justify="center">
          {data[0].resulttype === 1 && (
            <Badge color={"blue"} variant="filled" w={"25ch"}>
              {t("results.victory")}
            </Badge>
          )}
          {data[0].resulttype === 0 && (
            <Badge color={"red"} variant="filled" w={"25ch"}>
              {t("results.defeat")}
            </Badge>
          )}
          {data[0].resulttype === 4 && (
            <Badge color={"gray"} variant="filled" w={"25ch"}>
              {t("results.desync")}
            </Badge>
          )}
          {data[0].resulttype !== 1 && data[0].resulttype !== 0 && data[0].resulttype !== 4 && (
            <Badge color={"gray"} variant="filled" w={"25ch"}>
              {t("results.error")}
            </Badge>
          )}
        </Group>
      ),
      columns: [
        {
          accessor: "playerName",
          title: <>&nbsp; {t("details.columns.factionEloAlias")}</>,
          width: 250,
          render: (record) => {
            const factionName = raceIDs[record.race_id] || "unknown";
            const displayFactionName = getFactionName(factionName);

            return (
              <Group gap="xs">
                <Tooltip label={displayFactionName}>
                  <Image
                    src={`/factions/${factionName}.webp`}
                    alt={factionName}
                    w={20}
                    h={20}
                    fallbackSrc="data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjAiIGhlaWdodD0iMjAiIHZpZXdCb3g9IjAgMCAyMCAyMCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3Qgd2lkdGg9IjIwIiBoZWlnaHQ9IjIwIiBmaWxsPSIjY2NjIi8+Cjx0ZXh0IHg9IjEwIiB5PSIxNCIgZm9udC1zaXplPSIxMiIgZmlsbD0iIzMzMyIgdGV4dC1hbmNob3I9Im1pZGRsZSI+RjwvdGV4dD4KPC9zdmc+"
                  />
                </Tooltip>

                <div>{record.matchhistorymember.oldrating}</div>
                <div>
                  {(() => {
                    const ratingChange =
                      record.matchhistorymember.newrating - record.matchhistorymember.oldrating;

                    if (ratingChange > 0) {
                      return <span style={{ color: "#51cf66" }}>+{ratingChange}</span>;
                    } else if (ratingChange < 0) {
                      return <span style={{ color: "#ff6b6b" }}>{ratingChange}</span>;
                    } else {
                      return <span>0</span>;
                    }
                  })()}
                </div>
                <div>
                  <Anchor
                    onClick={() => open(coh3statsPlayerProfile(record.profile_id))}
                    style={{ cursor: "pointer" }}
                  >
                    {record.profile?.alias ||
                      t("players.fallbackName", { id: record.profile_id })}
                  </Anchor>
                </div>
              </Group>
            );
          },
        },
      ],
    },
    {
      id: "dmgdone",
      title: "",
      columns: [
        {
          accessor: "dmgdone",
          title: t("details.columns.damageDealt"),
          textAlign: "center",
          render: ({ counters }) => formatNumber(counters.dmgdone),
          footer: (
            <div style={{ textAlign: "center" }}>
              {formatNumber(
                Object.values(data).reduce((acc, curr) => acc + curr.counters.dmgdone, 0),
              )}
            </div>
          ),
        },
      ],
    },
    {
      id: "units",
      title: (
        <Group gap={4} justify="center">
          <Image
            src={getIconsPathOnCDN(`/icons/races/common/symbols/building_barracks.webp`)}
            alt={t("details.imageAlt.infantry")}
            w={20}
            h={20}
            fallbackSrc="data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjAiIGhlaWdodD0iMjAiIHZpZXdCb3g9IjAgMCAyMCAyMCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3Qgd2lkdGg9IjIwIiBoZWlnaHQ9IjIwIiBmaWxsPSIjY2NjIi8+Cjx0ZXh0IHg9IjEwIiB5PSIxNCIgZm9udC1zaXplPSIxMiIgZmlsbD0iIzMzMyIgdGV4dC1hbmNob3I9Im1pZGRsZSI+VTwvdGV4dD4KPC9zdmc+"
          />
          {t("details.groups.units")}
        </Group>
      ),
      textAlign: "center",
      columns: [
        {
          accessor: "kd_ratio",
          title: t("details.columns.kd"),
          textAlign: "center",
          render: ({ counters }) => {
            const kills = counters.ekills;
            const deaths = counters.edeaths;
            return deaths !== 0 ? formatDecimal(kills / deaths) : formatNumber(kills);
          },
          footer: (
            <div style={{ textAlign: "center" }}>
              {formatDecimal(
                Object.values(data).reduce((acc, curr) => acc + curr.counters.ekills, 0) /
                  Object.values(data).reduce((acc, curr) => acc + curr.counters.edeaths, 0),
              )}
            </div>
          ),
        },
        {
          accessor: "ekills",
          title: t("details.columns.killed"),
          textAlign: "center",
          render: ({ counters }) => counters.ekills ?? notAvailable,
          footer: (
            <div style={{ textAlign: "center" }}>
              {formatNumber(
                Object.values(data).reduce((acc, curr) => acc + curr.counters.ekills, 0),
              )}
            </div>
          ),
        },
        {
          accessor: "edeaths",
          title: t("details.columns.lost"),
          textAlign: "center",
          render: ({ counters }) => counters.edeaths ?? notAvailable,
          footer: (
            <div style={{ textAlign: "center" }}>
              {formatNumber(
                Object.values(data).reduce((acc, curr) => acc + curr.counters.edeaths, 0),
              )}
            </div>
          ),
        },
      ],
    },
    {
      id: "Squads",
      title: (
        <Group gap={"xs"} justify="center">
          <Image
            src={getIconsPathOnCDN("/icons/common/squad/squad.webp")}
            alt={t("details.groups.squads")}
            w={20}
            h={20}
          />
          {t("details.groups.squads")}
        </Group>
      ),
      textAlign: "center",
      columns: [
        {
          accessor: "sqkill",
          title: t("details.columns.killed"),
          textAlign: "center",
          render: ({ counters }) => counters.sqkill ?? notAvailable,
          footer: (
            <div style={{ textAlign: "center" }}>
              {formatNumber(
                Object.values(data).reduce((acc, curr) => acc + curr.counters.sqkill, 0),
              )}
            </div>
          ),
        },
        {
          accessor: "sqprod",
          title: t("details.columns.madeLost"),
          textAlign: "center",
          render: ({ counters }) =>
            `${counters.sqprod ?? notAvailable} / ${counters.sqlost ?? notAvailable}`,
          footer: (
            <div style={{ textAlign: "center" }}>
              {formatNumber(
                Object.values(data).reduce((acc, curr) => acc + curr.counters.sqprod, 0),
              ) +
                " / " +
                formatNumber(
                  Object.values(data).reduce((acc, curr) => acc + curr.counters.sqlost, 0),
                )}
            </div>
          ),
        },
      ],
    },
    {
      id: "Vehicles",
      title: (
        <Group gap={"xs"} justify="center">
          <Image
            src={getIconsPathOnCDN(`/icons/races/common/symbols/building_tank_depot.webp`)}
            alt={t("details.groups.vehicles")}
            w={20}
            h={20}
            fallbackSrc="data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjAiIGhlaWdodD0iMjAiIHZpZXdCb3g9IjAgMCAyMCAyMCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3Qgd2lkdGg9IjIwIiBoZWlnaHQ9IjIwIiBmaWxsPSIjY2NjIi8+Cjx0ZXh0IHg9IjEwIiB5PSIxNCIgZm9udC1zaXplPSIxMiIgZmlsbD0iIzMzMyIgdGV4dC1hbmNob3I9Im1pZGRsZSI+VjwvdGV4dD4KPC9zdmc+"
          />
          {t("details.groups.vehicles")}
        </Group>
      ),
      textAlign: "center",
      columns: [
        {
          accessor: "vkill",
          title: t("details.columns.killed"),
          textAlign: "center",
          render: ({ counters }) => counters.vkill ?? notAvailable,
          footer: (
            <div style={{ textAlign: "center" }}>
              {formatNumber(
                Object.values(data).reduce((acc, curr) => acc + curr.counters.vkill, 0),
              )}
            </div>
          ),
        },
        {
          accessor: "vprod",
          title: t("details.columns.madeLost"),
          textAlign: "center",
          render: ({ counters }) =>
            `${counters.vprod ?? notAvailable} / ${counters.vlost ?? notAvailable}`,
          footer: (
            <div style={{ textAlign: "center" }}>
              {formatNumber(
                Object.values(data).reduce((acc, curr) => acc + curr.counters.vprod, 0),
              ) +
                " / " +
                formatNumber(
                  Object.values(data).reduce((acc, curr) => acc + curr.counters.vlost, 0),
                )}
            </div>
          ),
        },
      ],
    },
    {
      id: "strategy-points",
      title: (
        <Group gap={"xs"} justify="center">
          <Image
            src={getIconsPathOnCDN(`10_retreatpoint`, "export_flatten")}
            alt={t("details.groups.strategyPoints")}
            w={15}
            h={15}
            fallbackSrc="data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTUiIGhlaWdodD0iMTUiIHZpZXdCb3g9IjAgMCAxNSAxNSIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3Qgd2lkdGg9IjE1IiBoZWlnaHQ9IjE1IiBmaWxsPSIjY2NjIi8+Cjx0ZXh0IHg9IjcuNSIgeT0iMTEiIGZvbnQtc2l6ZT0iMTAiIGZpbGw9IiMzMzMiIHRleHQtYW5jaG9yPSJtaWRkbGUiPlA8L3RleHQ+Cjwvc3ZnPg=="
          />
          {t("details.groups.strategyPoints")}
        </Group>
      ),
      textAlign: "center",
      columns: [
        {
          accessor: "pcap",
          title: t("details.columns.capturedLost"),
          textAlign: "center",
          render: ({ counters }) =>
            `${counters.pcap ?? notAvailable} / ${counters.plost ?? notAvailable}`,
          footer: (
            <div style={{ textAlign: "center" }}>
              {formatNumber(
                Object.values(data).reduce((acc, curr) => acc + curr.counters.pcap, 0),
              ) +
                " / " +
                formatNumber(
                  Object.values(data).reduce((acc, curr) => acc + curr.counters.plost, 0),
                )}
            </div>
          ),
        },
        {
          accessor: "precap",
          title: t("details.columns.recaptured"),
          textAlign: "center",
          render: ({ counters }) => counters.precap ?? notAvailable,
          footer: (
            <div style={{ textAlign: "center" }}>
              {formatNumber(
                Object.values(data).reduce((acc, curr) => acc + curr.counters.precap, 0),
              )}
            </div>
          ),
        },
      ],
    },
    {
      id: "abil-used",
      title: t("details.groups.abilitiesUsed"),
      textAlign: "center",
      columns: [
        {
          accessor: "abil",
          title: t("details.columns.unitAbilities"),
          textAlign: "center",
          render: ({ counters }) => counters.abil ?? notAvailable,
          footer: (
            <div style={{ textAlign: "center" }}>
              {formatNumber(
                Object.values(data).reduce((acc, curr) => acc + curr.counters.abil, 0),
              )}
            </div>
          ),
        },
        {
          accessor: "cabil",
          title: t("details.columns.battlegroupAbilities"),
          textAlign: "center",
          render: ({ counters }) => counters.cabil ?? notAvailable,
          footer: (
            <div style={{ textAlign: "center" }}>
              {formatNumber(
                Object.values(data).reduce((acc, curr) => acc + curr.counters.cabil, 0),
              )}
            </div>
          ),
        },
      ],
    },
    {
      id: "time-commands",
      title: (
        <Tooltip
          label={
            <Trans
              t={t}
              i18nKey="details.tooltips.legend"
              components={{ strong: <strong />, br: <br /> }}
            />
          }
          withArrow
        >
          <IconInfoCircle size={22} />
        </Tooltip>
      ),
      textAlign: "right",
      columns: [
        {
          accessor: "totalcmds",
          title: (
            <Tooltip label={t("details.tooltips.apm")} withArrow>
              <span>{t("details.columns.apm")}</span>
            </Tooltip>
          ),
          textAlign: "center",
          render: (record) => {
            const gameTimeMinutes = record.counters.gt / 60;
            const commands = record.counters.totalcmds;
            const apm = gameTimeMinutes > 0 ? (commands / gameTimeMinutes).toFixed(0) : "0";

            return <>{apm}</>;
          },
          footer: (
            <div style={{ textAlign: "center" }}>
              {(() => {
                const totalCommands = Object.values(data).reduce(
                  (acc, curr) => acc + curr.counters.totalcmds,
                  0,
                );
                const GameTime = Object.values(data).reduce(
                  (acc, curr) => acc + curr.counters.gt,
                  0,
                );
                const averageAPM =
                  GameTime > 0 ? (totalCommands / (GameTime / 60)).toFixed(0) : "0";
                return (
                  <Tooltip label={t("details.tooltips.averageApm")} withArrow>
                    <span>{averageAPM}*</span>
                  </Tooltip>
                );
              })()}
            </div>
          ),
        },
        {
          accessor: "gt",
          title: t("details.columns.gameTime"),
          textAlign: "center",
          render: ({ counters }) => (
            <>{counters.gt ? getMatchDurationGameTime(counters.gt) : notAvailable}</>
          ),
          footer: (
            <div style={{ textAlign: "center" }}>
              {getMatchDurationGameTime(
                Math.max(...Object.values(data).map((curr) => curr.counters.gt)),
              )}
            </div>
          ),
        },
      ],
    },
  ];

  return (
    <Group gap={"1"} wrap="nowrap" align="stretch">
      <DataTable
        highlightOnHover
        withColumnBorders
        striped={true}
        records={[...data]}
        groups={tableGroups}
        withTableBorder={true}
        borderRadius="md"
        // this is used as key for react
        idAccessor={"profile.profile_id"}
        // xs is 10
        horizontalSpacing="7"
      />
    </Group>
  );
};

export default MatchDetailsDataTable;
