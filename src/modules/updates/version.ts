/** Release versions: major.minor.patch, as in v1.0.0. */
export type Version = [number, number, number];

export function parseVersion(text: string | undefined): Version | undefined {
  const m = /^v?(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/.exec((text ?? "").trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : undefined;
}

/** Below 0 when a is older than b, 0 when the same, above 0 when newer. */
export function compareVersions(a: Version, b: Version): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

export const isNewer = (a: string, b: string): boolean => {
  const [x, y] = [parseVersion(a), parseVersion(b)];
  return x !== undefined && y !== undefined && compareVersions(x, y) > 0;
};
