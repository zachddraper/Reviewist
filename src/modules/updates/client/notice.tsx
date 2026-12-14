/**
 * The update notice at the top of the full inbox (decision 0013): a newer release with what
 * changed, Update and Skip; then "Updating", and how it went. Release notes are shown as plain
 * text, never as markup.
 */
import { useEffect, useState } from "react";
import type { UpdateState } from "../types.ts";

export type UpdateActions = {
  state(): Promise<UpdateState>;
  install(version: string): Promise<UpdateState>;
  skip(version: string): Promise<UpdateState>;
  dismiss(): Promise<UpdateState>;
};

/** Reloads the page once Reviewist runs the version it updated to, so the page is new too. */
const reloadFor = (s: UpdateState) => s.result?.ok && s.result.version === s.current && sessionStorage.getItem("reviewist.updatedTo") !== s.current;

export function UpdateNotice({ actions }: { actions: UpdateActions }) {
  const [state, setState] = useState<UpdateState | undefined>();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const installing = state?.installing === true || busy;

  useEffect(() => {
    let live = true;
    const look = () =>
      actions.state().then(
        (s) => {
          if (!live) return;
          setState(s);
          setBusy(false);
          if (reloadFor(s)) {
            sessionStorage.setItem("reviewist.updatedTo", s.current);
            location.reload();
          }
        },
        // While Reviewist restarts into the new version, it doesn't answer for a moment.
        () => undefined,
      );
    void look();
    const timer = setInterval(() => document.visibilityState === "visible" && void look(), installing ? 1500 : 30_000);
    return () => void ((live = false), clearInterval(timer));
  }, [actions, installing]);

  const run = (f: () => Promise<UpdateState>) => {
    setError("");
    f().then(setState, (e: Error) => (setError(e.message), setBusy(false)));
  };

  if (!state) return null;
  const offer = state.available;
  const result = state.result;

  if (installing && offer) {
    return (
      <div className="update" role="status">
        <span className="dot info" />
        <span>
          Updating to <strong>{offer.version}</strong>. Reviewist restarts by itself when it's done; your apps keep running.
        </span>
      </div>
    );
  }
  if (result && (!result.ok || !offer)) {
    return (
      <div className={result.ok ? "update" : "update warn"} role="status">
        <span className={result.ok ? "dot ok" : "dot warn"} />
        <span>{result.text}</span>
        <button type="button" className="plain close" aria-label="Close" onClick={() => run(actions.dismiss)}>
          ×
        </button>
      </div>
    );
  }
  if (!offer) return null;
  return (
    <div className="update">
      <div className="update-row">
        <span className="dot info" />
        <span>
          Reviewist <strong>{offer.version}</strong> is out. You have {state.current}.
        </span>
        <button type="button" className="plain" aria-expanded={open} onClick={() => setOpen(!open)}>
          What changed {open ? "▴" : "▾"}
        </button>
        <span className="spacer" />
        <button type="button" onClick={() => run(() => actions.skip(offer.version))}>
          Skip
        </button>
        <button type="button" className="primary" onClick={() => (setBusy(true), run(() => actions.install(offer.version)))}>
          Update
        </button>
      </div>
      {open && (
        <div className="update-notes">
          <pre>{offer.notes.trim() || "This release has no notes."}</pre>
          {offer.page && (
            <a href={offer.page} target="_blank" rel="noreferrer noopener">
              See it on GitHub
            </a>
          )}
        </div>
      )}
      {error && <div className="error">{error}</div>}
    </div>
  );
}
