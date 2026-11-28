// Players hide their controls when the pointer stops moving, and movement inside
// an open dropdown list does not reach the page. While the controls are in use,
// pointer movement is therefore simulated.
const PING_MS = 500;

// Upper limit, because closing a list without choosing raises no event.
const MAX_IDLE_MS = 30_000;

export class ControlsKeepAlive {
  private hoverUntil = 0;
  private browseUntil = 0;
  private timer: number | null = null;
  private target: HTMLElement | null = null;
  private nudge = 0;

  watch = (control: HTMLElement): void => {
    control.addEventListener("pointerenter", () => {
      this.hoverUntil = Date.now() + MAX_IDLE_MS;
      this.start(control);
    });

    control.addEventListener("pointerleave", () => {
      this.hoverUntil = 0;
    });

    if (!(control instanceof HTMLSelectElement)) return;

    const browse = () => {
      this.browseUntil = Date.now() + MAX_IDLE_MS;
      this.start(control);
    };

    const done = () => {
      this.browseUntil = 0;
    };

    control.addEventListener("pointerdown", browse);
    control.addEventListener("keydown", browse);
    control.addEventListener("change", done);
    control.addEventListener("blur", done);
  };

  stop = (): void => {
    if (this.timer !== null) window.clearInterval(this.timer);

    this.timer = null;
    this.target = null;
    this.hoverUntil = 0;
    this.browseUntil = 0;
  };

  private start = (control: HTMLElement): void => {
    this.target = control;

    if (this.timer === null) {
      this.timer = window.setInterval(this.ping, PING_MS);
    }
  };

  private ping = (): void => {
    const control = this.target;
    const inUse = Date.now() < Math.max(this.hoverUntil, this.browseUntil);

    if (!control?.isConnected || !inUse) {
      this.stop();
      return;
    }

    const rect = control.getBoundingClientRect();
    // Some players ignore movement events whose position has not changed.
    this.nudge = 1 - this.nudge;

    const init = {
      bubbles: true,
      clientX: rect.left + rect.width / 2 + this.nudge,
      clientY: rect.top + rect.height / 2,
    };

    // Dispatched on the container so it bubbles through the player.
    const origin = control.parentElement ?? control;
    origin.dispatchEvent(new PointerEvent("pointermove", init));
    origin.dispatchEvent(new MouseEvent("mousemove", init));
  };
}
