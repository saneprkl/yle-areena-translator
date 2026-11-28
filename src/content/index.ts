import {
  loadPinnedLanguages,
  loadState,
  saveState,
  togglePinnedLanguage,
} from "./areena/state";

import { TranslatorSession } from "./areena/TranslatorSession";
import { AreenaUI } from "./areena/ui/AreenaUI";
import { createLogger, initLogging } from "../global/logger";
import type { ToggleState } from "../global/types";

const log = createLogger("content/index");
void initLogging();

const SYNC_DELAY_MS = 250;

type Mounted = {
  video: HTMLVideoElement;
  ui: AreenaUI;
  session: TranslatorSession | null;
};

let mounted: Mounted | null = null;
let syncTimer: number | null = null;
let stateQueue: Promise<void> = Promise.resolve();

// State changes run one at a time, so quick successive clicks cannot interleave.
const enqueue = (task: () => Promise<void>): void => {
  stateQueue = stateQueue
    .then(task)
    .catch((err: unknown) => log.error("state update failed", err));
};

// The only place sessions are replaced.
const applyState = (target: Mounted, state: ToggleState): void => {
  target.ui.setToggleLabel(state.enabled);
  target.ui.setProvider(state.provider);
  target.ui.setLanguage(state.targetLang);

  target.session?.stop();
  target.session = null;

  if (!state.enabled) {
    target.ui.hideSubtitle();
    return;
  }

  target.session = new TranslatorSession(
    target.video,
    state.targetLang,
    state.provider,
    target.ui,
  );

  target.session.start();
};

// `change` returns the new state, or null when there is nothing to change.
const updateState = (
  target: Mounted,
  change: (current: ToggleState) => ToggleState | null,
): void => {
  enqueue(async () => {
    const next = change(await loadState());
    if (!next) return;

    await saveState(next);

    log.info("new state", next);

    if (mounted === target) applyState(target, next);
  });
};

const unmount = (): void => {
  mounted?.session?.stop();
  mounted?.ui.destroy();
  mounted = null;
};

const mount = (video: HTMLVideoElement): void => {
  log.info("mount()", {
    currentSrc: video.currentSrc || null,
    textTrackCount: video.textTracks.length,
  });

  const ui = new AreenaUI();
  ui.mount(video);

  const target: Mounted = { video, ui, session: null };
  mounted = target;

  ui.setOnToggle(() => {
    updateState(target, (current) => ({
      ...current,
      enabled: !current.enabled,
    }));
  });

  ui.setOnProviderChange((provider) => {
    updateState(target, (current) =>
      current.provider === provider ? null : { ...current, provider },
    );
  });

  ui.setOnLanguageChange((targetLang) => {
    updateState(target, (current) =>
      current.targetLang === targetLang ? null : { ...current, targetLang },
    );
  });

  // Pinning only reorders the list, so the session is left running.
  ui.setOnTogglePin((code) => {
    enqueue(async () => {
      const pinned = await togglePinnedLanguage(code);

      if (mounted === target) target.ui.setPinnedLanguages(pinned);
    });
  });

  enqueue(async () => {
    const pinned = await loadPinnedLanguages();

    if (mounted === target) target.ui.setPinnedLanguages(pinned);
  });

  enqueue(async () => {
    const state = await loadState();

    log.info("loaded state", state);

    if (mounted === target) applyState(target, state);
  });
};

const syncWithPage = (): void => {
  const video = document.querySelector("video");

  if (video && mounted?.video === video) {
    mounted.ui.reattachToggle(video);
    return;
  }

  // The video was removed or replaced.
  unmount();

  if (video) mount(video);
};

// Pages mutate constantly, so checks are batched.
const scheduleSync = (): void => {
  if (syncTimer !== null) return;

  syncTimer = window.setTimeout(() => {
    syncTimer = null;
    syncWithPage();
  }, SYNC_DELAY_MS);
};

new MutationObserver(scheduleSync).observe(document.documentElement, {
  childList: true,
  subtree: true,
});

syncWithPage();
