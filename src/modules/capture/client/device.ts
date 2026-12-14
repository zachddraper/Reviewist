/** A short description of the device and browser. Kept free of the DOM so it can be tested. */

export function describeDevice(ua: string, width: number, height: number, pixelRatio: number, touchPoints = 0): string {
  const platform = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Windows/.test(ua)
          ? "Windows"
          : /CrOS/.test(ua)
            ? "ChromeOS"
            : /Mac OS X|Macintosh/.test(ua)
              ? "Mac"
              : /Linux/.test(ua)
                ? "Linux"
                : "Unknown device";
  const browsers: [RegExp, string][] = [
    [/EdgiOS\/(\d+(?:\.\d+)?)/, "Edge"],
    [/EdgA\/(\d+(?:\.\d+)?)/, "Edge"],
    [/Edg\/(\d+(?:\.\d+)?)/, "Edge"],
    [/CriOS\/(\d+(?:\.\d+)?)/, "Chrome"],
    [/FxiOS\/(\d+(?:\.\d+)?)/, "Firefox"],
    [/OPR\/(\d+(?:\.\d+)?)/, "Opera"],
    [/SamsungBrowser\/(\d+(?:\.\d+)?)/, "Samsung Internet"],
    [/Firefox\/(\d+(?:\.\d+)?)/, "Firefox"],
    [/Chrome\/(\d+(?:\.\d+)?)/, "Chrome"],
    [/Version\/(\d+(?:\.\d+)?).*Safari/, "Safari"],
  ];
  let browser = "unknown browser";
  for (const [pattern, name] of browsers) {
    const m = pattern.exec(ua);
    if (m) {
      browser = `${name} ${m[1]}`;
      break;
    }
  }
  const ratio = Math.round(pixelRatio * 100) / 100;
  return `${platform}, ${browser}, ${Math.round(width)}x${Math.round(height)}${ratio > 1 ? ` at ${ratio}x` : ""}`;
}
