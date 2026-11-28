import { MantineColor, Text, Tooltip } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";

export interface PlayerWinsProps {
  wins: unknown;
}

export const PlayerWins: React.FC<PlayerWinsProps> = ({ wins }) => {
  const { t, i18n } = useTranslation("game");
  let content = "-";
  let color: MantineColor | undefined;
  if (wins !== undefined && wins !== null) {
    const winsNumber = Number(wins);
    if (!isNaN(winsNumber) && winsNumber >= 0) {
      content = t("playerStats.winsShort", { value: winsNumber.toLocaleString(i18n.language) });
      color = "green";
    }
  }
  return (
    <>
      <Tooltip label={t("playerStats.wins")}>
        <Text c={color}>{content}</Text>
      </Tooltip>
    </>
  );
};
