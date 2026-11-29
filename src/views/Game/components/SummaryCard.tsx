import {
  factionShortcuts,
  FullPlayerData,
  GameDataTypes,
} from "../../../game-data-provider/GameData-types";
import { Anchor, Divider, Flex, Grid, HoverCard, Image, Paper, Text } from "@mantine/core";
import { IconInfoCircle, IconSwords } from "@tabler/icons-react";
import React, { useContext, useEffect } from "react";
import { MapStatsContext } from "../../../providers/MapStatsProvider";
import { open as openLink } from "@tauri-apps/plugin-shell";
import config from "../../../config";
import events from "../../../mixpanel/mixpanel";
import { useTranslation } from "react-i18next";

// Win rate (0-1) as a percentage with one decimal, in the UI language (50.5 / 50,5)
const formatWinRate = (rate: number, language: string) =>
  (rate * 100).toLocaleString(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

interface MapCardProps {
  gameData: GameDataTypes;
}

const TotalElo = (players: FullPlayerData[]) => {
  return players.reduce((acc, player) => acc + (player.rating || 0), 0);
};

const CalculateWinRate = (players: FullPlayerData[]) => {
  const totalGames = players.reduce(
    (acc, player) => acc + (player.wins || 0) + (player.losses || 0),
    0,
  );
  const totalWins = players.reduce((acc, player) => acc + (player.wins || 0), 0);
  return totalWins / totalGames;
};

const matchType = (leftPlayerLength: number, rightPlayerLength: number) => {
  if (leftPlayerLength === 1 && rightPlayerLength === 1) {
    return "1v1";
  } else if (leftPlayerLength === 2 && rightPlayerLength === 2) {
    return "2v2";
  } else if (leftPlayerLength === 3 && rightPlayerLength === 3) {
    return "3v3";
  } else if (leftPlayerLength === 4 && rightPlayerLength === 4) {
    return "4v4";
  } else {
    return "mixed";
  }
};

const MapStatsGrid: React.FC<MapCardProps> = ({ gameData }) => {
  const { t, i18n } = useTranslation("game");
  const { data, error, loading } = useContext(MapStatsContext);

  const [mapTeamWinRate, setLeftRight] = React.useState<{
    left: number;
    right: number;
    factionMatrixString: string;
  }>({
    left: 0,
    right: 0,
    factionMatrixString: "",
  });

  useEffect(() => {
    (async () => {
      if (!gameData || loading || error || !data) return;

      const leftFactionString = gameData.gameData.left.players
        .reduce((acc, player) => acc + (factionShortcuts[player.faction] || ""), "")
        .split("")
        .sort()
        .join("");

      const rightFactionString = gameData.gameData.right.players
        .reduce((acc, player) => acc + (factionShortcuts[player.faction] || ""), "")
        .split("")
        .sort()
        .join("");

      const matchup = matchType(
        gameData.gameData.left.players.length,
        gameData.gameData.right.players.length,
      );

      let factionMatrixString = "";

      if (gameData.gameData.left.side === "Axis") {
        factionMatrixString = `${leftFactionString}x${rightFactionString}`;
      } else if (gameData.gameData.left.side === "Allies") {
        factionMatrixString = `${rightFactionString}x${leftFactionString}`;
      } else {
        events.map_stats(matchup, gameData.gameData.map, factionMatrixString, false);
        console.log("Mixed matchup not supported");
        return null;
      }

      if (matchup === "mixed") {
        setLeftRight({
          left: 0,
          right: 0,
          factionMatrixString,
        });
      } else {
        // The analysis doesn't always contain every matchup (e.g. no 4v4 data yet for a patch)
        const mapAnalysis = data.mapStats?.analysis?.[matchup]?.[gameData.gameData.map];
        if (!mapAnalysis) {
          console.log(`Map stats not found for map ${gameData.gameData.map}`);

          events.map_stats(matchup, gameData.gameData.map, factionMatrixString, false);

          return null;
        }

        const wins = mapAnalysis.factionMatrix?.[factionMatrixString]?.wins || 0;
        const losses = mapAnalysis.factionMatrix?.[factionMatrixString]?.losses || 0;

        if (gameData.gameData.left.side === "Axis") {
          setLeftRight({
            left: wins / (wins + losses),
            right: losses / (wins + losses),
            factionMatrixString,
          });
        } else {
          setLeftRight({
            left: losses / (wins + losses),
            right: wins / (wins + losses),
            factionMatrixString,
          });
        }

        events.map_stats(matchup, gameData.gameData.map, factionMatrixString, true);
      }
    })();
  }, [gameData, data, error, loading]);

  // Early returns must come after all hooks, otherwise the hook order changes between renders
  if (!gameData) return null;
  if (loading || error || !data) return null;
  const latestPatchInfo = data.latestPatchInfo;

  return (
    <>
      <Grid justify="center" align="center">
        <Grid.Col span={4}>
          <Text c={mapTeamWinRate.left >= 0.5 ? "green" : "red"} ta={"right"}>
            {formatWinRate(mapTeamWinRate.left, i18n.language)} %
          </Text>
        </Grid.Col>
        <Grid.Col span={4}>
          <Text fw={700} ta={"center"}>
            {t("summary.mapWinRate")}
            <HoverCard width={300} shadow="md">
              <HoverCard.Target>
                <IconInfoCircle size={20} style={{ marginBottom: -5, marginLeft: 3 }} />
              </HoverCard.Target>
              <HoverCard.Dropdown>
                <Text>
                  {t("summary.basedOnComposition", {
                    composition: mapTeamWinRate.factionMatrixString,
                  })}
                  <br />
                  {t("summary.analysisFromPatch")}
                  <br /> {latestPatchInfo.group} -{" "}
                  <span style={{ whiteSpace: "nowrap" }}>v{latestPatchInfo.label}</span>
                  <br />
                  <Anchor inherit onClick={() => openLink(config.COH3STATS_STATS_MAPS)}>
                    https://coh3stats.com/stats/maps
                  </Anchor>
                </Text>
              </HoverCard.Dropdown>
            </HoverCard>
          </Text>
        </Grid.Col>
        <Grid.Col span={4}>
          <Text c={mapTeamWinRate.right >= 0.5 ? "green" : "red"} ta={"left"}>
            {formatWinRate(mapTeamWinRate.right, i18n.language)} %
          </Text>
        </Grid.Col>
      </Grid>
    </>
  );
};

const MapStatsError: React.FC = () => {
  const { t, i18n } = useTranslation("game");
  return <div>{t("summary.mapStatsError")}</div>;
};

class CompositionErrorBoundary extends React.Component {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false };
  }

  componentDidCatch(error: any, errorInfo: any) {
    // Log the error or send it to an error reporting service
    console.error(error, errorInfo);
    // Update state to show the fallback UI
    this.setState({ hasError: true });
  }

  render() {
    // @ts-ignore
    if (this.state.hasError) {
      // You can render any custom fallback UI
      return <MapStatsError />;
    }

    // @ts-ignore
    return this.props.children;
  }
}

