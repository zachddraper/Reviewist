/**
 * The connector's own public address, which its sign-in details and passes are tied to. Behind a
 * proxy, and in Next.js, `request.url` holds the server's own address instead of the one Claude
 * asked for, so the forwarded headers and `Host` come first, and the developer's setting wins.
 */

/** The sign-in's own paths, under the connector's route. */
const parts = ["/.well-known/oauth-protected-resource", "/.well-known/oauth-authorization-server", "/.well-known/openid-configuration", "/authorize", "/token", "/register", "/keys", "/connection"] as const;
export type Part = "" | (typeof parts)[number];

/** An address as it's compared: no trailing slash, query or fragment, and a lowercase host. */
export function plainAddress(address: string): string | undefined {
  try {
    const u = new URL(address);
    if (u.protocol !== "https:" && u.protocol !== "http:") return undefined;
    return u.origin + u.pathname.replace(/\/+$/, "");
  } catch {
    return undefined;
  }
}

/** Which part of the connector a path asks for, and the path of the connector's route itself. */
export function partOf(pathname: string): { route: string; part: Part } {
  const path = pathname.replace(/\/+$/, "");
  for (const part of parts) {
    if (path.endsWith(part)) return { route: path.slice(0, -part.length), part };
    // The same details can be served from the top of the site: /.well-known/<name>/<route>.
    if (part.startsWith("/.well-known/") && path.startsWith(`${part}/`)) return { route: path.slice(part.length), part };
  }
  return { route: path, part: "" };
}

const first = (v: string | null) => v?.split(",")[0]?.trim() || undefined;

/** The address the request was sent to, as well as it can be told from the request alone. */
export function addressFrom(request: Request, route: string): string {
  const url = new URL(request.url);
  const host = first(request.headers.get("x-forwarded-host")) ?? first(request.headers.get("host")) ?? url.host;
  const proto = first(request.headers.get("x-forwarded-proto")) ?? url.protocol.replace(":", "");
  return plainAddress(`${proto === "https" ? "https" : "http"}://${host}${route}`) ?? url.origin + route;
}

/** On this computer, where plain http is fine. */
export const isLocal = (hostname: string) => hostname === "localhost" || hostname === "127.0.0.1";
