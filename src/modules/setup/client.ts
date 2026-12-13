/**
 * Public API of the setup module in the browser: what the overlay needs from each framework
 * profile. Everything specific to one framework stays here.
 */
export type ClientProfile = {
  /** The framework's own badge, which Reviewist's button sits beside. */
  badge?(): Element | null;
  /**
   * The round mark inside the badge. The badge can widen into a pill, such as Next.js's
   * "1 Issue", and the button stays on the mark, not the pill's middle.
   */
  mark?(): Element | null;
  /** The badge's menu, when it is open. The button moves aside so it doesn't cover it. */
  menu?(): Element | null;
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
    mark() {
      return this.badge?.()?.querySelector("[data-next-mark], #next-logo") ?? null;
    },
    menu() {
      return nextPortal()?.querySelector("#nextjs-dev-tools-menu") ?? null;
    },
  },
};
