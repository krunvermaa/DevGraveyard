/**
 * Security helpers for input sanitization, safe URL validation,
 * and lightweight client-side sliding-window rate limiting.
 */

const CONTROL_CHARS_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const SCRIPT_BLOCK_REGEX = /<script\b[^>]*>[\s\S]*?<\/script>/gi;
const HTML_TAG_REGEX = /<\/?[a-z][^>]*>/gi;
const DANGEROUS_URI_SCHEME_REGEX = /\b(?:javascript|vbscript)\s*:|\bdata\s*:\s*(?:text\/html|image\/svg\+xml|application\/xhtml\+xml)\s*[,;:]/gi;
const INLINE_EVENT_HANDLER_REGEX = /\bon[a-z]+\s*=/gi;

/**
 * Sanitize plain-text user input by removing control characters,
 * stripping dangerous HTML/script patterns, trimming whitespace,
 * and optionally enforcing a maximum character length.
 */
export function sanitizeText(input: string, maxLength?: number): string {
  if (typeof input !== 'string') {
    return '';
  }

  let cleaned = input
    .replace(/\r\n?/g, '\n')
    .replace(CONTROL_CHARS_REGEX, '')
    .replace(SCRIPT_BLOCK_REGEX, '')
    .replace(HTML_TAG_REGEX, '')
    .replace(DANGEROUS_URI_SCHEME_REGEX, '')
    .replace(INLINE_EVENT_HANDLER_REGEX, '')
    .trim();

  if (typeof maxLength === 'number' && maxLength >= 0 && cleaned.length > maxLength) {
    cleaned = cleaned.slice(0, maxLength).trimEnd();
  }

  return cleaned;
}

/**
 * Validate and normalize external URLs.
 * Only permits `https://` and `http://` URLs; blocks `javascript:`, `data:`, `vbscript:`, etc.
 */
export function sanitizeSafeUrl(url: string): string | null {
  if (typeof url !== 'string') {
    return null;
  }

  const trimmed = url.replace(CONTROL_CHARS_REGEX, '').trim();
  if (!trimmed) {
    return null;
  }

  // Explicitly reject dangerous schemes before URL parsing
  const compact = trimmed.replace(/\s+/g, '').toLowerCase();
  if (
    compact.startsWith('javascript:') ||
    compact.startsWith('data:') ||
    compact.startsWith('vbscript:')
  ) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterMs: number;
}

const RATE_LIMIT_STORAGE_PREFIX = 'cemetery_rl:';
const memoryRateLimits = new Map<string, number[]>();

function readRateLimitTimestamps(storageKey: string): number[] {
  const inMemory = memoryRateLimits.get(storageKey);

  if (typeof window === 'undefined' || !window.localStorage) {
    return inMemory ?? [];
  }

  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) {
      return inMemory ?? [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return inMemory ?? [];
    }
    return parsed.filter((item): item is number => typeof item === 'number' && Number.isFinite(item));
  } catch {
    return inMemory ?? [];
  }
}

function writeRateLimitTimestamps(storageKey: string, timestamps: number[]): void {
  memoryRateLimits.set(storageKey, timestamps);

  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }

  try {
    window.localStorage.setItem(storageKey, JSON.stringify(timestamps));
  } catch {
    // Ignore storage quota or private-browsing errors; in-memory map still tracks the window.
  }
}

/**
 * Lightweight sliding-window client rate limiter backed by memory and localStorage.
 * Helps prevent accidental double-submits and spam clicks in the UI.
 */
export function checkClientRateLimit(
  actionKey: string,
  maxAttempts: number,
  windowMs: number
): RateLimitResult {
  if (!actionKey || maxAttempts <= 0 || windowMs <= 0) {
    return { allowed: false, retryAfterMs: Math.max(0, windowMs) };
  }

  const now = Date.now();
  const storageKey = `${RATE_LIMIT_STORAGE_PREFIX}${actionKey}`;
  const recent = readRateLimitTimestamps(storageKey)
    .filter((ts) => now - ts >= 0 && now - ts < windowMs)
    .sort((a, b) => a - b);

  if (recent.length >= maxAttempts) {
    const retryAfterMs = Math.max(0, windowMs - (now - recent[0]));
    writeRateLimitTimestamps(storageKey, recent);
    return { allowed: false, retryAfterMs };
  }

  recent.push(now);
  writeRateLimitTimestamps(storageKey, recent);
  return { allowed: true, retryAfterMs: 0 };
}
