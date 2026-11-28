import { CACHE_PREFIX, CACHE_VERSION } from "../../global/constants";
import { createLogger, initLogging } from "../../global/logger";
import type { TranslationProvider } from "../../global/types";

const log = createLogger("translation/TranslationCache");
void initLogging();

type CacheRecord = {
  v: number;
  updatedAt: number;
  map: Record<string, string>;
};

const MAX_ENTRIES = 1200;
const SAVE_DELAY_MS = 600;

// chrome.storage.local holds about 10 MB, so old records are pruned before that.
const PRUNE_ABOVE_BYTES = 8_000_000;
const PRUNE_TO_BYTES = 6_000_000;

const cacheKey = (
  videoId: string,
  targetLang: string,
  provider: TranslationProvider,
): string => {
  return `${CACHE_PREFIX}:v${CACHE_VERSION}:${provider}:${videoId}:${targetLang}`;
};

// Removes the least recently used cache records, never the one named by keepKey.
const pruneCache = async (keepKey: string): Promise<void> => {
  const all: Record<string, unknown> = await chrome.storage.local.get(null);

  const oldestFirst = Object.entries(all)
    .filter(([key]) => key.startsWith(`${CACHE_PREFIX}:`) && key !== keepKey)
    .map(([key, value]) => ({
      key,
      updatedAt: (value as Partial<CacheRecord> | undefined)?.updatedAt ?? 0,
    }))
    .sort((a, b) => a.updatedAt - b.updatedAt);

  let used = await chrome.storage.local.getBytesInUse(null);
  const stale: string[] = [];

  for (const { key } of oldestFirst) {
    if (used <= PRUNE_TO_BYTES) break;

    used -= await chrome.storage.local.getBytesInUse(key);
    stale.push(key);
  }

  if (stale.length) {
    await chrome.storage.local.remove(stale);
    log.info("pruned translation cache", { removed: stale.length });
  }
};

const writeRecord = async (key: string, record: CacheRecord): Promise<void> => {
  try {
    await chrome.storage.local.set({ [key]: record });
  } catch {
    // Most likely out of space: make room and try once more.
    await pruneCache(key);
    await chrome.storage.local.set({ [key]: record });
  }

  if ((await chrome.storage.local.getBytesInUse(null)) > PRUNE_ABOVE_BYTES) {
    await pruneCache(key);
  }
};

export class TranslationCache {
  private cache = new Map<string, string>();
  private saveTimers = new Map<string, number>();

  constructor(
    private readonly targetLang: string,
    private readonly provider: TranslationProvider,
    private videoId: string,
  ) {}

  loadForVideo = async (videoId: string): Promise<void> => {
    if (videoId === this.videoId && this.cache.size) return;

    this.videoId = videoId;
    this.cache = await this.load();

    // Saving again refreshes updatedAt, which marks the record as recently used.
    if (this.cache.size) this.queueSave();
  };

  has = (text: string): boolean => {
    return this.cache.has(text);
  };

  setTranslations = (
    sourceTexts: string[],
    translatedTexts: string[],
  ): void => {
    for (let i = 0; i < sourceTexts.length; i++) {
      this.cache.set(sourceTexts[i], translatedTexts[i] ?? "");
    }

    this.queueSave();
  };

  resolve = (texts: string[]): string[] => {
    return texts.map((text) => this.cache.get(text) || text);
  };

  private load = async (): Promise<Map<string, string>> => {
    const key = cacheKey(this.videoId, this.targetLang, this.provider);
    const cache = new Map<string, string>();

    try {
      const obj = await chrome.storage.local.get([key]);
      const record = obj[key] as CacheRecord | undefined;

      if (record?.map) {
        for (const [source, translation] of Object.entries(record.map)) {
          cache.set(source, translation);
        }
      }
    } catch (e: unknown) {
      log.warn("failed to load translation cache", e);
    }

    return cache;
  };

  private queueSave = (): void => {
    const key = cacheKey(this.videoId, this.targetLang, this.provider);
    const cache = this.cache;

    window.clearTimeout(this.saveTimers.get(key));

    const timer = window.setTimeout(() => {
      this.saveTimers.delete(key);

      const entries = Array.from(cache.entries()).slice(-MAX_ENTRIES);

      const record: CacheRecord = {
        v: CACHE_VERSION,
        updatedAt: Date.now(),
        map: Object.fromEntries(entries),
      };

      void writeRecord(key, record).catch((e: unknown) =>
        log.warn("failed to save translation cache", e),
      );
    }, SAVE_DELAY_MS);

    this.saveTimers.set(key, timer);
  };
}