const SummaryCard: React.FC<MapCardProps> = ({ gameData }) => {
  const { t, i18n } = useTranslation("game");
  if (!gameData) return null;
  const localGameData = gameData.gameData;

  const totalEloLeft = TotalElo(localGameData.left.players);
  const totalEloRight = TotalElo(localGameData.right.players);
  const biggerTotalEloLeft = totalEloLeft > totalEloRight;

  const averageEloLeft = totalEloLeft / localGameData.left.players.length;
  const averageEloRight = totalEloRight / localGameData.right.players.length;
  const biggerAverageEloLeft = averageEloLeft > averageEloRight;

  const averageWinRateLeft = CalculateWinRate(localGameData.left.players);
  const averageWinRateRight = CalculateWinRate(localGameData.right.players);

  return (
    <Paper p={"xs"}>
      <Grid key={"faction-grid"}>
        <Grid.Col span={5}>
          <Flex justify={"right"} gap={"5"}>
            {localGameData.left.players.map((player, index) => (
              <Image
                src={"/factions/" + player.faction + ".webp"}
                alt={player.faction}
                w={35}
                key={player.relicID + "_" + index}
              />
            ))}
          </Flex>
        </Grid.Col>
        <Grid.Col span={2}>
          <Flex justify={"center"}>
            <IconSwords size={35} />
          </Flex>
        </Grid.Col>
        <Grid.Col span={5}>
          <Flex justify={"left"} gap={"5"}>
            {localGameData.right.players.map((player, index) => (
              <Image
                src={"/factions/" + player.faction + ".webp"}
                alt={player.faction}
                w={35}
                key={player.relicID + "_" + index}
              />
            ))}
          </Flex>
        </Grid.Col>
      </Grid>
      <Divider my="md" m={"xs"} />
      <Grid key={"elo-grid"}>
        <Grid.Col span={4}>
          <Text c={biggerTotalEloLeft ? "green" : "red"} ta={"right"}>
            {totalEloLeft}
          </Text>
        </Grid.Col>
        <Grid.Col span={4}>
          <Text fw={700} ta={"center"}>
            {t("summary.totalElo")}
          </Text>
        </Grid.Col>
        <Grid.Col span={4}>
          <Text c={biggerTotalEloLeft ? "red" : "green"}>{totalEloRight}</Text>
        </Grid.Col>
      </Grid>
      <Divider my="xs" m={"xs"} />
      <Grid key={"average-elo-grid"}>
        <Grid.Col span={4}>
          <Text c={biggerAverageEloLeft ? "green" : "red"} ta={"right"}>
            {averageEloLeft.toFixed(0)}
          </Text>
        </Grid.Col>
        <Grid.Col span={4}>
          <Text fw={700} ta={"center"}>
            {t("summary.averageElo")}
          </Text>
        </Grid.Col>
        <Grid.Col span={4}>
          <Text c={biggerAverageEloLeft ? "red" : "green"} ta={"left"}>
            {averageEloRight.toFixed(0)}
          </Text>
        </Grid.Col>
      </Grid>
      <Divider my="xs" m={"xs"} />
      <Grid key={"win-rate-grid"} justify="center" align="center">
        <Grid.Col span={4}>
          <Text c={averageWinRateLeft >= 0.5 ? "green" : "red"} ta={"right"}>
            {formatWinRate(averageWinRateLeft, i18n.language)} %
          </Text>
        </Grid.Col>
        <Grid.Col span={4}>
          <Text fw={700} ta={"center"}>
            {t("summary.averageWinRate")}
          </Text>
        </Grid.Col>
        <Grid.Col span={4}>
          <Text c={averageWinRateRight >= 0.5 ? "green" : "red"} ta={"left"}>
            {formatWinRate(averageWinRateRight, i18n.language)} %
          </Text>
        </Grid.Col>
      </Grid>
      <Divider my="xs" m={"xs"} />
      <CompositionErrorBoundary>
        <MapStatsGrid gameData={gameData} />
      </CompositionErrorBoundary>
    </Paper>
  );
};

export default SummaryCard;
