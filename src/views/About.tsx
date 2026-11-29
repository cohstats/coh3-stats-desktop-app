import { getVersion, getName } from "@tauri-apps/api/app";
import { appLocalDataDir } from "@tauri-apps/api/path";
import { open } from "@tauri-apps/plugin-shell";
import { fetch } from "@tauri-apps/plugin-http";
import * as Sentry from "@sentry/react";
import React, { useState, useEffect } from "react";
import { Trans, useTranslation } from "react-i18next";
import {
  Title,
  Code,
  Text,
  Group,
  Anchor,
  Divider,
  Button,
  Grid,
  Space,
  Box,
  useComputedColorScheme,
} from "@mantine/core";
import { IconDownload, IconBrandWindows, IconMessageCircle } from "@tabler/icons-react";
import logoBig from "../assets/logo/Square310x310Logo.png";
import events from "../mixpanel/mixpanel";
import config from "../config";
import { DiscordIcon } from "../components/other/Discord-icon";
import { useUpdater } from "../providers/UpdaterProvider";

/**
 * Compare two semantic version strings
 * @param version1 - First version string (e.g., "2.0.1")
 * @param version2 - Second version string (e.g., "2.0.0")
 * @returns -1 if version1 < version2, 0 if equal, 1 if version1 > version2
 */
const compareVersions = (version1: string, version2: string): number => {
  const v1Parts = version1.split(".").map(Number);
  const v2Parts = version2.split(".").map(Number);

  const maxLength = Math.max(v1Parts.length, v2Parts.length);

  for (let i = 0; i < maxLength; i++) {
    const v1Part = v1Parts[i] || 0;
    const v2Part = v2Parts[i] || 0;

    if (v1Part < v2Part) return -1;
    if (v1Part > v2Part) return 1;
  }

  return 0;
};

