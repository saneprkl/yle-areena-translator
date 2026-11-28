import type { TranslationProvider } from "../../global/types";
import { createLogger, initLogging } from "../../global/logger";
import type { Translator } from "./Translator";
import { TranslationCache } from "./TranslationCache";
import { getTranslator } from "./translators";

const log = createLogger("translation/TranslationService");
void initLogging();

export class TranslationService {
  private readonly translator: Translator;
  private readonly cache: TranslationCache;

  // Requests in progress, by source text, so no text is requested twice.
  private readonly pending = new Map<string, Promise<void>>();

  constructor(
    private readonly targetLang: string,
    private readonly provider: TranslationProvider,
    videoId: string,
  ) {
    this.translator = getTranslator(provider);

    this.cache = new TranslationCache(targetLang, provider, videoId);
  }

  loadForVideo = async (videoId: string): Promise<void> => {
    await this.cache.loadForVideo(videoId);
  };

  findMissing = (texts: string[]): string[] => {
    return Array.from(new Set(texts.filter((text) => !this.cache.has(text))));
  };

  // Null unless every text can be answered without calling the provider.
  getCached = (texts: string[]): string[] | null => {
    return this.findMissing(texts).length ? null : this.cache.resolve(texts);
  };

  translate = async (
    texts: string[],
    sourceLang?: string,
  ): Promise<string[]> => {
    const unrequested = this.findMissing(texts).filter(
      (text) => !this.pending.has(text),
    );

    if (unrequested.length) {
      const request = this.request(unrequested, sourceLang).finally(() => {
        for (const text of unrequested) this.pending.delete(text);
      });

      for (const text of unrequested) this.pending.set(text, request);
    }

    await Promise.all(
      texts.map((text) => this.pending.get(text) ?? Promise.resolve()),
    );

    return this.cache.resolve(texts);
  };

  private request = async (
    texts: string[],
    sourceLang?: string,
  ): Promise<void> => {
    log.info("calling translation provider", {
      provider: this.provider,
      sourceLang: sourceLang ?? null,
      targetLang: this.targetLang,
      texts,
    });

    const translated = await this.translator.translate(
      texts,
      this.targetLang,
      sourceLang,
    );

    log.info("translation provider returned", {
      provider: this.provider,
      translated,
    });

    this.cache.setTranslations(texts, translated);
  };
}
