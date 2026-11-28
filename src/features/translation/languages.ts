export type Language = {
  // The code used in saved settings and cache keys.
  code: string;
  label: string;
  // The codes each provider expects.
  deepl: string;
  google: string;
};

// Only languages that both providers support, so switching provider is safe.
export const LANGUAGES: readonly Language[] = [
  { code: "EN", label: "English", deepl: "EN", google: "en" },
  { code: "AR", label: "العربية", deepl: "AR", google: "ar" },
  { code: "DA", label: "Dansk", deepl: "DA", google: "da" },
  { code: "DE", label: "Deutsch", deepl: "DE", google: "de" },
  { code: "ES", label: "Español", deepl: "ES", google: "es" },
  { code: "ET", label: "Eesti", deepl: "ET", google: "et" },
  { code: "FI", label: "Suomi", deepl: "FI", google: "fi" },
  { code: "FR", label: "Français", deepl: "FR", google: "fr" },
  { code: "HU", label: "Magyar", deepl: "HU", google: "hu" },
  { code: "IT", label: "Italiano", deepl: "IT", google: "it" },
  { code: "NL", label: "Nederlands", deepl: "NL", google: "nl" },
  { code: "NB", label: "Norsk", deepl: "NB", google: "no" },
  { code: "PL", label: "Polski", deepl: "PL", google: "pl" },
  { code: "PT", label: "Português (BR)", deepl: "PT-BR", google: "pt" },
  { code: "SV", label: "Svenska", deepl: "SV", google: "sv" },
  { code: "TR", label: "Türkçe", deepl: "TR", google: "tr" },
  { code: "RU", label: "Русский", deepl: "RU", google: "ru" },
  { code: "UK", label: "Українська", deepl: "UK", google: "uk" },
  { code: "ZH", label: "中文 (简体)", deepl: "ZH", google: "zh-CN" },
  { code: "JA", label: "日本語", deepl: "JA", google: "ja" },
  { code: "KO", label: "한국어", deepl: "KO", google: "ko" },
];

export const DEFAULT_LANGUAGE = "EN";

export const findLanguage = (code: string): Language | undefined => {
  return LANGUAGES.find((language) => language.code === code);
};

// Areena subtitles are Finnish or Swedish. Returns undefined for anything else,
// which leaves detection to the provider.
export const toSourceLanguage = (
  trackLanguage: string,
): "FI" | "SV" | undefined => {
  const primary = trackLanguage.toLowerCase().split("-")[0];

  if (primary === "fi" || primary === "fin") return "FI";
  if (primary === "sv" || primary === "swe") return "SV";

  return undefined;
};
