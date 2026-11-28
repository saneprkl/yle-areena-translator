import { normalize } from "./utils";
import { getAreenaVideoId } from "./video";
import { TranslationService } from "../../features/translation/TranslationService";
import { describeTranslationError } from "../../features/translation/describeTranslationError";
import { toSourceLanguage } from "../../features/translation/languages";
import type { TranslationProvider } from "../../global/types";
import { NativeSubtitleHider } from "./nativeSubtitles";
import { getCueText, pickSubtitleTrack } from "./tracks";
import type { AreenaUI } from "./ui/AreenaUI";
import { createLogger, initLogging } from "../../global/logger";

const log = createLogger("areena/TranslatorSession");
void initLogging();

const RETRY_BASE_MS = 2000;
const RETRY_MAX_MS = 60_000;

// When an untranslated line is due within the trigger window, everything in the
// longer window is translated in one request.
const PREFETCH_TRIGGER_S = 10;
const PREFETCH_AHEAD_S = 30;
const PREFETCH_MAX_TEXTS = 40;

const toTexts = (cues: TextTrackCue[]): string[] => {
  return cues.map(getCueText).map(normalize).filter(Boolean);
};

export class TranslatorSession {
  private readonly translationService: TranslationService;

  private running = false;

  private failureCount = 0;
  private retryAt = 0;
  private errorNotice = "";

  private track: TextTrack | null = null;
  // True once cached translations are loaded for the attached track.
  private trackReady = false;
  private prefetching = false;

  private videoId = getAreenaVideoId();

  private hider = new NativeSubtitleHider();

  private renderInFlight = false;
  private renderQueued = false;

  private tracksList: TextTrackList | null = null;
  private tracksHandler: (() => void) | null = null;
  private tracksPoll: number | null = null;

  private attaching = false;
  private attachQueued = false;

  private missingHintTimer: number | null = null;
  private showingMissingHint = false;

  constructor(
    private video: HTMLVideoElement,
    private targetLang: string,
    private provider: TranslationProvider,
    private ui: AreenaUI,
  ) {
    this.translationService = new TranslationService(
      this.targetLang,
      this.provider,
      this.videoId,
    );
  }

  start = (): void => {
    this.running = true;

    log.info("start()", {
      videoId: this.videoId,
      targetLang: this.targetLang,
      provider: this.provider,
      textTrackCount: this.video.textTracks.length,
      currentSrc: this.video.currentSrc || null,
    });

    this.logTracks("start");

    this.hider.hide(this.video);

    this.installTrackWatchers();
    this.requestAttachTrack();
  };

  stop = (): void => {
    log.info("stop()", {
      videoId: this.videoId,
      targetLang: this.targetLang,
      provider: this.provider,
    });

    this.running = false;

    this.uninstallTrackWatchers();
    this.clearMissingHint();

    this.detachTrack();

    this.ui.hideSubtitle();
    this.hider.restore();
  };

  private logTracks = (where: string): void => {
    const tracks = Array.from(this.video.textTracks ?? []).map((t, i) => ({
      index: i,
      kind: t.kind,
      label: t.label,
      language: t.language,
      mode: t.mode,
      cues: t.cues?.length ?? 0,
      activeCues: t.activeCues?.length ?? 0,
    }));

    log.debug(`tracks @ ${where}`, tracks);
  };

  private installTrackWatchers = (): void => {
    if (this.tracksList) return;

    const list = this.video.textTracks;
    this.tracksList = list;

    const handler = () => {
      this.logTracks("watcher");
      this.requestAttachTrack();
      void this.prefetch();
    };

    this.tracksHandler = handler;

    list.addEventListener("addtrack", handler as EventListener);
    list.addEventListener("removetrack", handler as EventListener);
    list.addEventListener("change", handler as EventListener);

    this.video.addEventListener("loadedmetadata", handler, {
      passive: true,
    });

    this.video.addEventListener("loadstart", handler, {
      passive: true,
    });

    this.video.addEventListener("emptied", handler, {
      passive: true,
    });

    this.tracksPoll = window.setInterval(handler, 500);

    log.info("installed track watchers");
  };

