/**
 * The github-issues module in the full inbox page (step 6): the note's issue button and the
 * editable preview. Nothing posts until Create issue is pressed; without GitHub's
 * command-line tool, the filled-in GitHub page opens instead and the person creates it there.
 */
import { useEffect, useState } from "react";
import type { IssuePreview } from "../types.ts";

export type { IssuePreview } from "../types.ts";

export type IssueActions = {
  preview(note: string): Promise<IssuePreview>;
  create(note: string, title: string, body: string): Promise<{ url?: string; open?: string }>;
  /** The note's screenshot, for Copy screenshot. */
  screenshot(note: string): string;
};

/** "Create GitHub issue", or "View issue #12" once the note has one. */
export function IssueButton(props: { issue?: string; disabled?: boolean; onCreate(): void }) {
  if (props.issue) {
    const n = /\/issues\/(\d+)$/.exec(props.issue)?.[1];
    return (
      <a className="button" href={props.issue} target="_blank" rel="noreferrer">
        View issue{n ? ` #${n}` : ""} ↗
      </a>
    );
  }
  return (
    <button type="button" disabled={props.disabled} onClick={props.onCreate}>
      Create GitHub issue
    </button>
  );
}

/** Copies a JPEG to the clipboard as a PNG, which is what browsers can put there. */
async function copyImage(url: string): Promise<void> {
  const blob = await (await fetch(url, { headers: { "x-reviewist": "1" } })).blob();
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0);
  const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("The screenshot couldn't be copied."))), "image/png"));
  await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
}

export function IssueDialog(props: { note: string; actions: IssueActions; onDone(url?: string): void; onClose(): void }) {
  const [preview, setPreview] = useState<IssuePreview | undefined>();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let live = true;
    props.actions.preview(props.note).then(
      (p) => live && (setPreview(p), setTitle(p.title), setBody(p.body)),
      (e: Error) => live && setError(e.message),
    );
    return () => void (live = false);
  }, [props.note, props.actions]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && props.onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [props]);

  const ready = preview?.gh === "ready";
  async function create() {
    setBusy(true);
    setError("");
    try {
      const r = await props.actions.create(props.note, title, body);
      if (r.open) window.open(r.open, "_blank", "noopener");
      props.onDone(r.url);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    setError("");
    try {
      await copyImage(props.actions.screenshot(props.note));
      setCopied(true);
    } catch (e) {
      setError(`The screenshot couldn't be copied: ${(e as Error).message}`);
    }
  }

  const repoHint = !preview
    ? "Looking at the project's git remote…"
    : preview.problem
      ? preview.problem
      : ready
        ? "From the project's git remote. Posted with the GitHub command-line tool on this PC."
        : preview.gh === "signed-out"
          ? "GitHub's command-line tool isn't signed in on this PC (gh auth login), so the filled-in GitHub page opens instead. Press Create there."
          : "GitHub's command-line tool isn't set up on this PC, so the filled-in GitHub page opens instead. Press Create there.";

  return (
    <div className="backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="dialog wide" role="dialog" aria-modal="true" aria-label={`Create GitHub issue for ${props.note}`}>
        <div className="detail-head">
          <strong>Create GitHub issue for {props.note}</strong>
          <button type="button" className="icon" aria-label="Close" onClick={props.onClose}>
            ×
          </button>
        </div>
        <form
          className="dialog-body"
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <div className="field">
            <span>Repository</span>
            <input value={preview?.repo ?? ""} readOnly aria-label="Repository" className="readonly" />
            <small className={preview?.problem ? "bad" : "muted"}>{repoHint}</small>
          </div>
          <label className="field">
            <span>Title</span>
            <input value={title} maxLength={256} onChange={(e) => setTitle(e.target.value)} disabled={!preview} />
          </label>
          <label className="field">
            <span>Body</span>
            <textarea className="mono issue-body" value={body} onChange={(e) => setBody(e.target.value)} disabled={!preview} />
            <small className="muted">
              The marked HTML is left out, because it can hold private data.
              {preview?.screenshot ? " The issue names screenshot.jpg: press Copy screenshot, then paste it into the issue." : ""}
            </small>
          </label>
          {error && <div className="error">{error}</div>}
          <div className="actions">
            <button type="submit" className="primary" disabled={busy || !preview || !!preview.problem || !title.trim() || !body.trim()}>
              {busy ? "Creating…" : ready || !preview ? "Create issue" : "Open on GitHub"}
            </button>
            {preview?.screenshot && (
              <button type="button" onClick={() => void copy()}>
                {copied ? "Copied ✓" : "Copy screenshot"}
              </button>
            )}
            <button type="button" onClick={props.onClose}>
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
