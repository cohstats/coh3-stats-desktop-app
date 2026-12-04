// Languages the app UI is translated into. Keep in sync with the locstring files the
// backend downloads (`LOCALES` in src-tauri/src/coh3_data.rs), so game data (unit names,
// maps, ...) is available in the same languages as the UI.
// Also keep `<Resources>` in src-tauri/gen/windows/AppxManifest.xml.template in sync, so the
// Microsoft Store lists the language as supported.
// Codes match the folder names used on coh3stats.com (public/locales/<code>).
// `flag` is a country code of an SVG in public/flags/4x3/.
export const SUPPORTED_LANGUAGES = [
  { code: "en", label: "English", flag: "gb" },
  { code: "de", label: "Deutsch", flag: "de" },
  { code: "ko", label: "한국어", flag: "kr" },
  { code: "zh-Hans", label: "简体中文", flag: "cn" },
  { code: "fr", label: "Français", flag: "fr" },
  { code: "ru", label: "Русский", flag: "ru" },
] as const;

export const getLanguageFlagUrl = (code: string): string | undefined => {
  const language = SUPPORTED_LANGUAGES.find((l) => l.code === code);
  return language ? `/flags/4x3/${language.flag}.svg` : undefined;
};

export type LanguageCode = (typeof SUPPORTED_LANGUAGES)[number]["code"];

export const DEFAULT_LANGUAGE: LanguageCode = "en";

export const isSupportedLanguage = (value: unknown): value is LanguageCode =>
  SUPPORTED_LANGUAGES.some((l) => l.code === value);

/**
 * Maps a BCP 47 tag (eg. from `navigator.language`) to one of our languages.
 * "de-AT" -> "de", "zh-CN" / "zh-Hans-CN" -> "zh-Hans". Traditional Chinese
 * (zh-TW, zh-HK, zh-Hant) is not translated, so it falls back to English.
 */
export const matchLanguage = (tag: string | undefined | null): LanguageCode => {
  if (!tag) return DEFAULT_LANGUAGE;
  const parts = tag.toLowerCase().split(/[-_]/);
  const [base] = parts;

  if (base === "zh") {
    const traditional = parts.some((p) => p === "hant" || p === "tw" || p === "hk" || p === "mo");
    return traditional ? DEFAULT_LANGUAGE : "zh-Hans";
  }

  const match = SUPPORTED_LANGUAGES.find((l) => l.code === base);
  return match ? match.code : DEFAULT_LANGUAGE;
};

/** Best guess of the user's language from the OS / webview locale. */
export const detectSystemLanguage = (): LanguageCode =>
  matchLanguage(typeof navigator !== "undefined" ? navigator.language : undefined);
