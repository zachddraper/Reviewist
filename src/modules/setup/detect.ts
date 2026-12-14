import fs from "node:fs";
import path from "node:path";
import type { ProfileId } from "./profiles.ts";

export type PackageJson = {
  name?: string;
  version?: string;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

export type Detected = {
  profile: ProfileId;
  /** The framework's own name, such as "Next.js" or "Vue". */
  framework: string;
  version?: string;
  /** Reviewist has a profile made for it. */
  supported: boolean;
};

/** Frameworks recognized by name, which use the "Anything else" profile for now. */
const others: [string, string][] = [
  ["nuxt", "Nuxt"],
  ["@sveltejs/kit", "SvelteKit"],
  ["svelte", "Svelte"],
  ["vue", "Vue"],
  ["@angular/core", "Angular"],
  ["astro", "Astro"],
  ["solid-js", "Solid"],
  ["@remix-run/react", "Remix"],
  ["vite", "Vite"],
];

export function readPackageJson(dir: string): PackageJson {
  const file = path.join(dir, "package.json");
  if (!fs.existsSync(file)) throw new Error(`There's no package.json in ${dir}.`);
  return JSON.parse(fs.readFileSync(file, "utf8")) as PackageJson;
}

/** The version actually installed, else the range in package.json. */
function versionOf(dir: string, pkg: PackageJson, name: string): string | undefined {
  try {
    const installed = JSON.parse(fs.readFileSync(path.join(dir, "node_modules", name, "package.json"), "utf8")) as { version?: string };
    if (installed.version) return installed.version;
  } catch {
    // Not installed yet.
  }
  return pkg.dependencies?.[name] ?? pkg.devDependencies?.[name];
}

export function detectFramework(dir: string, pkg: PackageJson = readPackageJson(dir)): Detected {
  const has = (name: string) => Boolean(pkg.dependencies?.[name] ?? pkg.devDependencies?.[name]);
  if (has("next")) return { profile: "nextjs", framework: "Next.js", version: versionOf(dir, pkg, "next"), supported: true };
  // Frameworks that render with something other than React come before React itself.
  for (const [dep, framework] of others.filter(([d]) => d !== "vite")) {
    if (has(dep)) return { profile: "other", framework, version: versionOf(dir, pkg, dep), supported: false };
  }
  if (has("react")) return { profile: "react", framework: "React", version: versionOf(dir, pkg, "react"), supported: true };
  if (has("vite")) return { profile: "other", framework: "Vite", version: versionOf(dir, pkg, "vite"), supported: false };
  return { profile: "other", framework: "an unknown framework", supported: false };
}
