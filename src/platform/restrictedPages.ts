export interface PageRestrictionInfo {
  canInjectContentScript: boolean;
  isPdfDocument: boolean;
  reason?: string;
}

const RESTRICTED_PROTOCOLS = new Set([
  'about:',
  'chrome:',
  'chrome-extension:',
  'moz-extension:',
  'edge:',
  'extension:',
  'view-source:',
  'devtools:',
  'resource:',
  'javascript:',
  'data:',
]);

const RESTRICTED_HOSTNAMES = new Set([
  'addons.mozilla.org',
  'accounts.firefox.com',
  'discovery.addons.mozilla.org',
  'support.mozilla.org',
  'chrome.google.com',
  'chromewebstore.google.com',
  'microsoftedge.microsoft.com',
]);

/**
 * Determines whether a tab URL is a PDF document (heuristic based on URL path/scheme)
 * or a browser-restricted page where content scripts cannot be injected.
 *
 * Note: For Firefox's built-in PDF.js viewer, content scripts are blocked by the browser
 * (Bugzilla #1454760), even when the visible tab URL is https://.../document.pdf or file:///.../document.pdf.
 */
export function classifyTabUrl(url?: string | null): PageRestrictionInfo {
  if (!url) {
    return {
      canInjectContentScript: false,
      isPdfDocument: false,
      reason: 'Active tab URL is unavailable or restricted.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return {
      canInjectContentScript: false,
      isPdfDocument: false,
      reason: 'Tab URL cannot be parsed.',
    };
  }

  const lowerPath = parsed.pathname.toLowerCase();
  const isPdfPath =
    lowerPath.endsWith('.pdf') || parsed.href.toLowerCase().startsWith('resource://pdf.js/');

  if (parsed.protocol === 'file:') {
    return {
      canInjectContentScript: false,
      isPdfDocument: isPdfPath,
      reason: isPdfPath
        ? 'Local PDF files run in the built-in PDF viewer where content scripts are restricted.'
        : 'Local file:// URLs do not receive content scripts by default.',
    };
  }

  if (RESTRICTED_PROTOCOLS.has(parsed.protocol)) {
    return {
      canInjectContentScript: false,
      isPdfDocument: isPdfPath,
      reason: `Browser-internal page (${parsed.protocol}) blocks content scripts.`,
    };
  }

  if (RESTRICTED_HOSTNAMES.has(parsed.hostname.toLowerCase())) {
    return {
      canInjectContentScript: false,
      isPdfDocument: false,
      reason: `Browser add-on store or privileged domain (${parsed.hostname}) blocks content scripts.`,
    };
  }

  if (isPdfPath) {
    return {
      canInjectContentScript: false,
      isPdfDocument: true,
      reason:
        'Built-in browser PDF viewer restricts content-script injection; using sidebar or toolbar fallback.',
    };
  }

  if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
    return {
      canInjectContentScript: true,
      isPdfDocument: false,
    };
  }

  return {
    canInjectContentScript: false,
    isPdfDocument: false,
    reason: `Unsupported protocol (${parsed.protocol}).`,
  };
}
