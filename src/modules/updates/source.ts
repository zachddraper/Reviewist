/**
 * Where Reviewist's releases come from: its GitHub repository (decision 0013). Each release
 * carries the built package, `reviewist-<version>.tgz`, which `npm install --global` installs.
 */
export const repository = "zachddraper/Reviewist";

/** GitHub's list of releases. `REVIEWIST_RELEASES_URL` points somewhere else, for tests. */
export function releasesUrl(): string {
  return process.env.REVIEWIST_RELEASES_URL || `https://api.github.com/repos/${repository}/releases?per_page=20`;
}

/** GitHub's issue search. `REVIEWIST_ISSUES_SEARCH_URL` points somewhere else, for tests. */
export function issueSearchUrl(query: string): string {
  const base = process.env.REVIEWIST_ISSUES_SEARCH_URL || "https://api.github.com/search/issues";
  return `${base}?q=${encodeURIComponent(query)}&per_page=5`;
}

/** The package file a release carries. */
export const packageName = (version: string) => `reviewist-${version}.tgz`;

/** Where a release's package is, by its version. */
export const packageUrl = (version: string) => `https://github.com/${repository}/releases/download/v${version}/${packageName(version)}`;

export const newIssuePage = `https://github.com/${repository}/issues/new`;
