import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createManifest } from '../../scripts/build-manifests.mjs';

const SRC_DIR = path.resolve(process.cwd(), 'src');
const PKG_PATH = path.resolve(process.cwd(), 'package.json');

function walkFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, acc);
    } else if (full.endsWith('.ts')) {
      acc.push(full);
    }
  }
  return acc;
}

describe('Security & Phase 1 Scope Compliance Audit', () => {
  it('source code contains no unsafe HTML sinks, dynamic code execution, or unauthorized Phase 2 OCR imports', () => {
    const files = walkFiles(SRC_DIR);
    expect(files.length).toBeGreaterThan(10);

    const forbiddenPatterns: Array<{ name: string; regex: RegExp }> = [
      { name: 'innerHTML assignment', regex: /\.innerHTML\s*=/ },
      { name: 'outerHTML assignment', regex: /\.outerHTML\s*=/ },
      { name: 'insertAdjacentHTML', regex: /insertAdjacentHTML\s*\(/ },
      { name: 'document.write', regex: /document\.write\s*\(/ },
      { name: 'eval()', regex: /\beval\s*\(/ },
      { name: 'new Function()', regex: /\bnew\s+Function\s*\(/ },
      { name: 'Phase 2 OCR tesseract', regex: /tesseract/i },
      { name: 'Phase 2 captureVisibleTab', regex: /captureVisibleTab/ },
    ];

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      for (const { name, regex } of forbiddenPatterns) {
        expect(regex.test(content), `${path.relative(SRC_DIR, file)} must not use ${name}`).toBe(
          false,
        );
      }
    }
  });

  it('package.json contains no OCR dependencies and minimal runtime dependencies', () => {
    const pkg = JSON.parse(fs.readFileSync(PKG_PATH, 'utf8')) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const allDeps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
    expect(Object.keys(allDeps).some((k) => /tesseract|ocr/i.test(k))).toBe(false);
    expect(Object.keys(pkg.dependencies ?? {})).toEqual(['webextension-polyfill']);
  });

  it('includes MIT LICENSE and THIRD_PARTY_NOTICES.txt with MPL-2.0, WordNet, and Wiktionary notices', () => {
    const licensePath = path.resolve(process.cwd(), 'LICENSE');
    expect(fs.existsSync(licensePath), 'Missing root LICENSE').toBe(true);
    const licenseText = fs.readFileSync(licensePath, 'utf8');
    expect(licenseText).toContain('MIT License');
    expect(licenseText).toContain('Copyright (c) 2026 corybantes');
    expect(licenseText).not.toContain('Project Owner');
    expect(licenseText).toContain('Permission is hereby granted, free of charge');
    expect(licenseText).toContain('THIRD_PARTY_NOTICES.txt');

    for (const relPath of [
      'THIRD_PARTY_NOTICES.txt',
      path.join('public', 'THIRD_PARTY_NOTICES.txt'),
    ]) {
      const fullPath = path.resolve(process.cwd(), relPath);
      expect(fs.existsSync(fullPath), `Missing ${relPath}`).toBe(true);
      const notice = fs.readFileSync(fullPath, 'utf8');
      expect(notice).toContain('MPL-2.0');
      expect(notice).toContain('webextension-polyfill');
      expect(notice).toContain('Princeton University');
      expect(notice).toContain('Wiktionary');
    }
  });

  it('browser manifests enforce least-privilege permissions and strict CSP', () => {
    for (const target of ['firefox', 'chrome', 'edge'] as const) {
      const manifest = createManifest(target);
      expect(manifest.manifest_version).toBe(3);
      expect(manifest.permissions).not.toContain('history');
      expect(manifest.permissions).not.toContain('tabs');
      expect(manifest.permissions).not.toContain('cookies');
      expect(manifest.permissions).not.toContain('<all_urls>');
      expect(manifest.host_permissions).toEqual([
        'https://api.dictionaryapi.dev/*',
        'https://freedictionaryapi.com/*',
      ]);
      expect(manifest.content_security_policy.extension_pages).not.toContain('unsafe-eval');
      expect(manifest.content_security_policy.extension_pages).not.toContain('unsafe-inline');
    }
  });
});
