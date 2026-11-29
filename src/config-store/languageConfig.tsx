import { configValueFactory } from "./configValueFactory";
import { detectSystemLanguage, isSupportedLanguage, LanguageCode } from "../i18n/languages";

// UI language. Defaults to the system language when it is one we translate, else English.
const [getLanguage, useLanguage] = configValueFactory<LanguageCode>(
  "language",
  async () => detectSystemLanguage(),
  async (value, _store, defaultValue) => (isSupportedLanguage(value) ? value : defaultValue),
);

export { getLanguage, useLanguage };