  private uninstallTrackWatchers = (): void => {
    if (!this.tracksList || !this.tracksHandler) return;

    const list = this.tracksList;
    const handler = this.tracksHandler;

    list.removeEventListener("addtrack", handler as EventListener);
    list.removeEventListener("removetrack", handler as EventListener);
    list.removeEventListener("change", handler as EventListener);

    this.video.removeEventListener("loadedmetadata", handler);
    this.video.removeEventListener("loadstart", handler);
    this.video.removeEventListener("emptied", handler);

    if (this.tracksPoll) {
      window.clearInterval(this.tracksPoll);
      this.tracksPoll = null;
    }

    this.tracksList = null;
    this.tracksHandler = null;
  };

  private requestAttachTrack = (): void => {
    if (!this.running) return;

    if (
      this.track &&
      this.tracksList &&
      !this.isTrackStillPresent(this.track, this.tracksList)
    ) {
      log.warn("current track disappeared; detaching");
      this.detachTrack();
    }

    const candidate = pickSubtitleTrack(this.video);

    if (!candidate) {
      log.debug("pickSubtitleTrack() returned no candidate");
      this.scheduleMissingHint();
      return;
    }

    log.debug("pickSubtitleTrack() chose", {
      kind: candidate.kind,
      label: candidate.label,
      language: candidate.language,
      mode: candidate.mode,
      cues: candidate.cues?.length ?? 0,
      activeCues: candidate.activeCues?.length ?? 0,
    });

    this.clearMissingHint();

    if (candidate === this.track) return;

    void this.attachTrack(candidate);
  };

  private isTrackStillPresent = (
    track: TextTrack,
    list: TextTrackList,
  ): boolean => {
    for (let i = 0; i < list.length; i++) {
      if (list[i] === track) return true;
    }

    return false;
  };

  private handleCueChange = (): void => {
    log.debug("cuechange fired", {
      mode: this.track?.mode,
      cues: this.track?.cues?.length ?? 0,
      activeCues: this.track?.activeCues?.length ?? 0,
      currentTime: this.video.currentTime,
    });

    void this.render();
  };

  private detachTrack = (): void => {
    if (this.track) {
      this.track.removeEventListener("cuechange", this.handleCueChange);

      log.info("detached track", {
        kind: this.track.kind,
        label: this.track.label,
        language: this.track.language,
      });
    }

    this.track = null;
    this.trackReady = false;
  };

  private attachTrack = async (track: TextTrack): Promise<void> => {
    if (!this.running) return;

    if (this.attaching) {
      this.attachQueued = true;
      return;
    }

    this.attaching = true;

    try {
      this.detachTrack();

      this.track = track;
      this.hider.hideTrack(track);

      log.info("attached track", {
        kind: track.kind,
        label: track.label,
        language: track.language,
        cues: track.cues?.length ?? 0,
        activeCues: track.activeCues?.length ?? 0,
      });

      this.videoId = getAreenaVideoId();

      await this.translationService.loadForVideo(this.videoId);

      // The session may have been stopped, or the track dropped, while loading.
      if (!this.running || this.track !== track) return;

      this.trackReady = true;
      track.addEventListener("cuechange", this.handleCueChange);

      await this.render();
    } finally {
      this.attaching = false;

      if (this.attachQueued) {
        this.attachQueued = false;
        this.requestAttachTrack();
      }
    }
  };

  private scheduleMissingHint = (): void => {
    if (this.missingHintTimer || this.showingMissingHint) return;

    this.missingHintTimer = window.setTimeout(() => {
      this.missingHintTimer = null;

      if (!this.running || this.track) return;

      this.showingMissingHint = true;

      log.info("showing missing subtitle hint");

      this.ui.showSubtitle(
        "Waiting for subtitles… (turn subtitles on in the player)",
      );
    }, 1500);
  };

