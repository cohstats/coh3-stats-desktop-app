import React from "react";
import { Badge, Group, Loader, Image, Tooltip } from "@mantine/core";
import { useGameData } from "../game-data-provider/GameDataProvider";
import { useTranslation } from "react-i18next";

interface GameStateProps {
  compact?: boolean;
}

export const GameState: React.FC<GameStateProps> = ({ compact = false }) => {
  const { t } = useTranslation("game");
  const gameData = useGameData();

  return (
    <Tooltip label={t("gameState.tooltip")} multiline w={250} withArrow>
      <div>
        <Group gap={"xs"}>
          <Image
            src="/icons/coh3-icon.webp"
            alt={t("gameState.iconAlt")}
            w={compact ? 18 : 24}
            h={compact ? 18 : 24}
            radius={"md"}
          />
          {gameData ? (
            <Badge
              variant="filled"
              size={"md"}
              style={{
                minWidth: 60,
                marginBottom: compact ? 0 : -1,
              }}
              data-testid="game-state-badge"
            >
              {t(`gameState.states.${gameData.gameData.state}`, {
                defaultValue: gameData.gameData.state,
              })}
            </Badge>
          ) : (
            <Loader type="dots" size="md" style={{ minWidth: 60 }} />
          )}
        </Group>
      </div>
    </Tooltip>
  );
};
