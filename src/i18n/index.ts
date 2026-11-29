import i18n, { Resource } from "i18next";
import { initReactI18next } from "react-i18next";
import {
  DEFAULT_LANGUAGE,
  detectSystemLanguage,
  LanguageCode,
  SUPPORTED_LANGUAGES,
} from "./languages";

import common from "./locales/en/common.json";
import settings from "./locales/en/settings.json";
import game from "./locales/en/game.json";
import recentGames from "./locales/en/recentGames.json";
import leaderboards from "./locales/en/leaderboards.json";
import about from "./locales/en/about.json";
import replays from "./locales/en/replays.json";

// Translations are bundled into the app (no network/fs loading), split into one
// namespace per screen, the same way as coh3stats.com.
// English is the source of truth and defines the type of every t("...") key (i18next.d.ts).
// To add a namespace: add <ns>.json for every language and import the English one here.
// To add a language: add its folder to locales/ and an entry to SUPPORTED_LANGUAGES.
// The in-game overlay and the OBS streamer overlay are intentionally not translated.
export const defaultNS = "common";

export const enResources = {
  common,
  settings,
  game,
  recentGames,
  leaderboards,
  about,
  replays,
} as const;

// All other languages: ./locales/<language>/<namespace>.json
const localeFiles = import.meta.glob<Record<string, unknown>>("./locales/*/*.json", {
  eager: true,
  import: "default",
});

const buildResources = (): Resource => {
  const resources: Resource = { en: enResources };
  for (const [path, translations] of Object.entries(localeFiles)) {
    const [, language, namespace] = path.match(/\.\/locales\/([^/]+)\/([^/]+)\.json$/) ?? [];
    if (!language || language === "en") continue;
    resources[language] ??= {};
    resources[language][namespace] = translations;
  }
  return resources;
};

export const resources = buildResources();

// Every supported language must have a folder, a missing one would silently show English
const missingLanguages = SUPPORTED_LANGUAGES.map((l) => l.code).filter(
  (code: LanguageCode) => !resources[code],
);
if (missingLanguages.length > 0) {
  console.error(`[i18n] Missing translations for: ${missingLanguages.join(", ")}`);
}

i18n.use(initReactI18next).init({
  resources,
  // Start with the system language so there is no flash of English while the
  // saved language is read from the config store (see LanguageSync).
  lng: detectSystemLanguage(),
  fallbackLng: DEFAULT_LANGUAGE,
  supportedLngs: SUPPORTED_LANGUAGES.map((l) => l.code),
  defaultNS,
  ns: Object.keys(enResources),
  // Resources are bundled, so init synchronously and render translated text right away.
  initAsync: false,
  interpolation: {
    // React already escapes rendered values
    escapeValue: false,
  },
});

i18n.on("languageChanged", (lng) => {
  document.documentElement.lang = lng;
});
document.documentElement.lang = i18n.language;

export default i18n;
