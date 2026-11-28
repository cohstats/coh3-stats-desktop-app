import "i18next";
import { defaultNS, resources } from "./index";

// Makes t("...") keys type-checked against the English translations.
declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: typeof defaultNS;
    resources: (typeof resources)["en"];
  }
}
