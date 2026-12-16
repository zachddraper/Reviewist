"use client";
import type { ReactNode } from "react";
import { FeedbackProvider } from "reviewist/feedback/react";

/** The Report button and My reports, from Reviewist's feedback template. */
export function Feedback({ children }: { children: ReactNode }) {
  return (
    <FeedbackProvider endpoint="/api/feedback" side="left" appVersion="0.0.0">
      {children}
    </FeedbackProvider>
  );
}
