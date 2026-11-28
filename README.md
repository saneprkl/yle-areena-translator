# Yle Areena Translator

A browser extension that translates Yle Areena subtitles while you watch,
using DeepL or Google Cloud Translation with your own API key.

Not affiliated with Yle, DeepL or Google.

## Install

You need Node.js 22.13 or newer and a Chromium-based browser such as Brave or
Chrome.

```
npm install
npm run build
```

1. Open `brave://extensions`.
2. Turn on Developer mode.
3. Click "Load unpacked" and select the `dist` folder.
4. Open the extension's options and add a DeepL key, or a Google Cloud key
   with the Cloud Translation API enabled.

## Use

Open a video on Areena and turn subtitles on. In the player, switch
translation on and pick a provider and language. The star pins a language to
the top of the list.

## Good to know

- Lines are translated up to 30 seconds ahead, so you may use slightly more
  quota than you watch.
- Translations are cached in the browser to avoid paying for them twice.
- Google Cloud Translation is free for the first 500,000 characters a month
  and becomes paid after that. The extension stops using Google at 450,000
  characters. This is counted locally, so check your real usage in Google
  Cloud Console.
- API keys are kept in the browser's synced extension storage.

## Development

```
npm run dev         # rebuild when source files change
npm run typecheck
```

After a build, reload the extension in `brave://extensions` and refresh the
Areena tab. `npm run dev` doesn't copy changes in `static/`, so run
`npm run build` for those.

Languages are listed in `src/features/translation/languages.ts`.

For debug logs, run this in the extension's service worker console:
`chrome.storage.local.set({ logLevel: "debug" })`
