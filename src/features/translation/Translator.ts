// Languages are given as the codes defined in languages.ts.
export interface Translator {
  translate(
    texts: string[],
    targetLanguage: string,
    sourceLanguage?: string,
  ): Promise<string[]>;
}
