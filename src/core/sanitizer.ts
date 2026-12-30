// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;

/**
 * Strips control characters, normalizes whitespace, and enforces a safe maximum length
 * on untrusted strings coming from external dictionary APIs or imported datasets.
 * Note: UI rendering must still always use textContent (never innerHTML).
 */
export function sanitizePlainText(input: unknown, maxLength = 600): string {
  if (typeof input !== 'string') {
    return '';
  }
  const cleaned = input.replace(CONTROL_CHARS_RE, '').replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLength) {
    return cleaned;
  }
  return `${cleaned.slice(0, maxLength - 1).trimEnd()}…`;
}

/**
 * Validates that a URL uses the https: protocol and has a valid hostname.
 * Blocks javascript:, data:, file:, http:, and malformed URLs.
 */
export function sanitizeHttpsUrl(input: unknown): string | undefined {
  if (typeof input !== 'string') {
    return undefined;
  }
  const trimmed = input.trim();
  if (!trimmed) {
    return undefined;
  }
  // Support protocol-relative URLs returned by some Wikimedia/dictionary APIs by upgrading to https
  const candidate = trimmed.startsWith('//') ? `https:${trimmed}` : trimmed;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:') {
      return undefined;
    }
    if (!parsed.hostname) {
      return undefined;
    }
    return parsed.toString();
  } catch {
    return undefined;
  }
}

const ALLOWED_AUDIO_EXTENSIONS = ['.mp3', '.ogg', '.oga', '.wav', '.m4a', '.webm'];

/**
 * Validates an audio URL returned by a dictionary provider.
 * Requires https: and a recognized audio extension or trusted Wikimedia/dictionary audio path.
 */
export function sanitizeAudioUrl(input: unknown): string | undefined {
  const safeUrl = sanitizeHttpsUrl(input);
  if (!safeUrl) {
    return undefined;
  }
  try {
    const parsed = new URL(safeUrl);
    const lowerPath = parsed.pathname.toLowerCase();
    const hasAudioExt = ALLOWED_AUDIO_EXTENSIONS.some((ext) => lowerPath.endsWith(ext));
    if (!hasAudioExt) {
      return undefined;
    }
    return safeUrl;
  } catch {
    return undefined;
  }
}
