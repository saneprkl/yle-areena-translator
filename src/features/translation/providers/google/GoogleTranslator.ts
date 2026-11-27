import { findLanguage } from "../../languages";
import type { Translator } from "../../Translator";
import { sendGoogleTranslate } from "./googleMessages";

export const googleTranslator: Translator = {
  translate: async (
    texts: string[],
    targetLanguage: string,
    sourceLanguage?: string,
  ): Promise<string[]> => {
    return sendGoogleTranslate({
      texts,
      targetLang: findLanguage(targetLanguage)?.google ?? targetLanguage,
      sourceLang: sourceLanguage && findLanguage(sourceLanguage)?.google,
    });
  },
};
