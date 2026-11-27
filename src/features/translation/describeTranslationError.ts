import type { TranslationProvider } from "../../global/types";

const PROVIDER_NAMES: Record<TranslationProvider, string> = {
  deepl: "DeepL",
  google: "Google",
};

// Turns a failed request into the short message shown in place of the subtitle.
export const describeTranslationError = (
  error: unknown,
  provider: TranslationProvider,
): string => {
  const name = PROVIDER_NAMES[provider];
  const message = error instanceof Error ? error.message : String(error);
  const status = Number(/\bHTTP (\d{3})\b/.exec(message)?.[1]);

  if (message.includes("Extension context invalidated")) {
    return "The extension was reloaded. Refresh this page.";
  }

  if (/Missing \w+ API key/.test(message)) {
    return `Add your ${name} API key in the extension options.`;
  }

  if (message.includes("monthly translation limit reached")) {
    return "The extension's monthly Google limit has been reached.";
  }

  if (status === 456) {
    return `Your ${name} quota is used up.`;
  }

  if (status === 429 || /rate limit/i.test(message)) {
    return `${name} is receiving too many requests. Retrying…`;
  }

  // Google reports an invalid key as 400 rather than 401 or 403.
  if (status === 401 || status === 403 || /API key not valid/i.test(message)) {
    return `${name} rejected the request. Check your API key and settings in the extension options.`;
  }

  if (/timed out/i.test(message)) {
    return `${name} is not responding. Retrying…`;
  }

  if (message.includes("Failed to fetch")) {
    return `Could not reach ${name}. Retrying…`;
  }

  if (status) {
    return `${name} returned an error (HTTP ${status}). Retrying…`;
  }

  return "Translation unavailable. Retrying…";
};