  private clearMissingHint = (): void => {
    if (this.missingHintTimer) {
      window.clearTimeout(this.missingHintTimer);
      this.missingHintTimer = null;
    }

    if (this.showingMissingHint) {
      this.showingMissingHint = false;
      this.ui.hideSubtitle();
    }
  };

  private render = async (): Promise<void> => {
    if (!this.running || !this.track) return;

    if (this.renderInFlight) {
      this.renderQueued = true;
      return;
    }

    this.renderInFlight = true;

    try {
      const track = this.track;
      const active = Array.from(track.activeCues ?? []);

      if (!active.length) {
        log.debug("render(): no active cues", {
          mode: track.mode,
          cues: track.cues?.length ?? 0,
          currentTime: this.video.currentTime,
        });

        this.ui.hideSubtitle();
        return;
      }

      const originals = toTexts(active);

      log.debug("render(): active cue texts", { originals });

      if (!originals.length) {
        log.warn("render(): cue text existed but normalized to empty");
        this.ui.hideSubtitle();
        return;
      }

      const sourceLang = toSourceLanguage(track.language);

      // The subtitles are already in the chosen language.
      if (sourceLang === this.targetLang) {
        this.ui.showSubtitle(originals.join("\n"));
        return;
      }

      // While backing off after a failure, only cached translations are used.
      if (Date.now() < this.retryAt) {
        const cached = this.translationService.getCached(originals);
        this.ui.showSubtitle(cached?.join("\n") ?? this.errorNotice);
        return;
      }

      try {
        const translated = await this.translationService.translate(
          originals,
          sourceLang,
        );

        // A reply that arrives after stop() or a track switch is stale.
        if (!this.running || this.track !== track) return;

        this.failureCount = 0;
        this.ui.showSubtitle(translated.join("\n"));
      } catch (err: unknown) {
        if (!this.running || this.track !== track) return;

        this.registerFailure(err);
        this.ui.showSubtitle(this.errorNotice);
      }
    } finally {
      this.renderInFlight = false;

      if (this.renderQueued) {
        this.renderQueued = false;
        void this.render();
      }
    }
  };

  // Translates upcoming lines before they are due, one request at a time.
  private prefetch = async (): Promise<void> => {
    const track = this.track;

    if (!this.running || !track || !this.trackReady) return;
    if (this.prefetching || Date.now() < this.retryAt) return;

    const sourceLang = toSourceLanguage(track.language);
    if (sourceLang === this.targetLang) return;

    const soon = this.upcomingTexts(track, PREFETCH_TRIGGER_S);
    if (!this.translationService.findMissing(soon).length) return;

    const batch = this.translationService
      .findMissing(this.upcomingTexts(track, PREFETCH_AHEAD_S))
      .slice(0, PREFETCH_MAX_TEXTS);

    this.prefetching = true;

    try {
      await this.translationService.translate(batch, sourceLang);
      this.failureCount = 0;
    } catch (err: unknown) {
      if (this.running && this.track === track) this.registerFailure(err);
    } finally {
      this.prefetching = false;
    }
  };

  // The texts of cues showing now or starting within the given time.
  private upcomingTexts = (track: TextTrack, seconds: number): string[] => {
    const now = this.video.currentTime;

    return toTexts(
      Array.from(track.cues ?? []).filter(
        (cue) => cue.endTime > now && cue.startTime <= now + seconds,
      ),
    );
  };

  private registerFailure = (err: unknown): void => {
    // Requests that fail together count as one failure.
    if (Date.now() < this.retryAt) return;

    const retryInMs = Math.min(
      RETRY_BASE_MS * 2 ** this.failureCount,
      RETRY_MAX_MS,
    );

    this.failureCount++;
    this.retryAt = Date.now() + retryInMs;
    this.errorNotice = describeTranslationError(err, this.provider);

    log.error(
      `${this.provider} translation failed, retrying in ${retryInMs} ms: ${this.errorNotice}`,
      err,
    );
  };
}
