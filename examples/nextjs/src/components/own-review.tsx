"use client";
import { type FormEvent, useEffect, useState } from "react";
import { createFeedback, type ReviewerReport } from "reviewist/feedback";

// errors: false, as the Report button's provider already keeps the page's errors.
const feedback = createFeedback({ endpoint: "/api/feedback", errors: false });
const statuses = ["New", "In progress", "Ready to check", "Won't do", "Closed"] as const;

/** A review page of the app's own design: all() lists, reply() answers, setStatus() moves it on. */
export function OwnReview() {
  const [reports, setReports] = useState<ReviewerReport[]>();
  const [error, setError] = useState("");
  const show = (work: Promise<ReviewerReport[]>) => work.then((all) => (setReports(all), setError("")), (e: Error) => setError(e.message));
  useEffect(() => void show(feedback.all()), []);

  function answer(e: FormEvent<HTMLFormElement>, id: string) {
    e.preventDefault();
    const form = e.currentTarget;
    const text = String(new FormData(form).get("text") ?? "").trim();
    if (!text) return;
    void show(feedback.reply(id, text, { visibility: "public" }).then(() => (form.reset(), feedback.all())));
  }

  return (
    <>
      {error && <p role="alert">{error}</p>}
      {reports?.length === 0 && <p>No reports yet. Send one with the Report button.</p>}
      {reports?.map((r) => (
        <section key={r.id} className="card" aria-label={`Report ${r.id}`}>
          <div className="row">
            <strong>{r.user.name ?? r.user.id}</strong>
            <select aria-label="Status" value={r.status} onChange={(e) => void show(feedback.setStatus(r.id, e.target.value as ReviewerReport["status"]).then(() => feedback.all()))}>
              {statuses.map((s) => <option key={s}>{s}</option>)}
            </select>
          </div>
          <p>{r.text}</p>
          {r.replies.map((x) => <p key={x.at + x.by}><strong>{x.by}{x.visibility === "internal" && " (internal)"}:</strong> {x.text}</p>)}
          <form className="row" onSubmit={(e) => answer(e, r.id)}>
            <input name="text" aria-label="Reply" placeholder="Reply to the user" />
            <button type="submit">Reply</button>
          </form>
        </section>
      ))}
    </>
  );
}
