/**
 * The gateway sits in front of the app's dev server on the address the app already uses.
 * It passes traffic through, adds the overlay to every page before the app's own code
 * runs, and shows its own page when the dev server can't answer.
 */
import http from "node:http";
import net from "node:net";
import type { Duplex, Readable } from "node:stream";
import zlib from "node:zlib";
import { InjectTag } from "./inject.ts";
import { ownPage } from "./own-page.ts";

export { insertionPoint } from "./inject.ts";

/** Paths under this prefix belong to Reviewist and never reach the app. */
export const reservedPrefix = "/__reviewist/";
export const overlayPath = `${reservedPrefix}overlay.js`;
export const overlayTag = `<script src="${overlayPath}"></script>`;

export type GatewayOptions = {
  /** Where the gateway listens: the app's own port. No host means every interface, like most dev servers. */
  listen: { port: number; host?: string };
  /** The dev server, moved to another port on this PC. */
  target: { port: number; host?: string };
  /**
   * The framework's own dev requests. Their Origin header is replaced with the dev server's
   * address, which some dev servers require before they answer live-reload requests.
   */
  devRequestPaths?: readonly string[];
  /** The overlay's script. */
  overlayScript: () => string;
};

export type Gateway = {
  port: number;
  close(): Promise<void>;
  /** Whether the dev server accepts connections right now. */
  devServerUp(): Promise<boolean>;
};

