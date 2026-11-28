import { MantineColor, Text, Tooltip } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";

export interface PlayerLossesProps {
  losses: unknown;
}

export const PlayerLosses: React.FC<PlayerLossesProps> = ({ losses }) => {
  const { t } = useTranslation("game");
  let content = "-";
  let color: MantineColor | undefined;
  if (losses !== undefined && losses !== null) {
    const lossesNumber = Number(losses);
    if (!isNaN(lossesNumber) && lossesNumber >= 0) {
      content = t("playerStats.lossesShort", { value: lossesNumber });
      color = "red";
    }
  }
  return (
    <>
      <Tooltip label={t("playerStats.losses")}>
        <Text c={color}>{content}</Text>
      </Tooltip>
    </>
  );
};
