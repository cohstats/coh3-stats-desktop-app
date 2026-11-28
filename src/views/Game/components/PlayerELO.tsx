import { Text, Tooltip } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";

export interface PlayerELOProps {
  rating: unknown;
}

export const PlayerELO: React.FC<PlayerELOProps> = ({ rating }) => {
  const { t } = useTranslation("game");
  let content = "-";
  if (rating !== undefined && rating !== null) {
    const ratingNumber = Number(rating);
    if (!isNaN(ratingNumber) && ratingNumber > -1) {
      content = "" + ratingNumber;
    }
  }
  return (
    <>
      <Tooltip label={t("playerStats.elo")}>
        <Text>{content}</Text>
      </Tooltip>
    </>
  );
};
