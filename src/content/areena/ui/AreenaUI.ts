import {
  findLanguage,
  LANGUAGES,
  type Language,
} from "../../../features/translation/languages";
import type { TranslationProvider } from "../../../global/types";
import { ControlsKeepAlive } from "./ControlsKeepAlive";
import { SubtitleOverlay } from "./SubtitleOverlay/SubtitleOverlay";

// How long the floating controls stay visible after the pointer stops.
const FALLBACK_HIDE_MS = 4000;

// Appearance shared by the controls next to the toggle button.
const CONTROL_STYLE: Partial<CSSStyleDeclaration> = {
  padding: "6px 8px",
  borderRadius: "999px",
  border: "1px solid rgba(255,255,255,0.28)",
  background: "rgba(0,0,0,0.35)",
  color: "#fff",
  fontFamily:
    'system-ui, -apple-system, Segoe UI, Roboto, "Noto Sans", Arial, sans-serif',
  fontSize: "13px",
  fontWeight: "700",
  cursor: "pointer",
  pointerEvents: "auto",
  userSelect: "none",
};

// The select's translucent background and white text would leave the open list
// hard to read, so list entries set both colours themselves.
const applyListColors = (el: HTMLElement): void => {
  el.style.color = "#fff";
  el.style.backgroundColor = "#1c1c1c";
};

const createOption = (value: string, text: string): HTMLOptionElement => {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = text;
  applyListColors(option);
  return option;
};

const createLanguageGroup = (
  label: string,
  languages: readonly Language[],
): HTMLOptGroupElement => {
  const group = document.createElement("optgroup");
  group.label = label;
  applyListColors(group);
  group.append(...languages.map((l) => createOption(l.code, l.label)));
  return group;
};

// Drawn rather than typed, because the position of a text star within its line
// depends on the font. The points are centred in the 24 x 24 view box.
const createStarIcon = (): SVGSVGElement => {
  const ns = "http://www.w3.org/2000/svg";

  const icon = document.createElementNS(ns, "svg");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("aria-hidden", "true");
  Object.assign(icon.style, {
    display: "block",
    width: "16px",
    height: "16px",
    flex: "0 0 auto",
  });

  const star = document.createElementNS(ns, "polygon");
  star.setAttribute(
    "points",
    "12,2.95 14.47,9.55 21.51,9.86 15.99,14.25 17.88,21.04 " +
      "12,17.15 6.12,21.04 8.01,14.25 2.49,9.86 9.53,9.55",
  );
  star.setAttribute("stroke", "currentColor");
  star.setAttribute("stroke-width", "1.8");
  star.setAttribute("stroke-linejoin", "round");
  icon.appendChild(star);

  return icon;
};

export class AreenaUI {
  private root: HTMLDivElement | null = null;

  private subtitle: SubtitleOverlay | null = null;

  private toggleBtn: HTMLButtonElement | null = null;
  private providerSelect: HTMLSelectElement | null = null;
  private languageSelect: HTMLSelectElement | null = null;
  private pinBtn: HTMLButtonElement | null = null;
  private pinnedLanguages: string[] = [];
  private toggleHost: HTMLDivElement | null = null;

  private fallbackHideTimer: number | null = null;
  private readonly keepAlive = new ControlsKeepAlive();

  private onToggle: (() => void | Promise<void>) | null = null;
  private onProviderChange:
    | ((provider: TranslationProvider) => void | Promise<void>)
    | null = null;
  private onLanguageChange: ((code: string) => void | Promise<void>) | null =
    null;
  private onTogglePin: ((code: string) => void | Promise<void>) | null = null;

  private boundVideo: HTMLVideoElement | null = null;

  private removeFallbackListeners: (() => void) | null = null;

  private domObserver: MutationObserver | null = null;
  private reattachRaf: number | null = null;

