"use client";

import { useState } from "react";

/** Breaks while rendering in the browser, with no error boundary to catch it. */
export default function CrashPage() {
  const [broken, setBroken] = useState(false);
  if (broken) throw new Error("Example page crash");
  return (
    <button type="button" data-testid="crash" onClick={() => setBroken(true)}>
      Break this page
    </button>
  );
}
