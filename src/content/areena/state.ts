import {
  DEFAULT_LANGUAGE,
  findLanguage,
} from "../../features/translation/languages";
import {
  STORAGE_PINNED_LANGUAGES,
  STORAGE_STATE_KEY,
} from "../../global/constants";
import type { ToggleState, TranslationProvider } from "../../global/types";

const DEFAULT_STATE: ToggleState = {
  enabled: false,
  targetLang: DEFAULT_LANGUAGE,
  provider: "deepl",
};

const isTranslationProvider = (
  value: unknown,
): value is TranslationProvider => {
  return value === "deepl" || value === "google";
};

export const loadState = async (): Promise<ToggleState> => {
  const stored = await chrome.storage.sync.get([STORAGE_STATE_KEY]);
  const v = stored[STORAGE_STATE_KEY] as Partial<ToggleState> | undefined;

  if (
    !v ||
    typeof v.enabled !== "boolean" ||
    typeof v.targetLang !== "string"
  ) {
    return DEFAULT_STATE;
  }

  return {
    enabled: v.enabled,
    targetLang: findLanguage(v.targetLang)
      ? v.targetLang
      : DEFAULT_STATE.targetLang,
    provider: isTranslationProvider(v.provider)
      ? v.provider
      : DEFAULT_STATE.provider,
  };
};

export const saveState = async (state: ToggleState): Promise<void> => {
  await chrome.storage.sync.set({
    [STORAGE_STATE_KEY]: state,
  });
};

// Language codes in the order they were pinned.
export const loadPinnedLanguages = async (): Promise<string[]> => {
  const stored = await chrome.storage.sync.get([STORAGE_PINNED_LANGUAGES]);
  const value: unknown = stored[STORAGE_PINNED_LANGUAGES];

  if (!Array.isArray(value)) return [];

  const codes = value.filter(
    (code): code is string =>
      typeof code === "string" && findLanguage(code) !== undefined,
  );

  return Array.from(new Set(codes));
};

export const togglePinnedLanguage = async (code: string): Promise<string[]> => {
  const pinned = await loadPinnedLanguages();

  const next = pinned.includes(code)
    ? pinned.filter((other) => other !== code)
    : [...pinned, code];

  await chrome.storage.sync.set({ [STORAGE_PINNED_LANGUAGES]: next });

  return next;
};