export const About: React.FC = () => {
  const { t } = useTranslation("about");
  const [appVersion, setAppVersion] = useState<string>();
  const [pathToLogs, setPathToLogs] = useState<string>();
  const [appName, setAppName] = useState<string>();

  const [latestVersion, setLatestVersion] = useState<string>();

  const { checkForUpdates, updateAvailable, isChecking, showUpdateModal } = useUpdater();

  const colorScheme = useComputedColorScheme("dark");
  const [feedbackFormLoading, setFeedbackFormLoading] = useState(false);

  const openFeedbackForm = async () => {
    const feedback = Sentry.getFeedback();
    if (!feedback) {
      // Sentry is not initialised (shouldn't happen in the main window), fall back to GitHub
      open("https://github.com/cohstats/coh3-stats-desktop-app/issues");
      return;
    }

    setFeedbackFormLoading(true);
    try {
      const form = await feedback.createForm({
        colorScheme,
        tags: { source: "about-page" },
        formTitle: t("feedback.form.title"),
        submitButtonLabel: t("feedback.form.submit"),
        cancelButtonLabel: t("feedback.form.cancel"),
        confirmButtonLabel: t("feedback.form.confirm"),
        nameLabel: t("feedback.form.nameLabel"),
        namePlaceholder: t("feedback.form.namePlaceholder"),
        emailLabel: t("feedback.form.emailLabel"),
        emailPlaceholder: t("feedback.form.emailPlaceholder"),
        messageLabel: t("feedback.form.messageLabel"),
        messagePlaceholder: t("feedback.form.messagePlaceholder"),
        isRequiredLabel: t("feedback.form.required"),
        successMessageText: t("feedback.form.success"),
        // Each open creates a fresh dialog, so drop it from the DOM once it's closed
        onFormClose: () => form.removeFromDom(),
        onFormSubmitted: () => form.removeFromDom(),
      });
      form.appendToDom();
      form.open();
    } catch (error) {
      console.error("Failed to open the feedback form", error);
    } finally {
      setFeedbackFormLoading(false);
    }
  };

  useEffect(() => {
    (async () => {
      getVersion().then((version) => setAppVersion(version));
      events.open_about();
      appLocalDataDir().then((path) => setPathToLogs(path));
      getName().then((name) => setAppName(name));

      fetch(config.COHS3STATS_API_UPDATE_ROUTE)
        .then(async (response) => {
          const data = await response.json();
          setLatestVersion(data.version.replace("v", ""));
        })
        .catch((error) => {
          console.error("Error:", error);
        });
    })();
  }, []);

  return (
    <Box p="xl" pt={"md"}>
      {/* Top section with logo and version info */}
      <Grid style={{ margin: 0 }}>
        <Grid.Col span="auto">
          <Title size="h3">{t("title", { appName })}</Title>
          <Divider p="xs" mt={"xs"} />
          <Group gap="xs">
            <Title order={4}>{t("version.label")}</Title>
            <Code color="green" data-testid="app-version">
              {appVersion}
            </Code>
          </Group>
          {config.MS_STORE_EDITION && (
            <Text component="p" size="sm" c="dimmed" mt="xs">
              {t("version.msStoreEdition")}
            </Text>
          )}
          {!config.MS_STORE_EDITION &&
            latestVersion !== appVersion &&
            latestVersion !== undefined &&
            appVersion &&
            (() => {
              const versionComparison = compareVersions(appVersion, latestVersion);

              if (versionComparison < 0) {
                // Current version is older than latest
                return (
                  <>
                    <Space h="xs" />
                    <Text component="p" size="sm" c={"red"}>
                      {t("version.outdated", { latestVersion })}
                    </Text>
                    <Group gap="xs" mt="xs">
                      <Button
                        size="xs"
                        leftSection={<IconDownload size={16} />}
                        onClick={() => {
                          if (updateAvailable) {
                            showUpdateModal();
                          } else {
                            checkForUpdates();
                          }
                        }}
                        loading={isChecking}
                      >
                        {updateAvailable
                          ? t("version.installUpdate")
                          : t("version.checkForUpdates")}
                      </Button>
                      <Text component="span" size="sm" c="dimmed">
                        <Trans
                          t={t}
                          i18nKey="version.downloadManually"
                          components={{
                            anchor: (
                              <Anchor
                                href="https://coh3stats.com/desktop-app"
                                target="_blank"
                                rel="noopener noreferrer"
                              />
                            ),
                          }}
                        />
                      </Text>
                    </Group>
                    <Space h="xs" />
                  </>
                );
              } else if (versionComparison > 0) {
                // Current version is newer than latest
                return (
                  <>
                    <Space h="xs" />
                    <Text component="p" size="sm" c={"yellow"}>
                      <Trans
                        t={t}
                        i18nKey="version.newerThanStable"
                        values={{ appVersion, latestVersion }}
                        components={{
                          anchor: (
                            <Anchor
                              href="https://coh3stats.com/desktop-app"
                              target="_blank"
                              rel="noopener noreferrer"
                            />
                          ),
                        }}
                      />
                    </Text>
                    <Space h="xs" />
                  </>
                );
              }

              return null;
            })()}
          <Text component="p" size="sm">
            <Trans
              t={t}
              i18nKey="links.website"
              components={{ anchor: <Anchor onClick={() => open(config.COH3STATS_BASE_ULR)} /> }}
            />
          </Text>
          <Text component="p" size="sm">
            <Trans
              t={t}
              i18nKey="links.help"
              components={{
                bugLink: (
                  <Anchor
                    onClick={() =>
                      open("https://github.com/cohstats/coh3-stats-desktop-app/issues")
                    }
                  />
                ),
                donateLink: <Anchor onClick={() => open("https://coh3stats.com/about")} />,
                discordLink: <Anchor onClick={() => open(config.DISCORD_JOIN_LINK)} />,
              }}
            />
          </Text>
        </Grid.Col>
        <Grid.Col span="content" pl={"md"}>
          <img src={logoBig} alt={t("logoAlt")} width={130} />
        </Grid.Col>
      </Grid>
      <Group>
        {!config.MS_STORE_EDITION ? (
          <Anchor
            href={config.MS_STORE_LINK}
            target="_blank"
            rel="noopener"
            onClick={(e) => {
              e.preventDefault();
              open(config.MS_STORE_LINK);
            }}
          >
            <Button
              size="mg"
              variant="filled"
              leftSection={<IconBrandWindows size={20} style={{ marginLeft: 6 }} />}
            >
              {t("getOnMsStore")}
            </Button>
          </Anchor>
        ) : (
          <Button onClick={() => open(config.KOFI_LINK)}>
            <Group gap="xs">
              <img
                src="https://storage.ko-fi.com/cdn/cup-border.png"
                alt={t("donate.kofiAlt")}
                width={18}
              />
              {t("donate.button")}
            </Group>
          </Button>
        )}
        <DiscordIcon />
      </Group>
      <Space h={"md"} />

      {/* Full-width content sections */}
      <Divider />
      <Space h={"xs"} />

      <Title order={4}>{t("arrangedTeams.title")}</Title>
      <Text component="p" size="sm">
        <Trans
          t={t}
          i18nKey="arrangedTeams.description"
          components={{
            anchor: <Anchor onClick={() => open("https://coh3stats.com/about#arrangedteams")} />,
          }}
        />
      </Text>

      <Space h={"xs"} />
      <Title order={4}>{t("reportingBug.title")}</Title>
      <Text component="p" size="sm">
        {t("reportingBug.description")}{" "}
        <Code> C:\Users\Username\Documents\My Games\Company of Heroes 3\warnings.log</Code>
        <br />
        <br />
        {t("reportingBug.appLogs", { appName })}
        <br />
        <Code>{pathToLogs}\logs</Code>
      </Text>

      <Space h={"xs"} />
      <Title order={4}>{t("feedback.title")}</Title>
      <Text component="p" size="sm">
        {t("feedback.description")}
      </Text>
      <Button
        leftSection={<IconMessageCircle size={16} />}
        onClick={openFeedbackForm}
        loading={feedbackFormLoading}
      >
        {t("feedback.button")}
      </Button>

      <Space h={"lg"} />
      <Title order={4}>{t("donate.title")}</Title>
      <Text component="p" size="sm">
        {t("donate.paragraph1")}
      </Text>
      <Text component="p" size="sm">
        {t("donate.paragraph2")}
      </Text>
      <Text component="p" size="sm">
        {t("donate.paragraph3")}
      </Text>
      <Space h={"xs"} />
      <Group>
        <Button onClick={() => open(config.KOFI_LINK)}>
          <Group gap="xs">
            <img
              src="https://storage.ko-fi.com/cdn/cup-border.png"
              alt={t("donate.kofiAlt")}
              width={18}
            />
            {t("donate.button")}
          </Group>
        </Button>
        <DiscordIcon />
      </Group>

      <Space h={"lg"} />
      <Text component="p" size="sm">
        © 2023 - 2026 COH Stats
      </Text>
    </Box>
  );
};
