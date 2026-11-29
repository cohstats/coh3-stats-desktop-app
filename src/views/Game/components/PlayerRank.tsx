import { Text, Tooltip } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";

export interface PlayerRankProps {
  rank: unknown;
}

export const PlayerRank: React.FC<PlayerRankProps> = ({ rank }) => {
  const { t } = useTranslation("game");
  let content = "-";
  if (rank !== undefined && rank !== null) {
    const rankNumber = Number(rank);
    if (!isNaN(rankNumber) && rankNumber > -1) {
      content = "#" + rankNumber;
    }
  }
  return (
    <>
      <Tooltip label={t("playerStats.rank")}>
        <Text>{content}</Text>
      </Tooltip>
    </>
  );
};
