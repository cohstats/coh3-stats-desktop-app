import { Box, Text, Anchor, Paper, Title, Stack } from "@mantine/core";
import { useEffect } from "react";
import { Trans, useTranslation } from "react-i18next";
import { open as openLink } from "@tauri-apps/plugin-shell";
import events from "../mixpanel/mixpanel";
import { COHDBIcon } from "../components/other/COHDB-icon";
import config from "../config";

export const Replays: React.FC = () => {
  const { t } = useTranslation("replays");
  useEffect(() => {
    events.open_replays().then();
  }, []);

  return (
    <Box p="xl" pt={"md"}>
      <Paper p="md">
        <Stack gap="md">
          <Title order={3}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
              <COHDBIcon size={24} /> {t("title")}
            </span>
          </Title>
          <Text size="lg" data-testid="replays-description">
            <Trans
              t={t}
              i18nKey="cohdb.visit"
              components={{
                anchor: <Anchor onClick={() => openLink(config.COHDB_BASE_URL)} fw={700} />,
              }}
            />
          </Text>
          <Text>{t("cohdb.description")}</Text>
          <Text>
            <Trans
              t={t}
              i18nKey="coh3stats"
              components={{
                anchor: <Anchor onClick={() => openLink("https://coh3stats.com")} fw={700} />,
              }}
            />
          </Text>
        </Stack>
      </Paper>
    </Box>
  );
};
