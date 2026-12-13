import { Transform, type TransformCallback } from "node:stream";

/** How far into a page to look for `<head>` before giving up and adding the tag first. */
const lookahead = 64 * 1024;

/** Where the tag goes: right after `<head>`, else after `<html>`, else after the doctype. */
export function insertionPoint(html: string, complete: boolean): number | undefined {
  const head = /<head(\s[^>]*)?>/i.exec(html);
  if (head) return head.index + head[0].length;
  if (!complete && html.length < lookahead && !/<(body|script|link|style|meta)[\s>]/i.test(html)) return undefined;
  const root = /<html(\s[^>]*)?>/i.exec(html);
  if (root) return root.index + root[0].length;
  const doctype = /^\s*<!doctype[^>]*>/i.exec(html);
  return doctype ? doctype[0].length : 0;
}

/**
 * Adds `tag` to a streamed HTML page before any of the page's own scripts, without
 * waiting for the whole page: streamed pages keep streaming.
 */
export class InjectTag extends Transform {
  private pending = "";
  private done = false;
  private readonly tag: string;

  constructor(tag: string) {
    super();
    this.tag = tag;
  }

  override _transform(chunk: Buffer, _enc: BufferEncoding, cb: TransformCallback): void {
    if (this.done) return cb(null, chunk);
    this.pending += chunk.toString("utf8");
    this.tryInsert(false);
    cb();
  }

  override _flush(cb: TransformCallback): void {
    if (!this.done) this.tryInsert(true);
    cb();
  }

  private tryInsert(complete: boolean): void {
    const at = insertionPoint(this.pending, complete);
    if (at === undefined) return;
    this.push(this.pending.slice(0, at) + this.tag + this.pending.slice(at));
    this.pending = "";
    this.done = true;
  }
}
