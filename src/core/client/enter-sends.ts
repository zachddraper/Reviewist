/**
 * Browser only: Enter sends in Reviewist's reply boxes and Shift+Enter is a new line (the owner,
 * 2026-12-16). Ctrl or Cmd+Enter sends too. While an input method is still composing a word
 * (Japanese, Chinese, Korean and others), Enter picks the word and never sends. On phones the
 * keyboard's return key is labelled Send and sends.
 */

/** The parts of a key press this looks at, so React's events and tests can pass it too. */
export interface EnterPress {
  key: string;
  shiftKey: boolean;
  isComposing?: boolean;
  keyCode?: number;
}

/** Whether this key press sends the reply rather than adding a new line. */
export function sendsOnEnter(e: EnterPress): boolean {
  // Safari ends composition before keydown but still reports keyCode 229 for that Enter.
  return e.key === "Enter" && !e.shiftKey && !e.isComposing && e.keyCode !== 229;
}

/** Makes Enter in `text` call `send`; the phone keyboard's return key says Send. */
export function enterSends(text: HTMLTextAreaElement, send: () => void): void {
  text.enterKeyHint = "send";
  text.addEventListener("keydown", (e) => {
    if (!sendsOnEnter(e)) return;
    e.preventDefault();
    send();
  });
}

/** The hint shown under a reply box on screens with a keyboard. */
export const enterHint = "Enter sends · Shift+Enter new line";
