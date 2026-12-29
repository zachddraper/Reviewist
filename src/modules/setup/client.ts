/**
 * Public API of the setup module in the browser: what the overlay needs from each framework
 * profile. Everything specific to one framework stays here.
 */
export type ClientProfile = {
  /** The framework's own badge, which Reviewist's button sits beside. */
  badge?(): Element | null;
  /** The badge's menu, when it is open. The button moves aside so it doesn't cover it. */
  menu?(): Element | null;
  /**
   * Starts dragging the badge as if this pointer had pressed it at (x, y), and returns a function
   * that moves the press to another point. Letting the real pointer go lets the badge go, and it
   * snaps to a corner as it does when dragged by hand. Undefined when it can't be dragged.
   */
  dragBadge?(x: number, y: number, pointerId: number, pointerType: string): ((x: number, y: number) => void) | undefined;
};

const nextPortal = () => document.querySelector("nextjs-portal")?.shadowRoot;

export const clientProfiles: Record<string, ClientProfile> = {
  nextjs: {
    // Next.js draws its badge inside <nextjs-portal>. These are Next.js internals, so an update
    // can break this; the button then uses its own corner.
    badge() {
      const root = nextPortal();
      return root?.querySelector("[data-next-badge]") ?? root?.querySelector("#devtools-indicator") ?? null;
    },
    menu() {
      return nextPortal()?.querySelector("#nextjs-dev-tools-menu") ?? null;
    },
    // Next.js starts a drag on a press on its badge, then follows pointer moves and the release
    // on the window. The press is sent inside its shadow root only, so the page never sees it.
    dragBadge(x, y, pointerId, pointerType) {
      const badge = clientProfiles.nextjs?.badge?.();
      if (!badge) return undefined;
      const at = (type: string, x: number, y: number) =>
        new PointerEvent(type, { bubbles: true, cancelable: true, composed: false, clientX: x, clientY: y, pointerId, pointerType, isPrimary: true, button: 0, buttons: 1 });
      badge.dispatchEvent(at("pointerdown", x, y));
      return (x, y) => void window.dispatchEvent(at("pointermove", x, y));
    },
  },
};
