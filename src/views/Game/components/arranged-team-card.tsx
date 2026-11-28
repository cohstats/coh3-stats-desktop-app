import React, { useEffect, useState } from "react";
import { Paper, Text, Group, Stack, Loader, Badge, Tooltip, Anchor } from "@mantine/core";
import { IconInfoCircle } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { open } from "@tauri-apps/plugin-shell";
import { FullPlayerData, TeamSide } from "../../../game-data-provider/GameData-types";
import { TeamDetails } from "../../../utils/data-types";
import { coh3statsTeamDetails } from "../../../utils/external-routes";
import { KnownFriendsGroup } from "../../../utils/team-grouping";
import { detectArrangedTeam } from "../../../utils/arranged-team-detection";

interface ArrangedTeamCardProps {
  players: FullPlayerData[];
  side: TeamSide;
  onTeamGroupsChange?: (groups: KnownFriendsGroup[]) => void;
}

export const ArrangedTeamCard: React.FC<ArrangedTeamCardProps> = ({
  players,
  side,
  onTeamGroupsChange,
}) => {
  const { t, i18n } = useTranslation("game");
  const [teamData, setTeamData] = useState<TeamDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [teamGroups, setTeamGroups] = useState<KnownFriendsGroup[]>([]);

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        setError(null);
        setTeamGroups([]); // Clear team groups at the start

        // Shared with the in-game overlay - see utils/arranged-team-detection.ts
        const { team, groups } = await detectArrangedTeam(players, side);
        setTeamData(team);

        if (groups.length > 0) {
          setTeamGroups(groups);
          onTeamGroupsChange?.(groups);
        } else if (team) {
          // Clear team groups when a team is found
          onTeamGroupsChange?.([]);
        }
      } catch (err) {
        // If team is not found or any other error, don't render the component
        console.log("Arranged team not found or error occurred:", err);
        setError(err instanceof Error ? err.message : "Unknown error");
      } finally {
        setLoading(false);
      }
    })();
  }, [players, side]);

  // Don't render anything while loading
  if (loading) {
    return (
      <Paper shadow="xs" withBorder p="xs" mb="xs">
        <Group justify="center">
          <Loader size="sm" />
          <Text size="sm" c="dimmed">
            {t("arrangedTeam.checking")}
          </Text>
        </Group>
      </Paper>
    );
  }

  // If no team found or error occurred, show team groups or random team info
  if (error || !teamData) {
    // If we have team groups, show them
    if (teamGroups.length > 0) {
      return (
        <Paper shadow="xs" withBorder p="xs" mb="xs">
          <Group justify="center" align="center" pos="relative">
            {teamGroups.map((group, index) => {
              const playerNames = group.playerIds
                .map((playerId) => {
                  const player = players.find((p) => parseInt(p.relicID, 10) === playerId);
                  return player?.name || t("arrangedTeam.playerFallback", { id: playerId });
                })
                .join(", ");

              return (
                <Tooltip
                  key={index}
                  label={t("arrangedTeam.knownFriends", { names: playerNames })}
                  multiline
                  w={300}
                  withArrow
                >
                  <Badge color={group.color} variant="filled">
                    {t("arrangedTeam.friendsGroup")}
                  </Badge>
                </Tooltip>
              );
            })}
            <Tooltip
              label={t("arrangedTeam.friendsGroupInfo")}
              multiline
              w={300}
              withArrow
              style={{ position: "absolute", right: 0 }}
            >
              <IconInfoCircle size={18} style={{ color: "var(--mantine-color-dimmed)" }} />
            </Tooltip>
          </Group>
        </Paper>
      );
    }

    // No team groups found, show random team
    return (
      <Paper shadow="xs" withBorder p="xs" mb="xs">
        <Group justify="center" align="center" pos="relative">
          <Badge color="gray" variant="filled">
            {t("arrangedTeam.randomTeam")}
          </Badge>
          <Tooltip
            label={t("arrangedTeam.randomTeamInfo")}
            multiline
            w={300}
            withArrow
            style={{ position: "absolute", right: 0 }}
          >
            <IconInfoCircle size={18} style={{ color: "var(--mantine-color-dimmed)" }} />
          </Tooltip>
        </Group>
      </Paper>
    );
  }

  // Calculate win/loss ratio
  const winLossRatio = teamData.t > 0 ? Math.round((teamData.w / teamData.t) * 100) : 0;

  // Generate team details URL using the team ID and first player ID from the API response
  const firstPlayerId = teamData.players[0]?.profile_id;
  const teamDetailsUrl =
    firstPlayerId && teamData.id ? coh3statsTeamDetails(firstPlayerId, teamData.id) : null;

  return (
    <Paper shadow="xs" withBorder p="xs" mb="xs">
      <Group justify="center" align="center">
        {teamDetailsUrl ? (
          <Anchor onClick={() => open(teamDetailsUrl)}>
            <Badge color="blue" variant="filled" style={{ cursor: "pointer" }}>
              {t("arrangedTeam.arrangedTeam")}
            </Badge>
          </Anchor>
        ) : (
          <Badge color="blue" variant="filled">
            {t("arrangedTeam.arrangedTeam")}
          </Badge>
        )}

        <Group gap="md">
          <Tooltip label={t("arrangedTeam.eloRating")} withArrow>
            <Text>{teamData.elo}</Text>
          </Tooltip>
          <Text c={teamData.s > 0 ? "green" : teamData.s < 0 ? "red" : "gray"}>
            {teamData.s > 0 ? `+${teamData.s}` : teamData.s}
          </Text>
          <Text>{winLossRatio}%</Text>
          <Text c="green">
            {t("playerStats.winsShort", { value: teamData.w.toLocaleString(i18n.language) })}
          </Text>
          <Text c="red">
            {t("playerStats.lossesShort", { value: teamData.l.toLocaleString(i18n.language) })}
          </Text>
        </Group>
      </Group>
    </Paper>
  );
};
