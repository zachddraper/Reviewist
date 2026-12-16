"use client";
import type { ReactNode } from "react";
import { FeedbackProvider } from "reviewist/feedback/react";

/** The Report button and My reports, from Reviewist's feedback template. It keeps its default corner (bottom right), away from the dev badges at the bottom left. */
export function Feedback({ children }: { children: ReactNode }) {
  return (
    <FeedbackProvider endpoint="/api/feedback" appVersion="0.0.0">
      {children}
    </FeedbackProvider>
  );
}