const hopByHop = new Set([
  "connection",
  "keep-alive",
  "proxy-connection",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

function forwardHeaders(raw: string[], replaceOrigin: string | undefined): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (let i = 0; i < raw.length; i += 2) {
    const name = (raw[i] as string).toLowerCase();
    const value = raw[i + 1] as string;
    if (hopByHop.has(name)) continue;
    const prev = out[name];
    out[name] = prev === undefined ? value : Array.isArray(prev) ? [...prev, value] : [prev, value];
  }
  if (replaceOrigin && out.origin !== undefined) out.origin = replaceOrigin;
  return out;
}

function responseHeaders(raw: string[], drop: Set<string>): string[] {
  const out: string[] = [];
  for (let i = 0; i < raw.length; i += 2) {
    const name = (raw[i] as string).toLowerCase();
    if (hopByHop.has(name) || drop.has(name)) continue;
    out.push(raw[i] as string, raw[i + 1] as string);
  }
  return out;
}

const wantsHtml = (req: http.IncomingMessage) =>
  (req.method === "GET" || req.method === "HEAD") && /text\/html/i.test(req.headers.accept ?? "");

function decoder(encoding: string | undefined) {
  switch ((encoding ?? "").toLowerCase()) {
    case "gzip":
    case "x-gzip":
      return zlib.createGunzip();
    case "deflate":
      return zlib.createInflate();
    case "br":
      return zlib.createBrotliDecompress();
    case "zstd":
      return zlib.createZstdDecompress();
    case "":
    case "identity":
      return null;
    default:
      return undefined;
  }
}

export function startGateway(options: GatewayOptions): Promise<Gateway> {
  const targetHost = options.target.host ?? "127.0.0.1";
  const targetPort = options.target.port;
  const devOrigin = `http://localhost:${targetPort}`;
  const devPaths = options.devRequestPaths ?? [];
  const isDevRequest = (url: string) => devPaths.some((p) => url === p || url.startsWith(`${p}/`) || url.startsWith(`${p}?`));

  const devServerUp = () =>
    new Promise<boolean>((resolve) => {
      const s = net.connect({ host: targetHost, port: targetPort });
      s.setTimeout(1000);
      s.once("connect", () => (s.destroy(), resolve(true)));
      s.once("timeout", () => (s.destroy(), resolve(false)));
      s.once("error", () => resolve(false));
    });

  async function ownRoute(req: http.IncomingMessage, res: http.ServerResponse, path: string): Promise<void> {
    if (path === overlayPath) {
      res.writeHead(200, { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store" });
      res.end(options.overlayScript());
      return;
    }
    if (path === `${reservedPrefix}status` && req.method === "GET") {
      res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify({ devServer: (await devServerUp()) ? "up" : "down" }));
      return;
    }
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not found");
  }

  function unreachable(req: http.IncomingMessage, res: http.ServerResponse, err: Error): void {
    if (res.headersSent) {
      res.destroy(err);
      return;
    }
    const reason = (err as NodeJS.ErrnoException).code ?? err.message;
    if (wantsHtml(req)) {
      res.writeHead(502, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(req.method === "HEAD" ? undefined : ownPage(reason, overlayTag));
    } else {
      res.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
      res.end(`Reviewist couldn't reach the dev server: ${reason}`);
    }
  }

  const server = http.createServer((req, res) => {
    const url = req.url ?? "/";
    const path = url.split("?")[0] as string;
    if (path.startsWith(reservedPrefix)) {
      ownRoute(req, res, path).catch((err: Error) => unreachable(req, res, err));
      return;
    }
    const html = wantsHtml(req);
    const headers = forwardHeaders(req.rawHeaders, isDevRequest(url) ? devOrigin : undefined);
    // Pages come back uncompressed so the overlay can be added; other files are untouched.
    if (html) headers["accept-encoding"] = "identity";

    const upstream = http.request({ host: targetHost, port: targetPort, method: req.method, path: url, headers });
    upstream.on("error", (err) => unreachable(req, res, err));
    upstream.on("response", (up) => {
      const type = up.headers["content-type"] ?? "";
      const decode = decoder(up.headers["content-encoding"]);
      const inject = html && /text\/html/i.test(type) && decode !== undefined && req.method !== "HEAD";
      const drop = new Set(inject ? ["content-length", "content-encoding"] : []);
      res.writeHead(up.statusCode ?? 502, up.statusMessage, responseHeaders(up.rawHeaders, drop));
      if (!inject) {
        up.pipe(res);
        return;
      }
      const injector = new InjectTag(overlayTag);
      const source: Readable = decode ? up.pipe(decode) : up;
      source.on("error", (err) => res.destroy(err));
      source.pipe(injector).pipe(res);
    });
    req.pipe(upstream);
    res.on("close", () => {
      if (!res.writableFinished) upstream.destroy();
    });
  });

  const sockets = new Set<Duplex>();
  server.on("connection", (s: net.Socket) => {
    sockets.add(s);
    s.on("close", () => sockets.delete(s));
  });

  // Live reload and other WebSocket connections pass straight through.
  server.on("upgrade", (req: http.IncomingMessage, socket: Duplex, head: Buffer) => {
    const url = req.url ?? "/";
    socket.on("error", () => socket.destroy());
    if (url.startsWith(reservedPrefix)) {
      socket.end("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
      return;
    }
    const replace = isDevRequest(url);
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    const upstream = net.connect({ host: targetHost, port: targetPort }, () => {
      const lines = [`${req.method} ${url} HTTP/${req.httpVersion}`];
      for (let i = 0; i < req.rawHeaders.length; i += 2) {
        const name = req.rawHeaders[i] as string;
        const value = replace && name.toLowerCase() === "origin" ? devOrigin : (req.rawHeaders[i + 1] as string);
        lines.push(`${name}: ${value}`);
      }
      upstream.write(`${lines.join("\r\n")}\r\n\r\n`);
      if (head.length > 0) upstream.write(head);
      upstream.pipe(socket);
      socket.pipe(upstream);
    });
    upstream.on("error", () => {
      if (socket.writable) socket.end("HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n");
      socket.destroy();
    });
    socket.on("close", () => upstream.destroy());
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.listen.port, options.listen.host, () => {
      server.off("error", reject);
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : options.listen.port;
      resolve({
        port,
        devServerUp,
        close: () =>
          new Promise<void>((done) => {
            server.close(() => done());
            server.closeAllConnections();
            for (const s of sockets) s.destroy();
          }),
      });
    });
  });
}
