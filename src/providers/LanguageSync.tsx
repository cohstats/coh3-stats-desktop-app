import { useEffect } from "react";
import i18n from "../i18n";
import { useLanguage } from "../config-store/languageConfig";

/** Applies the language saved in the config store to i18next. */
export const LanguageSync: React.FC = () => {
  const [language] = useLanguage();

  useEffect(() => {
    if (language && i18n.language !== language) {
      i18n.changeLanguage(language);
    }
  }, [language]);

  return null;
};