  mount = (video: HTMLVideoElement): void => {
    if (this.root) this.destroy();

    this.cleanupStrayUi();

    this.boundVideo = video;
    const parent = video.parentElement ?? document.body;

    if (getComputedStyle(parent).position === "static") {
      parent.style.position = "relative";
    }

    this.root = document.createElement("div");
    this.root.id = "areena-deepl-root";
    this.root.style.position = "absolute";
    this.root.style.inset = "0";
    this.root.style.zIndex = "2147483647";
    this.root.style.pointerEvents = "none";
    // Lets the subtitle size follow the width of the player.
    this.root.style.containerType = "inline-size";
    parent.appendChild(this.root);

    this.subtitle = new SubtitleOverlay();
    this.subtitle.mount(this.root);

    this.toggleBtn = document.createElement("button");
    this.toggleBtn.id = "areena-deepl-toggle";
    this.toggleBtn.type = "button";
    this.toggleBtn.setAttribute("aria-label", "Toggle translation");
    this.toggleBtn.title = "Toggle translation";
    this.toggleBtn.style.padding = "6px 10px";
    this.toggleBtn.style.borderRadius = "999px";
    this.toggleBtn.style.border = "1px solid rgba(255,255,255,0.28)";
    this.toggleBtn.style.background = "rgba(0,0,0,0.35)";
    this.toggleBtn.style.color = "#fff";
    this.toggleBtn.style.fontFamily =
      'system-ui, -apple-system, Segoe UI, Roboto, "Noto Sans", Arial, sans-serif';
    this.toggleBtn.style.fontSize = "13px";
    this.toggleBtn.style.fontWeight = "800";
    this.toggleBtn.style.cursor = "pointer";
    this.toggleBtn.style.pointerEvents = "auto";
    this.toggleBtn.style.userSelect = "none";
    this.toggleBtn.style.textShadow = "0 2px 8px rgba(0,0,0,0.9)";
    this.toggleBtn.textContent = "Translate: OFF";
    this.toggleBtn.onclick = () => void this.onToggle?.();

    this.providerSelect = this.createSelect(
      "areena-translation-provider",
      "Translation provider",
    );
    this.providerSelect.append(
      createOption("deepl", "DeepL"),
      createOption("google", "Google"),
    );

    this.providerSelect.onchange = () => {
      const provider = this.providerSelect?.value;

      if (provider === "deepl" || provider === "google") {
        void this.onProviderChange?.(provider);
      }
    };

    this.languageSelect = this.createSelect(
      "areena-translation-language",
      "Translation language",
    );
    this.renderLanguageOptions();

    this.languageSelect.onchange = () => {
      const code = this.languageSelect?.value;

      if (code) void this.onLanguageChange?.(code);
      this.updatePinButton();
    };

    this.pinBtn = document.createElement("button");
    this.pinBtn.id = "areena-translation-pin";
    this.pinBtn.type = "button";
    Object.assign(this.pinBtn.style, CONTROL_STYLE, {
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      boxSizing: "border-box",
      width: "32px",
      height: "32px",
      padding: "0",
      flex: "0 0 auto",
    });
    this.pinBtn.appendChild(createStarIcon());
    this.pinBtn.onclick = () => {
      const code = this.languageSelect?.value;

      if (code) void this.onTogglePin?.(code);
    };
    this.updatePinButton();

    for (const control of [
      this.toggleBtn,
      this.providerSelect,
      this.languageSelect,
      this.pinBtn,
    ]) {
      this.keepAlive.watch(control);
    }

    this.reattachToggle(video);
    this.startObserving(video);
  };

