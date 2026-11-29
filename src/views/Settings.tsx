import {
  Box,
  Group,
  Stack,
  Divider,
  Input,
  ActionIcon,
  Text,
  Button,
  Tooltip,
  Checkbox,
  Slider,
  Anchor,
  Switch,
  Spoiler,
  Select,
  Modal,
  Image,
} from "@mantine/core";
import { appDataDir } from "@tauri-apps/api/path";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import React, { useEffect, useState } from "react";
import { IconCheck, IconCopy, IconInfoCircle, IconPlayerPlay, IconX } from "@tabler/icons-react";
import { open } from "@tauri-apps/plugin-dialog";
import { open as openLink } from "@tauri-apps/plugin-shell";
import {
  useLogFilePath,
  useMapViewSettings,
  useShowMapSectors,
  useShowExtendedPlayerInfo,
  usePlaybackPath,
} from "../game-data-provider/configValues";
import { emit } from "@tauri-apps/api/event";
import { usePlaySound, usePlaySoundVolume } from "../game-found/gameSoundConfigValues";
import { useAutoSwitchToGame } from "../game-found/autoSwitchConfigValues";
import { useBringToFrontOnGameFound } from "../game-found/bringToFrontConfigValues";
import { useAutoMuteEnabled, useMuteOnlyOutOfGame } from "../game-found/audioMuteConfigValues";
import { useGameOverlayEnabled } from "../game-found/gameOverlayConfigValues";
import {
  useShowFlagsOverlay,
  useAlwaysShowOverlay,
  useStreamerOverlayEnabled,
} from "../streamer-overlay/configValues";
import { playSound as playSoundFunc } from "../game-found/playSound";
import events from "../mixpanel/mixpanel";
import { useGameData } from "../game-data-provider/GameDataProvider";
import { relaunch } from "@tauri-apps/plugin-process";
import { getMapsUrlOnCDN } from "../utils/utils";
import { MapViewSettings } from "../game-data-provider/GameData-types";
import { ColorSchemeToggle } from "../components/ToggleCollorShemeButton";
import { useFontScale } from "../config-store/fontScaleConfig";
import { useLanguage } from "../config-store/languageConfig";
import { getLanguageFlagUrl, isSupportedLanguage, SUPPORTED_LANGUAGES } from "../i18n/languages";
import { Trans, useTranslation } from "react-i18next";
import config from "../config";
import { Link } from "react-router";
import { Routes } from "../Router";

