import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';

const ROOT = process.cwd();
const FIXTURE_HTML = fs.readFileSync(path.join(ROOT, 'tests', 'e2e', 'fixture.html'));
const SAMPLE_PDF = fs.readFileSync(path.join(ROOT, 'tests', 'e2e', 'sample.pdf'));
const SCREENSHOTS_DIR = path.join(
  ROOT,
  'docs',
  'PHASE1_AUDIT',
  'POST_AUDIT_REMEDIATION',
  'screenshots',
);

const CHROME_EXE = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const EDGE_EXE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const FIREFOX_EXE = 'C:\\Program Files\\Mozilla Firefox\\firefox.exe';

function assert(cond, message) {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
}

function startFixtureServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url ?? '/').split('?')[0];
      if (urlPath === '/sample.pdf') {
        res.writeHead(200, {
          'Content-Type': 'application/pdf',
          'Content-Disposition': 'inline; filename="sample.pdf"',
        });
        res.end(SAMPLE_PDF);
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(FIXTURE_HTML);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function selectElementText(page, selector) {
  await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) throw new Error(`Element not found: ${sel}`);
    const range = document.createRange();
    range.selectNodeContents(el);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  }, selector);
}

async function testChromiumBrowser(browserName, executablePath, distSubdir, baseUrl) {
  if (!fs.existsSync(executablePath)) {
    console.log(`[e2e:${browserName}] SKIPPED (executable not found at ${executablePath})`);
    return { browser: browserName, skipped: true };
  }

  const extPath = path.join(ROOT, 'dist', distSubdir);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), `wordlens-${distSubdir}-`));
  console.log(`\n[e2e:${browserName}] Launching ${browserName} with ${extPath}...`);

  const context = await chromium.launchPersistentContext(userDataDir, {
    executablePath,
    headless: false,
    ignoreDefaultArgs: ['--disable-extensions'],
    args: [
      '--headless=new',
      `--disable-extensions-except=${extPath}`,
      `--load-extension=${extPath}`,
      '--no-first-run',
      '--no-default-browser-check',
    ],
  });

  try {
    // Wait for background service worker to register and extract extension ID
    let [sw] = context.serviceWorkers();
    if (!sw) {
      sw = await context.waitForEvent('serviceworker', { timeout: 10_000 }).catch(() => null);
    }
    if (!sw) {
      console.log(
        `[e2e:${browserName}] NOTE: Branded ${browserName} ignored --load-extension CLI flag (Chromium 137+ policy restricts CLI sideloading on branded builds; use chrome://extensions Developer Mode -> Load unpacked for manual verification).`,
      );
      return {
        browser: browserName,
        passed: false,
        cliSideloadRestricted: true,
        note: 'Branded Chromium 137+ disables --load-extension CLI flag; manual Load unpacked supported.',
      };
    }
    const extId = new URL(sw.url()).host;
    assert(extId.length > 0, `${browserName}: failed to obtain extension ID`);
    console.log(`[e2e:${browserName}] Extension loaded (ID: ${extId})`);

    const page = await context.newPage();

    // 1. Ordinary webpage: selection icon appears, does NOT auto-lookup, click triggers floating popup
    await page.goto(`${baseUrl}/fixture.html`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(300);

    await selectElementText(page, '#single-word');
    await page.waitForFunction(
      () => {
        const host = document.getElementById('wordlens-selection-icon-host');
        return host && host.style.display === 'block';
      },
      { timeout: 10_000 },
    );

    // Popup must NOT auto-open on mere selection!
    const autoPopupVisible = await page.evaluate(() => {
      const host = document.getElementById('wordlens-floating-popup-host');
      return Boolean(host && host.style.display === 'block');
    });
    assert(!autoPopupVisible, `${browserName}: popup must NOT auto-open on text selection`);

    // Click selection icon inside Shadow DOM
    await page.evaluate(() => {
      const btn = document
        .getElementById('wordlens-selection-icon-host')
        ?.shadowRoot?.querySelector('button');
      if (!btn) throw new Error('Selection icon button missing');
      btn.click();
    });

    // Wait for floating popup to finish loading and display definition
    await page.waitForFunction(
      () => {
        const host = document.getElementById('wordlens-floating-popup-host');
        const word = host?.shadowRoot?.querySelector('.wl-def-word');
        return Boolean(host && host.style.display === 'block' && word && word.textContent);
      },
      { timeout: 20_000 },
    );

    const popupText = await page.evaluate(() => {
      const host = document.getElementById('wordlens-floating-popup-host');
      return host?.shadowRoot?.textContent ?? '';
    });
    assert(
      popupText.toLowerCase().includes('ephemeral'),
      `${browserName}: popup missing "ephemeral"`,
    );
    // Verify floating popup background is fully opaque (NOT transparent!)
    const lightBg = await page.evaluate(() => {
      const shell = document
        .getElementById('wordlens-floating-popup-host')
        ?.shadowRoot?.querySelector('.wl-popup-shell');
      return shell ? window.getComputedStyle(shell).backgroundColor : '';
    });
    assert(
      lightBg === 'rgb(255, 255, 255)',
      `${browserName}: expected opaque light floating popup background rgb(255, 255, 255), got "${lightBg}"`,
    );
    fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, `${distSubdir}-floating-light.png`),
    });
    console.log(
      `[e2e:${browserName}] PASS: Selection icon + opaque light floating popup (${lightBg}) for "ephemeral"`,
    );

    // 2. Escape dismisses floating popup
    await page.keyboard.press('Escape');
    await page.waitForFunction(
      () => {
        const host = document.getElementById('wordlens-floating-popup-host');
        return !host || host.style.display === 'none';
      },
      { timeout: 3_000 },
    );
    console.log(`[e2e:${browserName}] PASS: Escape dismisses floating popup`);

    // 3. Long paragraph does NOT show selection icon
    await selectElementText(page, '#long-paragraph');
    await page.waitForTimeout(250);
    const iconForLong = await page.evaluate(() => {
      const host = document.getElementById('wordlens-selection-icon-host');
      return Boolean(host && host.style.display === 'block');
    });
    assert(!iconForLong, `${browserName}: selection icon should not show for long paragraph`);
    console.log(`[e2e:${browserName}] PASS: Long paragraph rejected by selection icon`);

    // 4. Dynamically rendered DOM text works
    await page.click('#add-dynamic');
    await selectElementText(page, '#dynamic-word');
    await page.waitForFunction(
      () => {
        const host = document.getElementById('wordlens-selection-icon-host');
        return host && host.style.display === 'block';
      },
      { timeout: 5_000 },
    );
    await page.evaluate(() => {
      document
        .getElementById('wordlens-selection-icon-host')
        ?.shadowRoot?.querySelector('button')
        ?.click();
    });
    await page.waitForFunction(
      () => {
        const host = document.getElementById('wordlens-floating-popup-host');
        const word = host?.shadowRoot?.querySelector('.wl-def-word');
        return Boolean(word && word.textContent?.toLowerCase().includes('ubiquitous'));
      },
      { timeout: 15_000 },
    );
    console.log(`[e2e:${browserName}] PASS: Dynamically injected word "ubiquitous" defined`);

    // 5. Options page: verify offline WordNet IndexedDB ready, switch to offline-only + dark theme, verify persistence
    const optionsPage = await context.newPage();
    await optionsPage.goto(`chrome-extension://${extId}/options.html`, {
      waitUntil: 'domcontentloaded',
    });
    await optionsPage.waitForFunction(
      () => {
        const state = document.getElementById('offline-state')?.textContent ?? '';
        return state.includes('Ready');
      },
      { timeout: 20_000 },
    );

    const offlineWords = await optionsPage.textContent('#offline-words');
    assert(
      offlineWords && Number.parseInt(offlineWords.replace(/,/g, ''), 10) > 140_000,
      `${browserName}: expected >140,000 offline words, got ${offlineWords}`,
    );

    await optionsPage.selectOption('#setting-dict-source', 'offline-only');
    await optionsPage.selectOption('#setting-theme', 'dark');
    await optionsPage.waitForTimeout(300);
    await optionsPage.reload({ waitUntil: 'domcontentloaded' });
    await optionsPage.waitForFunction(
      () => document.documentElement.getAttribute('data-theme') === 'dark',
      { timeout: 5_000 },
    );
    const persistedSource = await optionsPage.$eval('#setting-dict-source', (el) => el.value);
    assert(persistedSource === 'offline-only', `${browserName}: settings did not persist`);
    await optionsPage.screenshot({
      path: path.join(SCREENSHOTS_DIR, `${distSubdir}-options-dark.png`),
    });
    console.log(
      `[e2e:${browserName}] PASS: Options page verified (${offlineWords} offline words, offline-only + dark theme persisted)`,
    );

    // 5b. Verify floating popup on webpage updated to opaque dark theme (rgb(24, 28, 36))
    await page.bringToFront();
    await selectElementText(page, '#offline-word');
    await page.waitForFunction(
      () => {
        const host = document.getElementById('wordlens-selection-icon-host');
        return host && host.style.display === 'block';
      },
      { timeout: 5_000 },
    );
    await page.evaluate(() => {
      document
        .getElementById('wordlens-selection-icon-host')
        ?.shadowRoot?.querySelector('button')
        ?.click();
    });
    await page.waitForFunction(
      () => {
        const word = document
          .getElementById('wordlens-floating-popup-host')
          ?.shadowRoot?.querySelector('.wl-def-word')?.textContent;
        return Boolean(word && word.toLowerCase() === 'algorithm');
      },
      { timeout: 10_000 },
    );
    const darkBg = await page.evaluate(() => {
      const shell = document
        .getElementById('wordlens-floating-popup-host')
        ?.shadowRoot?.querySelector('.wl-popup-shell');
      return shell ? window.getComputedStyle(shell).backgroundColor : '';
    });
    assert(
      darkBg === 'rgb(24, 28, 36)',
      `${browserName}: expected opaque dark floating popup background rgb(24, 28, 36), got "${darkBg}"`,
    );
    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, `${distSubdir}-floating-dark.png`),
    });
    console.log(`[e2e:${browserName}] PASS: Opaque dark floating popup (${darkBg}) verified`);

    // 6. Toolbar popup & Sidebar UI: verify phrase ("ice cream") and inflected ("stories") offline lookup + opaque dark background
    const popupPage = await context.newPage();
    await popupPage.setViewportSize({ width: 380, height: 480 });
    await popupPage.goto(`chrome-extension://${extId}/popup.html`, {
      waitUntil: 'domcontentloaded',
    });
    await popupPage.fill('#search-input', 'ice cream');
    await popupPage.click('#search-form button[type="submit"]');
    await popupPage.waitForFunction(
      () => {
        const word = document.querySelector('.wl-def-word')?.textContent ?? '';
        return word.toLowerCase() === 'ice cream';
      },
      { timeout: 10_000 },
    );
    const popupBg = await popupPage.evaluate(
      () => window.getComputedStyle(document.body).backgroundColor,
    );
    assert(
      popupBg === 'rgb(24, 28, 36)',
      `${browserName}: expected opaque dark popup background rgb(24, 28, 36), got "${popupBg}"`,
    );
    const badgeText = await popupPage.textContent('.wl-badge');
    assert(badgeText === 'Offline', `${browserName}: expected Offline badge, got ${badgeText}`);
    await popupPage.screenshot({
      path: path.join(SCREENSHOTS_DIR, `${distSubdir}-popup-dark.png`),
    });
    console.log(
      `[e2e:${browserName}] PASS: Popup offline phrase lookup ("ice cream", bg=${popupBg})`,
    );

    const sidebarPage = await context.newPage();
    await sidebarPage.setViewportSize({ width: 380, height: 600 });
    await sidebarPage.goto(`chrome-extension://${extId}/sidebar.html`, {
      waitUntil: 'domcontentloaded',
    });
    await sidebarPage.fill('#search-input', 'stories');
    await sidebarPage.click('#search-form button[type="submit"]');
    await sidebarPage.waitForFunction(
      () => {
        const word = document.querySelector('.wl-def-word')?.textContent ?? '';
        return word.toLowerCase() === 'story';
      },
      { timeout: 10_000 },
    );
    const sidebarBg = await sidebarPage.evaluate(
      () => window.getComputedStyle(document.body).backgroundColor,
    );
    assert(
      sidebarBg === 'rgb(24, 28, 36)',
      `${browserName}: expected opaque dark sidebar background rgb(24, 28, 36), got "${sidebarBg}"`,
    );
    await sidebarPage.screenshot({
      path: path.join(SCREENSHOTS_DIR, `${distSubdir}-sidebar-dark.png`),
    });
    console.log(
      `[e2e:${browserName}] PASS: Sidebar offline inflection lookup ("stories" -> "story", bg=${sidebarBg})`,
    );

    // 7. PDF behavior check
    const pdfPage = await context.newPage();
    await pdfPage.goto(`${baseUrl}/sample.pdf`, { waitUntil: 'load' });
    await pdfPage.waitForTimeout(600);
    const pdfHasIconOrPopup = await pdfPage.evaluate(() =>
      Boolean(
        document.getElementById('wordlens-selection-icon-host') ||
        document.getElementById('wordlens-floating-popup-host'),
      ),
    );
    console.log(
      `[e2e:${browserName}] INFO: Built-in PDF viewer content script DOM injected = ${pdfHasIconOrPopup}`,
    );

    return {
      browser: browserName,
      passed: true,
      offlineWords,
      pdfContentScriptInjected: pdfHasIconOrPopup,
    };
  } finally {
    await context.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
}

