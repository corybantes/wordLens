import { describe, expect, it } from 'vitest';
import { classifyTabUrl } from '../../src/platform/restrictedPages';

describe('classifyTabUrl', () => {
  it('allows standard http and https webpages', () => {
    expect(classifyTabUrl('https://developer.mozilla.org/en-US/')).toEqual({
      canInjectContentScript: true,
      isPdfDocument: false,
    });
    expect(classifyTabUrl('http://localhost:3000/article')).toEqual({
      canInjectContentScript: true,
      isPdfDocument: false,
    });
  });

  it('detects PDF documents on https, file, and resource://pdf.js', () => {
    const remotePdf = classifyTabUrl('https://example.org/papers/wordnet.pdf?download=0#page=2');
    expect(remotePdf.isPdfDocument).toBe(true);
    expect(remotePdf.canInjectContentScript).toBe(false);

    const localPdf = classifyTabUrl('file:///C:/Users/demo/sample.pdf');
    expect(localPdf.isPdfDocument).toBe(true);
    expect(localPdf.canInjectContentScript).toBe(false);

    const pdfjsInternal = classifyTabUrl('resource://pdf.js/web/viewer.html');
    expect(pdfjsInternal.isPdfDocument).toBe(true);
    expect(pdfjsInternal.canInjectContentScript).toBe(false);
  });

  it('identifies browser-internal and add-on store pages as restricted', () => {
    const restricted = [
      'about:addons',
      'about:debugging#/runtime/this-firefox',
      'chrome://extensions/',
      'edge://settings/',
      'moz-extension://1234/options.html',
      'https://addons.mozilla.org/en-US/firefox/',
      'https://chromewebstore.google.com/detail/abc',
      'https://microsoftedge.microsoft.com/addons/',
      '',
      undefined,
    ];
    for (const url of restricted) {
      const info = classifyTabUrl(url);
      expect(info.canInjectContentScript).toBe(false);
    }
  });
});
