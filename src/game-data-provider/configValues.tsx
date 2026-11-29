import { configValueFactory } from "../config-store/configValueFactory";
import { invoke } from "@tauri-apps/api/core";

/** Default game path from the backend, or undefined when the backend can't find it. */
const resolveDefaultPath = async (command: string): Promise<string | undefined> => {
  try {
    return (await invoke(command)) as string;
  } catch (e) {
    console.warn(`${command} failed:`, e);
    return undefined;
  }
};

const pathExists = async (path: string | undefined): Promise<boolean> =>
  !!path && ((await invoke("check_path_exists", { path })) as boolean);

const [getLogFilePath, useLogFilePath] = configValueFactory<string | undefined>(
  "logFilePath",
  async () => resolveDefaultPath("default_log_file_path"),
  async (value, store, defaultValue) => {
    if (await pathExists(value)) {
      return value;
    }
    if (await pathExists(defaultValue)) {
      return defaultValue;
    }

    return undefined;
  },
);

const [getPlaybackPath, usePlaybackPath] = configValueFactory<string | undefined>(
  "playbackPath",
  // The command rejects when the folder doesn't exist (game not installed / never played
  // a match) - that's an expected state, not an error.
  async () => resolveDefaultPath("default_playback_path"),
  async (value, store, defaultValue) => {
    if (await pathExists(value)) {
      return value;
    }
    if (await pathExists(defaultValue)) {
      return defaultValue;
    }

    return undefined;
  },
);

const [getMapViewSettings, useMapViewSettings] = configValueFactory<string>(
  "mapViewSettings",
  async () => "default",
);

const [getShowMapSectors, useShowMapSectors] = configValueFactory<boolean>(
  "showMapSectors",
  async () => true,
);

const [getShowExtendedPlayerInfo, useShowExtendedPlayerInfo] = configValueFactory<boolean>(
  "showExtendedPlayerInfo",
  async () => false,
);

const [getPlayerProfileID, usePlayerProfileID] = configValueFactory<string | null>(
  "playerProfileID",
  async () => null,
);

export {
  getPlaybackPath,
  usePlaybackPath,
  getLogFilePath,
  useLogFilePath,
  useMapViewSettings,
  useShowMapSectors,
  useShowExtendedPlayerInfo,
  usePlayerProfileID,
};
