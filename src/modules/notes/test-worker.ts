// Saves notes from a separate process, for the concurrency test in notes.test.ts.
import { createNote } from "./index.ts";

const [dir, count] = process.argv.slice(2);
for (let i = 0; i < Number(count); i++) createNote(dir as string, "FB", { title: `From ${process.pid}`, tags: [], text: "x" });