export const Settings: React.FC = () => {
  const gameData = useGameData();
  const [logFilePath, setLogFilePath] = useLogFilePath();
  const [playbackPath, setPlaybackPath] = usePlaybackPath();
  const [playSound, setPlaySound] = usePlaySound();
  const [playSoundVolume, setPlaySoundVolume] = usePlaySoundVolume();
  const [autoSwitchToGame, setAutoSwitchToGame] = useAutoSwitchToGame();
  const [bringToFrontOnGameFound, setBringToFrontOnGameFound] = useBringToFrontOnGameFound();
  const [autoMuteEnabled, setAutoMuteEnabled] = useAutoMuteEnabled();
  const [muteOnlyOutOfGame, setMuteOnlyOutOfGame] = useMuteOnlyOutOfGame();
  const [gameOverlayEnabled, setGameOverlayEnabled] = useGameOverlayEnabled();
  const [showFlagsOverlay, setShowFlagsOverlay] = useShowFlagsOverlay();
  const [alwaysShowOverlay, setAlwaysShowOverlay] = useAlwaysShowOverlay();
  const [mapViewSettings, setMapViewSettings] = useMapViewSettings();
  const [showMapSectors, setShowMapSectors] = useShowMapSectors();
  const [showExtendedPlayerInfo, setShowExtendedPlayerInfo] = useShowExtendedPlayerInfo();
  const [fontScale, setFontScale] = useFontScale();
  const [language, setLanguage] = useLanguage();
  const { t } = useTranslation("settings");

  const [streamerOverlayEnabled, setStreamerOverlayEnabled] = useStreamerOverlayEnabled();
  const [appDataPath, setAppDataPath] = useState<string>("");
  const [restartRequired, setRestartRequired] = useState<boolean>(false);
  const [friendsGroupModalOpened, setFriendsGroupModalOpened] = useState<boolean>(false);
  const [gameOverlayModalOpened, setGameOverlayModalOpened] = useState<boolean>(false);

  useEffect(() => {
    events.open_settings();
  }, []);

  useEffect(() => {
    const getAppDataPath = async () => {
      const path = await appDataDir();
      setAppDataPath(path);
    };
    if (appDataPath === "") {
      getAppDataPath();
    }
  }, [appDataPath]);

  const openLogfileDialog = async () => {
    const selected = await open({
      title: t("logFile.dialogTitle"),
      multiple: false,
      directory: false,
      defaultPath: logFilePath,
      filters: [
        {
          name: t("logFile.dialogFilterName"),
          extensions: ["log"],
        },
      ],
    });
    if (selected !== null) {
      events.settings_changed("logFilePath", selected as string);
      setLogFilePath(selected as string);
    }
  };

  const openPlaybackDialog = async () => {
    const selected = await open({
      title: t("playback.dialogTitle"),
      multiple: false,
      directory: true,
      defaultPath: playbackPath,
    });
    if (selected !== null) {
      events.settings_changed("playbackPath", selected as string);
      setPlaybackPath(selected as string).then(() => emit("playback-dir-changed", selected));
    }
  };

  return (
    <>
      <Box p="xl" pt={"md"}>
        <Stack>
          <Tooltip multiline w={600} label={t("logFile.requiredTooltip")}>
            <div>
              {t("logFile.required")} <IconInfoCircle size={20} style={{ marginBottom: -4 }} />
            </div>
          </Tooltip>
          <Group>
            <div data-testid="log-file-path-label">{t("logFile.pathLabel")}</div>
            <div>
              <Group gap="xs">
                <Group gap={"xs"}>
                  <Input
                    value={logFilePath ? logFilePath : ""}
                    style={{ width: 500 }}
                    readOnly
                    data-testid="log-file-path-input"
                  />
                  <Button variant="default" onClick={openLogfileDialog}>
                    {t("select")}
                  </Button>
                </Group>
                <Tooltip
                  label={logFilePath !== undefined ? t("logFile.found") : t("logFile.notFound")}
                >
                  <ActionIcon
                    variant="light"
                    color={logFilePath !== undefined ? "green" : "red"}
                    radius="xl"
                  >
                    {logFilePath !== undefined ? (
                      <IconCheck size="1.125rem" />
                    ) : (
                      <IconX size="1.125rem" />
                    )}
                  </ActionIcon>
                </Tooltip>
              </Group>
            </div>
          </Group>
          {/* Playback directory section hidden - kept for potential future use */}
          {false && (
            <>
              <Tooltip multiline w={650} label={t("playback.tooltip")}>
                <div>
                  {t("playback.title")} <IconInfoCircle size={20} style={{ marginBottom: -4 }} />
                </div>
              </Tooltip>
              <Group>
                <div>{t("playback.pathLabel")}</div>
                <div>
                  <Group gap="xs">
                    <Group gap={"xs"}>
                      <Input
                        value={playbackPath ? playbackPath : ""}
                        style={{ width: 500 }}
                        readOnly
                        data-testid="playback-path-input"
                      />
                      <Button variant="default" onClick={openPlaybackDialog}>
                        {t("select")}
                      </Button>
                    </Group>
                    <Tooltip
                      label={
                        playbackPath !== undefined ? t("playback.found") : t("playback.notFound")
                      }
                    >
                      <ActionIcon
                        variant="light"
                        color={playbackPath !== undefined ? "green" : "red"}
                        radius="xl"
                      >
                        {playbackPath !== undefined ? (
                          <IconCheck size="1.125rem" />
                        ) : (
                          <IconX size="1.125rem" />
                        )}
                      </ActionIcon>
                    </Tooltip>
                  </Group>
                </div>
              </Group>
            </>
          )}
          <Divider />
          <Text fw={700}>{t("gameFound.title")}</Text>
          <Stack gap="md" pl="md">
            <Group>
              <Checkbox
                checked={playSound === undefined ? false : playSound}
                onChange={(event) => {
                  events.settings_changed("play_sound", `${event.currentTarget.checked}`);
                  setPlaySound(event.currentTarget.checked);
                }}
              />
              <div>{t("gameFound.playSound")}</div>
              <Tooltip label={t("gameFound.playSound")}>
                <ActionIcon radius="xl" variant="filled" color="blue" onClick={playSoundFunc}>
                  <IconPlayerPlay size="1.125rem" />
                </ActionIcon>
              </Tooltip>
              <Text>{t("gameFound.volume")}</Text>
              <Slider
                min={0.1}
                max={1}
                step={0.1}
                style={{ width: "100px" }}
                label={playSoundVolume ? <>{playSoundVolume.toFixed(1)}</> : null}
                value={playSoundVolume}
                onChange={setPlaySoundVolume}
                onChangeEnd={(value) => {
                  events.settings_changed("play_sound_volume", value);
                }}
              />
            </Group>

            <Group>
              <div>
                <Checkbox
                  checked={autoSwitchToGame === undefined ? true : autoSwitchToGame}
                  onChange={(event) => {
                    events.settings_changed(
                      "auto_switch_to_game",
                      `${event.currentTarget.checked}`,
                    );
                    setAutoSwitchToGame(event.currentTarget.checked);
                  }}
                />
              </div>
              <Tooltip multiline w={450} label={t("gameFound.switchToGameTabTooltip")}>
                <div>
                  {t("gameFound.switchToGameTab")}{" "}
                  <IconInfoCircle size={20} style={{ marginBottom: -4 }} />
                </div>
              </Tooltip>
            </Group>

            <Group>
              <div>
                <Checkbox
                  checked={
                    bringToFrontOnGameFound === undefined ? false : bringToFrontOnGameFound
                  }
                  onChange={(event) => {
                    events.settings_changed(
                      "bring_to_front_on_game_found",
                      `${event.currentTarget.checked}`,
                    );
                    setBringToFrontOnGameFound(event.currentTarget.checked);
                  }}
                />
              </div>
              <Tooltip multiline w={450} label={t("gameFound.bringToFrontTooltip")}>
                <div>
                  {t("gameFound.bringToFront")}{" "}
                  <IconInfoCircle size={20} style={{ marginBottom: -4 }} />
                </div>
              </Tooltip>
            </Group>
          </Stack>
          <Divider />
          <Text fw={700}>{t("audio.title")}</Text>
          <Stack gap="md" pl="md">
            <Group>
              <div>
                <Checkbox
                  checked={autoMuteEnabled ?? true}
                  onChange={(event) => {
                    events.settings_changed("autoMuteEnabled", `${event.currentTarget.checked}`);
                    setAutoMuteEnabled(event.currentTarget.checked);
                  }}
                />
              </div>
              <Tooltip multiline w={300} label={t("audio.autoMuteTooltip")}>
                <div>
                  {t("audio.autoMute")} <IconInfoCircle size={20} style={{ marginBottom: -4 }} />
                </div>
              </Tooltip>
            </Group>

            <Group>
              <div>
                <Checkbox
                  disabled={!autoMuteEnabled}
                  checked={muteOnlyOutOfGame ?? false}
                  onChange={(event) => {
                    events.settings_changed(
                      "muteOnlyOutOfGame",
                      `${event.currentTarget.checked}`,
                    );
                    setMuteOnlyOutOfGame(event.currentTarget.checked);
                  }}
                />
              </div>
              <Tooltip multiline w={300} label={t("audio.muteOnlyInMenuTooltip")}>
                <div>
                  {t("audio.muteOnlyInMenu")}{" "}
                  <IconInfoCircle size={20} style={{ marginBottom: -4 }} />
                </div>
              </Tooltip>
            </Group>
          </Stack>
          <Divider mt={"md"} />
          <Group gap="xs">
            <Text fw={700}>{t("supporter.title")}</Text>
            <Tooltip multiline w={400} label={t("supporter.tooltip")}>
              <Anchor component={Link} to={Routes.ABOUT} c="dimmed" display={"flex"}>
                <IconInfoCircle size={20} />
              </Anchor>
            </Tooltip>
          </Group>
          <Stack gap="md" pl="md">
            {/* This is the overlay drawn on top of the game itself. Not to be confused
                with the OBS Streamer Overlay section below, which is for viewers. */}
            <Group>
              {config.MS_STORE_EDITION ? (
                <Switch
                  data-testid="game-overlay-toggle"
                  aria-label={t("gameOverlay.title")}
                  onLabel={t("on")}
                  offLabel={t("off")}
                  size="md"
                  checked={gameOverlayEnabled === undefined ? false : gameOverlayEnabled}
                  onChange={(event) => {
                    events.settings_changed(
                      "gameOverlayEnabled",
                      `${event.currentTarget.checked}`,
                    );
                    setGameOverlayEnabled(event.currentTarget.checked);
                  }}
                />
              ) : (
                <Tooltip multiline w={300} label={t("gameOverlay.msStoreOnly")}>
                  <div>
                    <Switch
                      data-testid="game-overlay-toggle"
                      aria-label={t("gameOverlay.title")}
                      disabled
                      onLabel={t("on")}
                      offLabel={t("off")}
                      size="md"
                      checked={false}
                    />
                  </div>
                </Tooltip>
              )}
              <Text fw={500}>{t("gameOverlay.title")}</Text>
              <Button
                variant="default"
                size="compact-xs"
                onClick={() => setGameOverlayModalOpened(true)}
              >
                {t("learnMore")}
              </Button>
            </Group>
            <Text size="sm" c="dimmed">
              {t("gameOverlay.description")}
            </Text>

            <Group>
              <Tooltip label={t("friendsGroups.msStoreOnly")}>
                <div>
                  <Switch
                    data-testid="friends-group-detection-toggle"
                    aria-label={t("friendsGroups.title")}
                    disabled
                    onLabel={t("on")}
                    offLabel={t("off")}
                    size="md"
                    checked={config.MS_STORE_EDITION}
                  />
                </div>
              </Tooltip>
              <Text fw={500}>{t("friendsGroups.title")}</Text>
              <Button
                variant="default"
                size="compact-xs"
                onClick={() => setFriendsGroupModalOpened(true)}
              >
                {t("learnMore")}
              </Button>
            </Group>
            <Text size="sm" c="dimmed">
              {t("friendsGroups.description")}
            </Text>
          </Stack>

          <Modal
            opened={friendsGroupModalOpened}
            onClose={() => setFriendsGroupModalOpened(false)}
            title={t("friendsGroups.title")}
            size="xl"
            centered
          >
            <Stack gap="sm">
              <Text size="sm">{t("friendsGroups.modalText")}</Text>
              <Text size="sm" fw={700}>
                {t("friendsGroups.msStoreOnly")}
              </Text>
              <Text size="sm" fw={700}>
                <Anchor component={Link} to={Routes.ABOUT}>
                  {t("supporter.learnMoreMsStore")}
                </Anchor>
              </Text>
              <Image
                src="/friends-group-detection.png"
                alt={t("friendsGroups.imageAlt")}
                style={{ borderRadius: 7 }}
              />
            </Stack>
          </Modal>

          <Modal
            opened={gameOverlayModalOpened}
            onClose={() => setGameOverlayModalOpened(false)}
            title={t("gameOverlay.title")}
            size="95%"
            styles={{ content: { maxWidth: 1920 } }}
            centered
          >
            <Stack gap="sm">
              <Text size="sm">{t("gameOverlay.modalText")}</Text>
              <Text size="sm" fw={700}>
                {t("gameOverlay.modalRequirements")}
              </Text>
              {!config.MS_STORE_EDITION && (
                <>
                  <Text size="sm" fw={700}>
                    {t("gameOverlay.msStoreOnly")}
                  </Text>
                  <Text size="sm" fw={700}>
                    <Anchor component={Link} to={Routes.ABOUT}>
                      {t("supporter.learnMoreMsStore")}
                    </Anchor>
                  </Text>
                </>
              )}
              <Image
                src="/overlay-example.webp"
                alt={t("gameOverlay.imageAlt")}
                style={{ borderRadius: 7 }}
              />
            </Stack>
          </Modal>
          <Divider />
          <Group>
            <Checkbox
              data-testid="show-extended-player-info-checkbox"
              checked={showExtendedPlayerInfo === undefined ? false : showExtendedPlayerInfo}
              onChange={(event) => {
                events.settings_changed(
                  "show_extended_player_info",
                  `${event.currentTarget.checked}`,
                );
                setShowExtendedPlayerInfo(event.currentTarget.checked);
              }}
            />
            <Tooltip multiline w={600} label={t("extendedPlayerInfo.tooltip")}>
              <div>
                {t("extendedPlayerInfo.label")}{" "}
                <IconInfoCircle size={20} style={{ marginBottom: -4 }} />{" "}
              </div>
            </Tooltip>

            <div>
              <Group>
                <img
                  src={`example-extended-player-${showExtendedPlayerInfo ? "" : "no"}info.webp`}
                  alt={t("extendedPlayerInfo.imageAlt")}
                  // width={250}
                  height={70}
                  style={{
                    // objectFit: "cover",
                    borderRadius: 7,
                  }}
                />
              </Group>
            </div>
          </Group>
          <Group>
            <Select
              label={<Text>{t("mapView.label")}</Text>}
              allowDeselect={false}
              withCheckIcon={false}
              value={mapViewSettings}
              data={[
                { value: "default", label: t("mapView.default") },
                { value: "tm", label: t("mapView.tm") },
                { value: "colored", label: t("mapView.colored") },
                { value: "none", label: t("mapView.none") },
              ]}
              onChange={(value) => {
                events.settings_changed("mapViewSettings", `${value}`);
                setMapViewSettings(value as "string");
              }}
            />
            <img
              src={
                getMapsUrlOnCDN("catania_crossing_6p", mapViewSettings as MapViewSettings) || ""
              }
              alt={t("mapView.imageAlt")}
              width={250}
              height={50}
              style={{
                objectFit: "cover",
                borderRadius: 7,
              }}
            />
          </Group>
          <Group>
            <Checkbox
              data-testid="show-map-sectors-checkbox"
              aria-label={t("mapSectors.label")}
              checked={showMapSectors === undefined ? true : showMapSectors}
              onChange={(event) => {
                events.settings_changed("show_map_sectors", `${event.currentTarget.checked}`);
                setShowMapSectors(event.currentTarget.checked);
              }}
            />
            <Tooltip multiline w={400} label={t("mapSectors.tooltip")}>
              <div>
                {t("mapSectors.label")} <IconInfoCircle size={20} style={{ marginBottom: -4 }} />
              </div>
            </Tooltip>
          </Group>
          <Group>
            <div data-testid="color-scheme-toggle">
              <ColorSchemeToggle />
            </div>
            <div>{t("colorTheme")}</div>
          </Group>
          <Group>
            <Select
              data-testid="language-select"
              label={t("language")}
              allowDeselect={false}
              w={260}
              data={SUPPORTED_LANGUAGES.map((l) => ({ value: l.code, label: l.label }))}
              leftSection={
                language ? (
                  <Image src={getLanguageFlagUrl(language)} alt="" w={20} h={15} />
                ) : undefined
              }
              renderOption={({ option }) => (
                <Group gap="xs" wrap="nowrap">
                  <Image src={getLanguageFlagUrl(option.value)} alt="" w={20} h={15} />
                  <span>{option.label}</span>
                </Group>
              )}
              value={language ?? null}
              onChange={(value) => {
                if (value && isSupportedLanguage(value)) {
                  events.settings_changed("language", value);
                  setLanguage(value);
                }
              }}
            />
          </Group>
          <Group>
            <div>{t("fontScale")}</div>
            <Group gap="md">
              <Slider
                min={0.7}
                max={1.2}
                step={0.1}
                style={{ width: "200px" }}
                label={(value) => `${Math.round(value * 100)}%`}
                value={fontScale ?? 1.0}
                onChange={setFontScale}
                onChangeEnd={(value) => {
                  events.settings_changed("fontScale", value);
                }}
                marks={[
                  { value: 0.7, label: "70%" },
                  { value: 0.8, label: "80%" },
                  { value: 0.9, label: "90%" },
                  { value: 1.0, label: "100%" },
                  { value: 1.1, label: "110%" },
                  { value: 1.2, label: "120%" },
                ]}
              />
            </Group>
          </Group>
          <Divider mt={"md"} />
          <Group>
            <Text fw={700}>{t("obs.title")}</Text>
            <Switch
              data-testid="obs-overlay-toggle"
              onLabel={t("on")}
              offLabel={t("off")}
              size="md"
              checked={streamerOverlayEnabled === undefined ? false : streamerOverlayEnabled}
              onChange={(event) => {
                events.settings_changed(
                  "streamerOverlayEnabled",
                  `${event.currentTarget.checked}`,
                );
                setStreamerOverlayEnabled(event.currentTarget.checked);
                setRestartRequired(true);
              }}
            />
          </Group>
          <Group>
            <div>
              {restartRequired ? (
                <Group>
                  <Text c="red" data-testid="obs-restart-required">
                    {t("obs.restartRequired")}
                  </Text>
                  <Button
                    data-testid="obs-restart-button"
                    variant="outline"
                    color="red"
                    size="compact-md"
                    onClick={async () => {
                      // Relaunch doesn't work well in dev mode
                      await relaunch();
                    }}
                  >
                    {t("obs.restart")}
                  </Button>
                </Group>
              ) : null}
            </div>
          </Group>
          <Group>
            <div>
              <Checkbox
                data-testid="obs-only-show-ingame-checkbox"
                disabled={streamerOverlayEnabled === undefined ? false : !streamerOverlayEnabled}
                checked={alwaysShowOverlay === undefined ? true : !alwaysShowOverlay}
                onChange={(event) => {
                  events.settings_changed("alwaysShowOverlay", `${!event.currentTarget.checked}`);
                  setAlwaysShowOverlay(!event.currentTarget.checked);
                  if (gameData) {
                    gameData.reloadLogFile();
                  }
                }}
              />
            </div>
            <div>{t("obs.onlyShowIngame")}</div>
          </Group>
          <Group>
            <div>
              <Checkbox
                data-testid="obs-show-flags-checkbox"
                disabled={streamerOverlayEnabled === undefined ? false : !streamerOverlayEnabled}
                checked={showFlagsOverlay === undefined ? false : showFlagsOverlay}
                onChange={(event) => {
                  events.settings_changed("showFlagsOverlay", `${event.currentTarget.checked}`);
                  setShowFlagsOverlay(event.currentTarget.checked);
                  if (gameData) {
                    gameData.reloadLogFile();
                  }
                }}
              />
            </div>
            <div>{t("obs.showFlags")}</div>
          </Group>
          <div>
            <Text fw={700}>
              <Trans
                t={t}
                i18nKey="obs.instructions"
                components={{
                  setup: (
                    <Anchor
                      inherit
                      onClick={() =>
                        openLink(
                          "https://github.com/cohstats/coh3-stats-desktop-app#setup-obs-streamer-overlay",
                        )
                      }
                    />
                  ),
                  css: (
                    <Anchor
                      inherit
                      onClick={() =>
                        openLink(
                          "https://github.com/cohstats/coh3-stats-desktop-app#custom-css-for-the-overlay",
                        )
                      }
                    />
                  ),
                }}
              />
            </Text>
          </div>
          <Group>
            <Text>{t("obs.availableAt")}</Text>
            <Input
              value={"http://localhost:47824"}
              style={{ width: 250 }}
              readOnly
              disabled={streamerOverlayEnabled === undefined ? false : !streamerOverlayEnabled}
            />
            <Tooltip label={t("copy")}>
              <ActionIcon
                disabled={streamerOverlayEnabled === undefined ? false : !streamerOverlayEnabled}
                onClick={() => {
                  writeText("http://localhost:47824");
                }}
              >
                <IconCopy size="1.125rem" />
              </ActionIcon>
            </Tooltip>
          </Group>
          <Spoiler
            maxHeight={0}
            showLabel={t("obs.deprecatedLocalFile")}
            hideLabel={t("obs.hide")}
          >
            <div style={{ paddingLeft: 10 }}>
              <Text>{t("obs.localFileIssue")}</Text>
              <Group>
                <Text>{t("obs.localFilePath")}</Text>
                <Input
                  value={appDataPath}
                  style={{ width: 500 }}
                  readOnly
                  disabled={
                    streamerOverlayEnabled === undefined ? false : !streamerOverlayEnabled
                  }
                />
                <Tooltip label={t("copy")}>
                  <ActionIcon
                    disabled={
                      streamerOverlayEnabled === undefined ? false : !streamerOverlayEnabled
                    }
                    onClick={() => {
                      writeText(appDataPath);
                    }}
                  >
                    <IconCopy size="1.125rem" />
                  </ActionIcon>
                </Tooltip>
              </Group>
            </div>
          </Spoiler>
        </Stack>
      </Box>
    </>
  );
};