  destroy = (): void => {
    this.stopFallbackAutoHide();
    this.keepAlive.stop();

    if (this.domObserver) {
      this.domObserver.disconnect();
      this.domObserver = null;
    }

    if (this.reattachRaf) {
      cancelAnimationFrame(this.reattachRaf);
      this.reattachRaf = null;
    }

    this.toggleBtn?.remove();
    this.providerSelect?.remove();
    this.languageSelect?.remove();
    this.pinBtn?.remove();
    this.toggleHost?.remove();
    this.subtitle?.destroy();
    this.root?.remove();

    this.root = null;
    this.subtitle = null;
    this.toggleBtn = null;
    this.providerSelect = null;
    this.languageSelect = null;
    this.pinBtn = null;
    this.pinnedLanguages = [];
    this.toggleHost = null;
    this.onToggle = null;
    this.onProviderChange = null;
    this.onLanguageChange = null;
    this.onTogglePin = null;
    this.boundVideo = null;
  };

  private cleanupStrayUi = (): void => {
    document.querySelectorAll("#areena-deepl-root").forEach((n) => n.remove());

    document
      .querySelectorAll("#areena-deepl-toggle")
      .forEach((n) => n.remove());

    document
      .querySelectorAll("#areena-translation-provider")
      .forEach((n) => n.remove());

    document
      .querySelectorAll("#areena-translation-language")
      .forEach((n) => n.remove());

    document
      .querySelectorAll("#areena-translation-pin")
      .forEach((n) => n.remove());

    document.querySelectorAll("#areena-deepl-subs").forEach((n) => n.remove());

    document
      .querySelectorAll('[data-areena-deepl-host="1"]')
      .forEach((n) => n.remove());
  };

  private createSelect = (id: string, label: string): HTMLSelectElement => {
    const select = document.createElement("select");
    select.id = id;
    select.setAttribute("aria-label", label);
    select.title = label;
    Object.assign(select.style, CONTROL_STYLE);
    return select;
  };

  private startObserving = (video: HTMLVideoElement): void => {
    const parent = video.parentElement ?? document.body;

    this.domObserver = new MutationObserver(() => {
      if (!this.boundVideo) return;
      if (this.reattachRaf) return;

      this.reattachRaf = requestAnimationFrame(() => {
        this.reattachRaf = null;
        this.reattachToggle(this.boundVideo!);
      });
    });

    this.domObserver.observe(parent, {
      subtree: true,
      childList: true,
    });
  };

  setOnToggle = (fn: () => void | Promise<void>): void => {
    this.onToggle = fn;
  };

  setOnProviderChange = (
    fn: (provider: TranslationProvider) => void | Promise<void>,
  ): void => {
    this.onProviderChange = fn;
  };

  setOnLanguageChange = (fn: (code: string) => void | Promise<void>): void => {
    this.onLanguageChange = fn;
  };

  setOnTogglePin = (fn: (code: string) => void | Promise<void>): void => {
    this.onTogglePin = fn;
  };

  setPinnedLanguages = (codes: string[]): void => {
    this.pinnedLanguages = codes;
    this.renderLanguageOptions();
    this.updatePinButton();
  };

  setToggleLabel = (enabled: boolean): void => {
    if (!this.toggleBtn) return;

    this.toggleBtn.textContent = enabled ? "Translate: ON" : "Translate: OFF";

    this.toggleBtn.style.outline = enabled
      ? "2px solid rgba(80,200,120,0.9)"
      : "none";
  };

  setProvider = (provider: TranslationProvider): void => {
    if (!this.providerSelect) return;

    this.providerSelect.value = provider;
  };

  setLanguage = (code: string): void => {
    if (this.languageSelect) this.languageSelect.value = code;

    this.subtitle?.setLanguage(findLanguage(code)?.google ?? "");
    this.updatePinButton();
  };

  showSubtitle = (text: string): void => {
    this.subtitle?.show(text);
  };

  hideSubtitle = (): void => {
    this.subtitle?.hide();
  };

