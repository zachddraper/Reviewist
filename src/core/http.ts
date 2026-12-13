/** Small helpers for Reviewist's own HTTP routes: JSON in and out, with size limits. */
import type http from "node:http";

/** An answer with a status and a message the person can read. */
export class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

/** Reads a JSON body of at most `limit` bytes. Throws HttpError when it isn't one. */
export function readJson(req: http.IncomingMessage, limit = 256 * 1024): Promise<unknown> {
  if (!/^application\/json\b/i.test(req.headers["content-type"] ?? "")) return Promise.reject(new HttpError(415, "Send JSON."));
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > limit) {
        req.destroy();
        reject(new HttpError(413, "That's too large."));
      } else chunks.push(c);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new HttpError(400, "That isn't valid JSON."));
      }
    });
    req.on("error", reject);
  });
}
