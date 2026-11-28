import { applySubtitleBoxStyles } from "./SubtitleOverlay.styles";

export class SubtitleOverlay {
  private el: HTMLDivElement | null = null;

  mount(root: HTMLElement) {
    if (this.el) this.destroy();

    this.el = document.createElement("div");
    this.el.id = "areena-deepl-subs";
    // Right-to-left languages are laid out from their own characters.
    this.el.dir = "auto";
    applySubtitleBoxStyles(this.el);
    this.el.textContent = "";
    this.el.style.display = "none";
    root.appendChild(this.el);
  }

  // Helps the browser pick suitable glyphs, for example for Japanese.
  setLanguage(lang: string) {
    if (this.el) this.el.lang = lang;
  }

  show(text: string) {
    if (!this.el) return;
    const clean = text.trim();
    if (!clean) return this.hide();
    this.el.textContent = clean;
    this.el.style.display = "block";
  }

  hide() {
    if (!this.el) return;
    this.el.textContent = "";
    this.el.style.display = "none";
  }

  destroy() {
    this.el?.remove();
    this.el = null;
  }
}