  reattachToggle = (video: HTMLVideoElement): void => {
    if (!this.root || !this.toggleBtn) return;

    const bar = this.findControlBar(video);

    if (bar) {
      if (!this.toggleHost) {
        this.toggleHost = document.createElement("div");
        this.toggleHost.setAttribute("data-areena-deepl-host", "1");
        this.toggleHost.style.display = "flex";
        this.toggleHost.style.alignItems = "center";
        this.toggleHost.style.justifyContent = "center";
        this.toggleHost.style.gap = "6px";
        this.toggleHost.style.pointerEvents = "auto";
        this.toggleHost.style.flex = "1 1 auto";
        this.toggleHost.style.minWidth = "60px";
      } else {
        this.toggleHost.setAttribute("data-areena-deepl-host", "1");
        this.toggleHost.style.display = "flex";
        this.toggleHost.style.alignItems = "center";
        this.toggleHost.style.justifyContent = "center";
        this.toggleHost.style.gap = "6px";
        this.toggleHost.style.pointerEvents = "auto";
        this.toggleHost.style.flex = "1 1 auto";
        this.toggleHost.style.minWidth = "60px";
        this.toggleHost.style.position = "";
        this.toggleHost.style.left = "";
        this.toggleHost.style.bottom = "";
        this.toggleHost.style.transform = "";
        this.toggleHost.style.opacity = "";
        this.toggleHost.style.transition = "";
      }

      bar.querySelectorAll('[data-areena-deepl-host="1"]').forEach((host) => {
        if (host !== this.toggleHost) host.remove();
      });

      const idx = Math.floor(bar.children.length / 2);
      const ref = (bar.children[idx] ?? null) as Element | null;

      if (this.toggleHost.parentElement !== bar) {
        this.toggleHost.remove();
        bar.insertBefore(this.toggleHost, ref);
      }

      this.moveControlsInto(this.toggleHost);

      this.stopFallbackAutoHide();
      return;
    }

    // Already floating, or still in a bar that is only temporarily hidden.
    if (this.toggleHost?.isConnected) return;

    // No control bar to live in: float the controls over the video instead.
    this.stopFallbackAutoHide();
    this.ensureFallbackHost();
    this.startFallbackAutoHide(video);
  };

  private findControlBar = (video: HTMLVideoElement): HTMLElement | null => {
    const container = video.parentElement ?? document.body;

    const selectors = [
      '[role="toolbar"]',
      '[class*="control-bar"]',
      '[class*="controlBar"]',
      '[class*="controls"]',
      '[class*="Controls"]',
      '[data-testid*="control"]',
      '[data-test*="control"]',
    ].join(",");

    const candidates = Array.from(
      container.querySelectorAll<HTMLElement>(selectors),
    );

    const vRect = video.getBoundingClientRect();

    const nearBottom = candidates.filter((el) => {
      const r = el.getBoundingClientRect();

      const visible = r.width > 250 && r.height > 20 && r.height < 140;

      const closeToVideo =
        r.left < vRect.right &&
        r.right > vRect.left &&
        r.bottom <= vRect.bottom + 20 &&
        r.top >= vRect.bottom - 220;

      return visible && closeToVideo;
    });

    nearBottom.sort(
      (a, b) =>
        b.getBoundingClientRect().width - a.getBoundingClientRect().width,
    );

    return nearBottom[0] ?? null;
  };

  private ensureFallbackHost = (): void => {
    if (!this.root) return;

    if (!this.toggleHost) {
      this.toggleHost = document.createElement("div");
    }

    this.toggleHost.setAttribute("data-areena-deepl-host", "1");
    this.toggleHost.style.position = "absolute";
    this.toggleHost.style.left = "50%";
    this.toggleHost.style.bottom = "12px";
    this.toggleHost.style.transform = "translateX(-50%)";
    this.toggleHost.style.pointerEvents = "auto";
    this.toggleHost.style.opacity = "0";
    this.toggleHost.style.transition = "opacity 150ms ease";

    this.toggleHost.style.display = "flex";
    this.toggleHost.style.alignItems = "center";
    this.toggleHost.style.justifyContent = "center";
    this.toggleHost.style.gap = "6px";
    this.toggleHost.style.flex = "";
    this.toggleHost.style.minWidth = "";

    if (this.toggleHost.parentElement !== this.root) {
      this.toggleHost.remove();
      this.root.appendChild(this.toggleHost);
    }

    document
      .querySelectorAll('[data-areena-deepl-host="1"]')
      .forEach((host) => {
        if (host !== this.toggleHost) host.remove();
      });

    this.moveControlsInto(this.toggleHost);
  };

