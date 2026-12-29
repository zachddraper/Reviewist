/**
 * The template draws inside shadow roots of its own, so the app's CSS can't change it and its
 * CSS can't leak into the app. Each host carries `data-reviewist-feedback`, which the feedback
 * package looks through when the user points and leaves out of screenshots.
 */
import { useEffect, useState } from "react";
import { themeCss, type Theme } from "../theme.ts";
import { templateStyles } from "./styles.ts";

export const hostAttribute = "data-reviewist-feedback";

/** The template's own parts, never pointed at or captured. */
export const isTemplateNode = (n: Node) => {
  const e = n instanceof Element ? n : n.parentElement;
  return !!e?.closest(`[${hostAttribute}]`) || (n.getRootNode() instanceof ShadowRoot && (n.getRootNode() as ShadowRoot).host.hasAttribute(hostAttribute));
};

/** Gives `host` a shadow root with the template's styles and theme, and returns the element to draw in. */
export function useShadowRoot(host: HTMLElement | null, theme: Theme | undefined): HTMLElement | null {
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const [style, setStyle] = useState<HTMLStyleElement | null>(null);
  useEffect(() => {
    if (!host) return;
    const shadow = host.shadowRoot ?? host.attachShadow({ mode: "open" });
    const s = document.createElement("style");
    const div = document.createElement("div");
    div.className = "root";
    shadow.append(s, div);
    setStyle(s);
    setRoot(div);
    return () => {
      s.remove();
      div.remove();
      setRoot(null);
      setStyle(null);
    };
  }, [host]);
  const css = themeCss(theme) + templateStyles;
  useEffect(() => {
    if (style) style.textContent = css;
  }, [style, css]);
  return root;
}

/**
 * Puts the host in the browser's top layer while `up`, so an open sheet or popover is above
 * everything on the page, whatever z-index or order other floating things (such as a dev tool's
 * badge) use. A manual popover changes only the stacking: no light dismiss, no backdrop, and the
 * host's own inline style keeps its size and place. Browsers without popovers keep the z-index.
 */
export function raise(host: HTMLElement, up: boolean): void {
  if (typeof host.showPopover !== "function") return;
  if (up) {
    if (!host.hasAttribute("popover")) host.setAttribute("popover", "manual");
    if (!host.matches(":popover-open")) host.showPopover();
  } else if (host.hasAttribute("popover")) {
    if (host.matches(":popover-open")) host.hidePopover();
    host.removeAttribute("popover");
  }
}

/** A host that floats over the page, added to the body while the template is on; raised to the top while `raised`. */
export function useFloatingHost(on: boolean, raised = false): HTMLElement | null {
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!on) return;
    const div = document.createElement("div");
    div.setAttribute(hostAttribute, "");
    div.setAttribute("style", "all: initial; position: fixed; top: 0; left: 0; width: 0; height: 0; z-index: 2147483647;");
    document.body.append(div);
    setHost(div);
    return () => {
      div.remove();
      setHost(null);
    };
  }, [on]);
  useEffect(() => {
    if (host?.isConnected) raise(host, raised);
  }, [host, raised]);
  return host;
}
