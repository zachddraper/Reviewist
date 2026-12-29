import { revalidatePath } from "next/cache";
import { readReport } from "reviewist/feedback/server";
import { store } from "@/lib/reports";
import { requireReviewer } from "@/lib/session";

/** The app's own code changes its own store; the user sees Fixed under My reports. */
async function markFixed(data: FormData) {
  "use server";
  await requireReviewer();
  await store.setStatus(String(data.get("id")), "Closed");
  revalidatePath("/review/own-store");
}

/**
 * Way 3: the reports read straight from where the app keeps them, with none of Reviewist's pages
 * or calls. The same goes for a database tool the team already uses, or GitHub issues.
 */
export default async function OwnStorePage() {
  await requireReviewer();
  const reports = (await store.list({})).map(readReport);
  if (!reports.length) return <p>No reports yet. Send one with the Report button.</p>;
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr><th>User</th><th>Report</th><th>Page</th><th>Status</th><th /></tr>
        </thead>
        <tbody>
          {reports.map((r) => (
            <tr key={r.id}>
              <td>{r.user.name ?? r.user.id}</td>
              <td>{r.text}</td>
              <td>{r.page}</td>
              <td>{r.status}</td>
              <td>
                {r.status !== "Closed" && (
                  <form action={markFixed}>
                    <input type="hidden" name="id" value={r.id} />
                    <button type="submit">Mark fixed</button>
                  </form>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
