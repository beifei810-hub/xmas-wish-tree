import { Gunzip } from 'fflate';

export interface Wish {
  to: string;
  message: string;
  from: string;
}

const LIMITS = { to: 24, message: 280, from: 24 };
const URL_BUDGET = 1800;
const RAW_HASH_MAX = 2048;
const OUTPUT_MAX = 8000;

const BIDI = new Set([0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069]);

function graphemeCount(value: string): number {
  const Segmenter = (Intl as unknown as { Segmenter?: new (
    locales?: string,
    options?: { granularity: 'grapheme' },
  ) => { segment: (input: string) => Iterable<{ segment: string }> } }).Segmenter;
  if (!Segmenter) return Array.from(value).length;
  let count = 0;
  for (const _item of new Segmenter(undefined, { granularity: 'grapheme' }).segment(value)) count += 1;
  return count;
}

/** 去掉控制字符、C1 和双向控制符。孤立代理项直接拒绝。 */
export function cleanText(value: string, max: number, allowNewlines: boolean): string | null {
  let out = '';
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= 0xd800 && code <= 0xdfff) return null;
    if ((code >= 0x80 && code <= 0x9f) || BIDI.has(code)) continue;
    if (ch === '\n' && allowNewlines) {
      out += '\n';
      continue;
    }
    if (ch === '\r' || ch === '\t') continue;
    if (code < 32 || code === 127) continue;
    out += ch;
  }
  out = out.replace(/[ \f\v]+/g, ' ');
  if (allowNewlines) out = out.replace(/\n{3,}/g, '\n\n');
  out = out.trim();
  if (graphemeCount(out) > max) return null;
  return out;
}

function shareUrlLength(wish: Wish): number {
  const bytes = new TextEncoder().encode(JSON.stringify({ t: wish.to, m: wish.message, f: wish.from }));
  const prefix = `${location.origin}${location.pathname}${location.search}#w1.`;
  return prefix.length + toB64Url(bytes).length;
}

export function validateWish(input: {
  to: string;
  message: string;
  from: string;
}): { ok: true; wish: Wish } | { ok: false; error: string } {
  const to = cleanText(input.to, LIMITS.to, false);
  const message = cleanText(input.message, LIMITS.message, true);
  const from = cleanText(input.from, LIMITS.from, false);
  if (to === null || message === null || from === null) {
    return { ok: false, error: '文字里有无法识别的字符，或已经超过长度' };
  }
  if (!to) return { ok: false, error: '请填写称呼' };
  if (!message) return { ok: false, error: '请写一句祝福' };
  const wish = { to, message, from };
  if (shareUrlLength(wish) > URL_BUDGET) {
    return { ok: false, error: '这句话太长，链接放不下，请再短一点' };
  }
  return { ok: true, wish };
}

function toB64Url(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromB64Url(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(value) || value.length % 4 === 1) {
    throw new Error('b64');
  }
  const pad = value.length % 4 === 0 ? '' : '='.repeat(4 - (value.length % 4));
  const b64 = value.replace(/-/g, '+').replace(/_/g, '/') + pad;
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

function concat(parts: Uint8Array[], total: number): Uint8Array {
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

async function gunzipCapped(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream !== 'undefined') {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream('gzip'));
    const reader = stream.getReader();
    const parts: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const step = await reader.read();
        if (step.done) break;
        const chunk = step.value;
        total += chunk.length;
        if (total > OUTPUT_MAX) {
          await reader.cancel();
          throw new Error('cap');
        }
        parts.push(chunk);
      }
    } catch (error) {
      try { await reader.cancel(); } catch { /* already closed */ }
      throw error;
    }
    return concat(parts, total);
  }
  return await new Promise((resolve, reject) => {
    const parts: Uint8Array[] = [];
    let total = 0;
    let failed = false;
    const gunzip = new Gunzip((chunk) => {
      if (failed) return;
      total += chunk.length;
      if (total > OUTPUT_MAX) {
        failed = true;
        reject(new Error('cap'));
        return;
      }
      parts.push(chunk);
    });
    try {
      const step = 1024;
      for (let offset = 0; offset < bytes.length; offset += step) {
        if (failed) return;
        const end = Math.min(bytes.length, offset + step);
        gunzip.push(bytes.subarray(offset, end), end === bytes.length);
      }
      if (!failed) resolve(concat(parts, total));
    } catch (error) {
      reject(error);
    }
  });
}

/** 分享链接一律用未压缩的 w1。旧的 w1z 链接仍可打开。 */
export async function encodeWish(wish: Wish): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify({ t: wish.to, m: wish.message, f: wish.from }));
  return `w1.${toB64Url(bytes)}`;
}

function asWish(data: unknown): Wish | null {
  if (!data || typeof data !== 'object') return null;
  const record = data as Record<string, unknown>;
  if (typeof record.t !== 'string' || typeof record.m !== 'string') return null;
  if (record.f !== undefined && typeof record.f !== 'string') return null;
  const from = typeof record.f === 'string' ? record.f : '';
  const checked = validateWish({ to: record.t, message: record.m, from });
  return checked.ok ? checked.wish : null;
}

export async function decodeWish(token: string): Promise<Wish | null> {
  if (!token || token.length > RAW_HASH_MAX) return null;
  try {
    let bytes: Uint8Array;
    if (token.startsWith('w1z.')) bytes = await gunzipCapped(fromB64Url(token.slice(4)));
    else if (token.startsWith('w1.')) bytes = fromB64Url(token.slice(3));
    else return null;
    if (bytes.length > OUTPUT_MAX) return null;
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return asWish(JSON.parse(text));
  } catch {
    return null;
  }
}

/** 先看原始片段长度，超限就不做百分号解码。 */
export function readHash(): string {
  const hash = location.hash;
  if (!hash || hash === '#') return '';
  if (hash.length > RAW_HASH_MAX) return '';
  const raw = hash.charAt(0) === '#' ? hash.slice(1) : hash;
  if (raw.indexOf('%') < 0) return raw;
  try {
    return decodeURIComponent(raw);
  } catch {
    return '';
  }
}
