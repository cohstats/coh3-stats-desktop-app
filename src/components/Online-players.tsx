import { Badge, Group, Tooltip } from "@mantine/core";
import { SteamIcon } from "./other/Steam-icon";
import { useSteamOnlinePlayers } from "../providers/SteamOnlinePlayersProvider";
import { useTranslation } from "react-i18next";

interface OnlinePlayersProps {
  compact?: boolean;
}

export const OnlinePlayers: React.FC<OnlinePlayersProps> = ({ compact = false }) => {
  const { t, i18n } = useTranslation("game");
  const { onlinePlayersData, isLoading, error } = useSteamOnlinePlayers();

  return (
    <Tooltip
      label={t("onlinePlayers.tooltip", {
        date: new Date(onlinePlayersData?.timeStampMs || "").toLocaleString(i18n.language),
      })}
      multiline
      w={300}
      withArrow
    >
      <div>
        <Group gap={6}>
          <SteamIcon size={compact ? 18 : 20} />
          {!compact && t("onlinePlayers.playersInGame")}
          <Badge
            color="green"
            variant="filled"
            size={"md"}
            style={{
              minWidth: 60,
              marginBottom: compact ? 0 : -1,
            }}
            data-testid={compact ? "online-players-badge-compact" : "online-players-badge"}
          >
            {isLoading
              ? "..."
              : onlinePlayersData?.playerCount || t("onlinePlayers.notAvailable")}
          </Badge>
        </Group>
      </div>
    </Tooltip>
  );
};
