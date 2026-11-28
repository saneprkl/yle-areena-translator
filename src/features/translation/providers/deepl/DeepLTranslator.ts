import { findLanguage } from "../../languages";
import type { Translator } from "../../Translator";
import { sendDeeplTranslate } from "./deeplMessages";

export const deeplTranslator: Translator = {
  translate: async (
    texts: string[],
    targetLanguage: string,
    sourceLanguage?: string,
  ): Promise<string[]> => {
    return sendDeeplTranslate({
      texts,
      targetLang: findLanguage(targetLanguage)?.deepl ?? targetLanguage,
      sourceLang: sourceLanguage && findLanguage(sourceLanguage)?.deepl,
    });
  },
};
