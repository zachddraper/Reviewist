import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep `next dev` from writing an AGENTS.md here.
  agentRules: false,
  // This example has its own lockfile inside a larger repo, and uses Reviewist's own build
  // from the repo root (`reviewist: file:../..`), so Turbopack's root is the repo.
  turbopack: { root: path.resolve(import.meta.dirname, "../..") },
};

export default nextConfig;
