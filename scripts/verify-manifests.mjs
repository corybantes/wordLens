import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const TARGETS = ['firefox', 'chrome', 'edge'];

const FORBIDDEN_PERMISSIONS = new Set([
  'history',
  'bookmarks',
  'cookies',
  'webRequest',
  'webRequestBlocking',
  'tabs',
  'downloads',
  'clipboardRead',
  'desktopCapture',
  'tabCapture',
  'nativeMessaging',
  'management',
  '<all_urls>',
]);

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`[verify:manifests] FAILED: ${msg}`);
  }
}

for (const target of TARGETS) {
  const dir = path.join(ROOT, 'dist', target);
  const manifestPath = path.join(dir, 'manifest.json');
  assert(fs.existsSync(manifestPath), `Missing ${manifestPath}`);

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert(manifest.manifest_version === 3, `${target}: manifest_version must be 3`);
  assert(manifest.name === 'WordLens', `${target}: name must be WordLens`);
  assert(typeof manifest.version === 'string', `${target}: version must be string`);

  // Check least-privilege permissions
  for (const perm of manifest.permissions ?? []) {
    assert(!FORBIDDEN_PERMISSIONS.has(perm), `${target}: forbidden permission "${perm}"`);
  }
  for (const host of manifest.host_permissions ?? []) {
    assert(
      !host.includes('<all_urls>') &&
        host !== '*://*/*' &&
        host !== 'http://*/*' &&
        host !== 'https://*/*',
      `${target}: overly broad host_permission "${host}"`,
    );
  }

  // Verify CSP has no unsafe-eval / remote script sources (Phase 2 OCR not authorized!)
  const csp = manifest.content_security_policy?.extension_pages ?? '';
  assert(
    !csp.includes('unsafe-eval') && !csp.includes('unsafe-inline'),
    `${target}: unsafe CSP "${csp}"`,
  );

  // Verify referenced files exist
  const filesToCheck = [
    manifest.action?.default_popup,
    manifest.options_ui?.page,
    ...(manifest.content_scripts?.flatMap((cs) => cs.js ?? []) ?? []),
    ...Object.values(manifest.icons ?? {}),
    'data/wordnet-dict.json.gz',
    'data/wordnet-meta.json',
    'data/WORDNET_LICENSE.txt',
    'LICENSE',
    'THIRD_PARTY_NOTICES.txt',
  ];

  if (target === 'firefox') {
    assert(Array.isArray(manifest.background?.scripts), 'firefox: background.scripts required');
    assert(!manifest.background?.service_worker, 'firefox: avoid service_worker key');
    assert(
      manifest.sidebar_action?.default_panel === 'sidebar.html',
      'firefox: sidebar_action required',
    );
    assert(
      !manifest.permissions.includes('sidePanel'),
      'firefox: must not request Chromium sidePanel',
    );
    assert(
      manifest.browser_specific_settings?.gecko?.id === 'wordlens@wordlens.dev',
      'firefox: gecko.id required',
    );
    assert(
      Array.isArray(
        manifest.browser_specific_settings?.gecko?.data_collection_permissions?.required,
      ),
      'firefox: gecko.data_collection_permissions.required required for AMO',
    );
    filesToCheck.push(...manifest.background.scripts, manifest.sidebar_action.default_panel);
  } else {
    assert(
      manifest.background?.service_worker === 'background.js',
      `${target}: service_worker required`,
    );
    assert(manifest.side_panel?.default_path === 'sidebar.html', `${target}: side_panel required`);
    assert(manifest.permissions.includes('sidePanel'), `${target}: sidePanel permission required`);
    filesToCheck.push(manifest.background.service_worker, manifest.side_panel.default_path);
  }

  for (const rel of filesToCheck) {
    assert(
      rel && fs.existsSync(path.join(dir, rel)),
      `${target}: missing referenced file "${rel}"`,
    );
  }

  // Verify MIT LICENSE and third-party license notices are intact in every package
  const licenseText = fs.readFileSync(path.join(dir, 'LICENSE'), 'utf8');
  assert(
    licenseText.includes('MIT License') &&
      licenseText.includes('Copyright (c) 2026 corybantes') &&
      licenseText.includes('Permission is hereby granted, free of charge') &&
      !licenseText.includes('Project Owner'),
    `${target}: LICENSE must contain the finalized MIT License with "Copyright (c) 2026 corybantes"`,
  );
  const noticesText = fs.readFileSync(path.join(dir, 'THIRD_PARTY_NOTICES.txt'), 'utf8');
  assert(
    noticesText.includes('MPL-2.0') &&
      noticesText.includes('webextension-polyfill') &&
      noticesText.includes('Princeton University') &&
      noticesText.includes('Wiktionary'),
    `${target}: THIRD_PARTY_NOTICES.txt missing required MPL-2.0 / WordNet / Wiktionary notices`,
  );
  const wordnetLicenseText = fs.readFileSync(path.join(dir, 'data', 'WORDNET_LICENSE.txt'), 'utf8');
  assert(
    wordnetLicenseText.includes('WordNet 3.0 Copyright 2006 by Princeton University'),
    `${target}: data/WORDNET_LICENSE.txt missing Princeton copyright notice`,
  );

  // Verify no eval/new Function or secrets leaked in built JS
  for (const jsFile of ['background.js', 'content.js']) {
    const content = fs.readFileSync(path.join(dir, jsFile), 'utf8');
    assert(!/\beval\s*\(/.test(content), `${target}/${jsFile}: contains eval()`);
    assert(!/\bnew\s+Function\s*\(/.test(content), `${target}/${jsFile}: contains new Function()`);
    assert(!/tesseract/i.test(content), `${target}/${jsFile}: Phase 2 OCR must NOT be bundled`);
  }

  console.log(`[verify:manifests] ${target}: OK (${manifest.permissions.join(', ')})`);
}