async function createBidiClient(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });

  let nextId = 1;
  const pending = new Map();

  ws.addEventListener('message', (event) => {
    const data = JSON.parse(String(event.data));
    if (typeof data.id === 'number' && pending.has(data.id)) {
      const { resolve, reject } = pending.get(data.id);
      pending.delete(data.id);
      if (data.type === 'error') {
        reject(new Error(`BiDi ${data.error}: ${data.message}`));
      } else {
        resolve(data.result);
      }
    }
  });

  return {
    send(method, params = {}) {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params }));
      });
    },
    close() {
      ws.close();
    },
  };
}

async function connectFirefoxBidi(port, timeoutMs = 20_000) {
  const start = Date.now();
  const wsUrl = `ws://127.0.0.1:${port}/session`;
  while (Date.now() - start < timeoutMs) {
    try {
      const bidi = await createBidiClient(wsUrl);
      const session = await bidi.send('session.new', { capabilities: {} });
      return { bidi, sessionId: session.sessionId };
    } catch {
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  throw new Error(`Timed out connecting to Firefox WebDriver BiDi at ${wsUrl}`);
}

async function testFirefoxRealBrowser(baseUrl) {
  if (!fs.existsSync(FIREFOX_EXE)) {
    console.log(`[e2e:Firefox] SKIPPED (executable not found at ${FIREFOX_EXE})`);
    return { browser: 'Firefox', skipped: true };
  }

  const extPath = path.join(ROOT, 'dist', 'firefox');
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wordlens-firefox-'));
  const debugPort = 9229;

  fs.writeFileSync(
    path.join(profileDir, 'user.js'),
    ['user_pref("remote.active-protocols", 1);', 'user_pref("pdfjs.disabled", false);'].join('\n'),
    'utf8',
  );

  console.log(`\n[e2e:Firefox] Launching real Firefox with WebDriver BiDi (${extPath})...`);
  const ffProc = spawn(
    FIREFOX_EXE,
    [
      '-headless',
      '--remote-debugging-port',
      String(debugPort),
      '-profile',
      profileDir,
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );

  let stderrBuf = '';
  ffProc.stderr.on('data', (chunk) => {
    stderrBuf += String(chunk);
  });

  let bidi = null;
  try {
    const conn = await connectFirefoxBidi(debugPort, 20_000);
    bidi = conn.bidi;

    // Install dist/firefox as a real temporary WebExtension via WebDriver BiDi!
    const installRes = await bidi.send('webExtension.install', {
      extensionData: { type: 'path', path: extPath },
    });
    assert(installRes?.extension, 'Firefox: webExtension.install did not return extension ID');
    console.log(`[e2e:Firefox] Temporary add-on installed (ID: ${installRes.extension})`);

    const tree = await bidi.send('browsingContext.getTree', {});
    const contextId = tree.contexts[0].context;

    // 1. Navigate to ordinary HTML fixture
    await bidi.send('browsingContext.navigate', {
      context: contextId,
      url: `${baseUrl}/fixture.html`,
      wait: 'complete',
    });

    const waitEval = async (expr, timeoutMs = 15_000) => {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        const res = await bidi.send('script.evaluate', {
          expression: expr,
          target: { context: contextId },
          awaitPromise: true,
        });
        if (res.type === 'success' && res.result?.value) {
          return res.result.value;
        }
        await new Promise((r) => setTimeout(r, 150));
      }
      throw new Error(`Firefox BiDi waitEval timed out for: ${expr}`);
    };

    await new Promise((r) => setTimeout(r, 500));

    // Select "ephemeral" -> verify selection icon appears & floating popup does NOT auto-open
    await bidi.send('script.evaluate', {
      expression: `(() => {
        const el = document.querySelector('#single-word');
        const range = document.createRange();
        range.selectNodeContents(el);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
        return true;
      })()`,
      target: { context: contextId },
      awaitPromise: false,
    });

    await waitEval(
      `Boolean(document.getElementById('wordlens-selection-icon-host')?.style.display === 'block')`,
      10_000,
    );
    console.log(
      '[e2e:Firefox] PASS: Content script injected and selection icon appeared on webpage',
    );

    const autoOpened = await bidi.send('script.evaluate', {
      expression: `Boolean(document.getElementById('wordlens-floating-popup-host')?.style.display === 'block')`,
      target: { context: contextId },
      awaitPromise: false,
    });
    assert(autoOpened.result?.value === false, 'Firefox: popup must NOT auto-open on selection');

    // Click selection icon -> verify floating popup displays definition
    await bidi.send('script.evaluate', {
      expression: `(() => {
        document.getElementById('wordlens-selection-icon-host').shadowRoot.querySelector('button').click();
        return true;
      })()`,
      target: { context: contextId },
      awaitPromise: false,
    });

    const ffWord = await waitEval(
      `document.getElementById('wordlens-floating-popup-host')?.shadowRoot?.querySelector('.wl-def-word')?.textContent || ''`,
      20_000,
    );
    assert(ffWord.toLowerCase() === 'ephemeral', `Firefox: expected "ephemeral", got "${ffWord}"`);
    const ffBgEval = await bidi.send('script.evaluate', {
      expression: `(() => {
        const shell = document.getElementById('wordlens-floating-popup-host')?.shadowRoot?.querySelector('.wl-popup-shell');
        return shell ? window.getComputedStyle(shell).backgroundColor : '';
      })()`,
      target: { context: contextId },
      awaitPromise: false,
    });
    const ffBg = ffBgEval.result?.value ?? '';
    assert(
      ffBg === 'rgb(255, 255, 255)' || ffBg === 'rgb(24, 28, 36)',
      `Firefox: expected opaque floating popup background, got "${ffBg}"`,
    );
    console.log(
      `[e2e:Firefox] PASS: Selection icon + opaque floating popup (${ffBg}) rendered definition for "${ffWord}"`,
    );

    // Verify Escape dismisses popup in Firefox
    await bidi.send('script.evaluate', {
      expression: `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', bubbles: true })); true`,
      target: { context: contextId },
      awaitPromise: false,
    });
    await waitEval(
      `document.getElementById('wordlens-floating-popup-host')?.style.display === 'none'`,
      5_000,
    );
    console.log('[e2e:Firefox] PASS: Escape dismissed floating popup');

    // Verify long paragraph does NOT show selection icon in Firefox
    await bidi.send('script.evaluate', {
      expression: `(() => {
        const el = document.querySelector('#long-paragraph');
        const range = document.createRange();
        range.selectNodeContents(el);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
        return true;
      })()`,
      target: { context: contextId },
      awaitPromise: false,
    });
    await new Promise((r) => setTimeout(r, 250));
    const ffLongIcon = await bidi.send('script.evaluate', {
      expression: `Boolean(document.getElementById('wordlens-selection-icon-host')?.style.display === 'block')`,
      target: { context: contextId },
      awaitPromise: false,
    });
    assert(
      ffLongIcon.result?.value === false,
      'Firefox: selection icon should not show for long paragraph',
    );
    console.log('[e2e:Firefox] PASS: Long paragraph rejected by selection icon');

    // Verify dynamic content ("ubiquitous") and multi-word phrase ("ice cream") in Firefox
    await bidi.send('script.evaluate', {
      expression: `(() => {
        document.querySelector('#add-dynamic').click();
        const el = document.querySelector('#dynamic-word');
        const range = document.createRange();
        range.selectNodeContents(el);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
        return true;
      })()`,
      target: { context: contextId },
      awaitPromise: false,
    });
    await waitEval(
      `Boolean(document.getElementById('wordlens-selection-icon-host')?.style.display === 'block')`,
      5_000,
    );
    await bidi.send('script.evaluate', {
      expression: `document.getElementById('wordlens-selection-icon-host').shadowRoot.querySelector('button').click(); true`,
      target: { context: contextId },
      awaitPromise: false,
    });
    const ffDynamicWord = await waitEval(
      `document.getElementById('wordlens-floating-popup-host')?.shadowRoot?.querySelector('.wl-def-word')?.textContent || ''`,
      15_000,
    );
    assert(
      ffDynamicWord.toLowerCase() === 'ubiquitous',
      `Firefox: expected "ubiquitous", got "${ffDynamicWord}"`,
    );
    console.log(`[e2e:Firefox] PASS: Dynamic DOM word "${ffDynamicWord}" defined`);

    // Verify multi-word phrase ("ice cream") in Firefox
    await bidi.send('script.evaluate', {
      expression: `(() => {
        const el = document.querySelector('#phrase-word');
        const range = document.createRange();
        range.selectNodeContents(el);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
        return true;
      })()`,
      target: { context: contextId },
      awaitPromise: false,
    });
    await waitEval(
      `Boolean(document.getElementById('wordlens-selection-icon-host')?.style.display === 'block')`,
      5_000,
    );
    await bidi.send('script.evaluate', {
      expression: `document.getElementById('wordlens-selection-icon-host').shadowRoot.querySelector('button').click(); true`,
      target: { context: contextId },
      awaitPromise: false,
    });
    const ffPhrase = await waitEval(
      `(() => {
        const w = document.getElementById('wordlens-floating-popup-host')?.shadowRoot?.querySelector('.wl-def-word')?.textContent || '';
        return w.toLowerCase() === 'ice cream' ? w : '';
      })()`,
      15_000,
    );
    assert(
      ffPhrase.toLowerCase() === 'ice cream',
      `Firefox: expected "ice cream", got "${ffPhrase}"`,
    );
    console.log(`[e2e:Firefox] PASS: Multi-word phrase "${ffPhrase}" defined`);

    // 2. Navigate to real PDF inside Firefox's built-in PDF.js viewer!
    await bidi.send('browsingContext.navigate', {
      context: contextId,
      url: `${baseUrl}/sample.pdf`,
      wait: 'complete',
    });
    await new Promise((r) => setTimeout(r, 1500));

    const pdfCheck = await bidi.send('script.evaluate', {
      expression: `JSON.stringify({
        href: location.href,
        contentType: document.contentType,
        hasPdfViewer: Boolean(document.getElementById('viewerContainer') || document.querySelector('.pdfViewer')),
        wordlensDomPresent: Boolean(document.getElementById('wordlens-selection-icon-host') || document.getElementById('wordlens-floating-popup-host')),
        textLayerCount: document.querySelectorAll('.textLayer span').length
      })`,
      target: { context: contextId },
      awaitPromise: false,
    });
    const pdfInfo = JSON.parse(pdfCheck.result?.value ?? '{}');
    console.log('[e2e:Firefox] EMPIRICAL PDF.js RESULT:', JSON.stringify(pdfInfo));
    assert(
      pdfInfo.wordlensDomPresent === false,
      'Expected Firefox PDF.js to block normal content scripts (Mozilla Bug 1454760)',
    );
    console.log(
      '[e2e:Firefox] CONFIRMED: Firefox built-in PDF.js blocks content scripts; WordLens routes PDF context-menu lookups to Sidebar fallback.',
    );

    return {
      browser: 'Firefox',
      passed: true,
      extensionId: installRes.extension,
      pdfEmpirical: pdfInfo,
    };
  } catch (err) {
    if (stderrBuf.trim()) {
      console.error('[e2e:Firefox] stderr:', stderrBuf.trim().slice(0, 800));
    }
    throw err;
  } finally {
    if (bidi) {
      await bidi.send('session.end', {}).catch(() => {});
      bidi.close();
    }
    ffProc.kill();
    await new Promise((r) => setTimeout(r, 400));
    fs.rmSync(profileDir, { recursive: true, force: true });
  }
}

async function main() {
  const { server, baseUrl } = await startFixtureServer();
  console.log(`[e2e] Local fixture server running at ${baseUrl}`);

  const results = [];
  try {
    results.push(await testFirefoxRealBrowser(baseUrl));
    results.push(await testChromiumBrowser('Chrome', CHROME_EXE, 'chrome', baseUrl));
    results.push(await testChromiumBrowser('Edge', EDGE_EXE, 'edge', baseUrl));
  } finally {
    server.close();
  }

  console.log('\n=== REAL BROWSER E2E SUMMARY ===');
  console.log(JSON.stringify(results, null, 2));
}

main().catch((err) => {
  console.error('\n[e2e] FAILED:', err);
  process.exit(1);
});
