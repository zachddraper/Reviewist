import { connection } from "next/server";

/** Breaks on the server on every request. */
export default async function ServerCrashPage() {
  await connection();
  throw new Error("Example server crash");
}
