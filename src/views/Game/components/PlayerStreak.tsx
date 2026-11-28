import { MantineColor, Text, Tooltip } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";

export interface PlayerStreakProps {
  streak: unknown;
}

export const PlayerStreak: React.FC<PlayerStreakProps> = ({ streak }) => {
  const { t } = useTranslation("game");
  let content = "-";
  let color: MantineColor | undefined;
  if (streak !== undefined && streak !== null) {
    const streakNumber = Number(streak);
    if (!isNaN(streakNumber)) {
      content = "" + streakNumber;
      if (streakNumber > 0) {
        color = "green";
        content = "+" + streakNumber;
      }
      if (streakNumber < 0) {
        color = "red";
      }
    }
  }
  return (
    <>
      <Tooltip label={t("playerStats.streak")}>
        <Text c={color}>{content}</Text>
      </Tooltip>
    </>
  );
};