  private moveControlsInto = (host: HTMLElement): void => {
    for (const control of [
      this.toggleBtn,
      this.providerSelect,
      this.languageSelect,
      this.pinBtn,
    ]) {
      if (control && control.parentElement !== host) {
        host.appendChild(control);
      }
    }
  };

  // Pinned languages come first; each language is listed once.
  private renderLanguageOptions = (): void => {
    const select = this.languageSelect;
    if (!select) return;

    const selected = select.value;
    const pinned = this.pinnedLanguages.flatMap(
      (code) => findLanguage(code) ?? [],
    );

    if (pinned.length) {
      const others = LANGUAGES.filter((l) => !pinned.includes(l));

      select.replaceChildren(
        createLanguageGroup("★ Pinned", pinned),
        createLanguageGroup("Other languages", others),
      );
    } else {
      select.replaceChildren(
        ...LANGUAGES.map((l) => createOption(l.code, l.label)),
      );
    }

    // Rebuilding the list resets the selection.
    if (selected) select.value = selected;
  };

  private updatePinButton = (): void => {
    const button = this.pinBtn;
    if (!button) return;

    const code = this.languageSelect?.value ?? "";
    const pinned = this.pinnedLanguages.includes(code);
    const name = findLanguage(code)?.label ?? "this language";

    // Filled when pinned, outlined otherwise.
    button
      .querySelector("polygon")
      ?.setAttribute("fill", pinned ? "currentColor" : "none");
    button.style.color = pinned ? "#ffd54a" : "#fff";
    button.title = pinned
      ? `Unpin ${name}`
      : `Pin ${name} to the top of the list`;
    button.setAttribute("aria-label", button.title);
    button.setAttribute("aria-pressed", String(pinned));
  };

  private showFallbackToggle = (): void => {
    if (!this.toggleHost) return;

    this.toggleHost.style.opacity = "1";
  };

  private hideFallbackToggle = (): void => {
    if (!this.toggleHost) return;

    this.toggleHost.style.opacity = "0";
  };

  private startFallbackAutoHide = (video: HTMLVideoElement): void => {
    const bump = () => {
      this.showFallbackToggle();

      if (this.fallbackHideTimer) {
        window.clearTimeout(this.fallbackHideTimer);
      }

      this.fallbackHideTimer = window.setTimeout(() => {
        if (!video.paused) {
          this.hideFallbackToggle();
        }
      }, FALLBACK_HIDE_MS);
    };

    const show = () => this.showFallbackToggle();

    // The player may layer elements over the video, so pointer events are
    // observed on the container.
    const surface = video.parentElement ?? video;

    surface.addEventListener("mousemove", bump, { passive: true });
    surface.addEventListener("touchstart", bump, { passive: true });
    video.addEventListener("play", bump);
    video.addEventListener("pause", show);

    this.removeFallbackListeners = () => {
      surface.removeEventListener("mousemove", bump);
      surface.removeEventListener("touchstart", bump);
      video.removeEventListener("play", bump);
      video.removeEventListener("pause", show);
    };

    // During playback the controls stay hidden until the pointer moves.
    if (video.paused) show();
  };

  private stopFallbackAutoHide = (): void => {
    this.removeFallbackListeners?.();
    this.removeFallbackListeners = null;

    if (this.fallbackHideTimer) {
      window.clearTimeout(this.fallbackHideTimer);
      this.fallbackHideTimer = null;
    }

    if (this.toggleHost) {
      this.toggleHost.style.opacity = "";
      this.toggleHost.style.transition = "";
    }
  };
}
