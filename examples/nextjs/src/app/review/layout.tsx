import Link from "next/link";
import type { ReactNode } from "react";
import { requireReviewer } from "@/lib/session";

/** Three ways to review what users sent. An app needs only one of them. */
export default async function ReviewLayout({ children }: { children: ReactNode }) {
  const { name } = await requireReviewer();
  return (
    <div className="wide">
      <h1>Review reports</h1>
      <p>Signed in as {name}, a reviewer. The same reports, three ways:</p>
      <p className="ways">
        <Link href="/review">1. Ready-made page</Link>
        <Link href="/review/own-page">2. Your own design</Link>
        <Link href="/review/own-store">3. Your own system</Link>
      </p>
      {children}
    </div>
  );
}
