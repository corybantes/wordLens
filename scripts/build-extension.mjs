import fs from 'node:fs';
import path from 'node:path';
import { build } from 'vite';
import { createManifest } from './build-manifests.mjs';

const ROOT = process.cwd();
const VALID_TARGETS = ['firefox', 'chrome', 'edge'];

function copyDirRecursive(src, dest) {
  if (!fs.existsSync(src)) {
    return;
  }
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

async function buildTarget(target) {
  const outDir = path.join(ROOT, 'dist', target);
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  console.log(`\n[build] Building WordLens for ${target}...`);

  // 1. Build extension UI HTML pages (popup, sidebar, options)
  await build({
    configFile: false,
    root: path.join(ROOT, 'src', 'ui'),
    base: './',
    publicDir: false,
    define: {
      __WORDLENS_TARGET__: JSON.stringify(target),
    },
    build: {
      outDir,
      emptyOutDir: false,
      sourcemap: false,
      minify: true,
      rollupOptions: {
        input: {
          popup: path.join(ROOT, 'src', 'ui', 'popup.html'),
          sidebar: path.join(ROOT, 'src', 'ui', 'sidebar.html'),
          options: path.join(ROOT, 'src', 'ui', 'options.html'),
        },
        output: {
          entryFileNames: 'assets/[name].js',
          chunkFileNames: 'assets/[name]-[hash].js',
          assetFileNames: 'assets/[name]-[hash][extname]',
        },
      },
    },
    logLevel: 'warn',
  });

  // 2. Build self-contained background script (IIFE works in both Firefox event pages and Chromium service workers)
  await build({
    configFile: false,
    root: ROOT,
    publicDir: false,
    define: {
      __WORDLENS_TARGET__: JSON.stringify(target),
    },
    build: {
      outDir,
      emptyOutDir: false,
      sourcemap: false,
      minify: true,
      lib: {
        entry: path.join(ROOT, 'src', 'background', 'index.ts'),
        name: 'WordLensBackground',
        formats: ['iife'],
        fileName: () => 'background.js',
      },
      rollupOptions: {
        output: {
          extend: true,
        },
      },
    },
    logLevel: 'warn',
  });

  // 3. Build self-contained content script (classic IIFE required for manifest content_scripts & scripting.executeScript)
  await build({
    configFile: false,
    root: ROOT,
    publicDir: false,
    define: {
      __WORDLENS_TARGET__: JSON.stringify(target),
    },
    build: {
      outDir,
      emptyOutDir: false,
      sourcemap: false,
      minify: true,
      lib: {
        entry: path.join(ROOT, 'src', 'content', 'index.ts'),
        name: 'WordLensContent',
        formats: ['iife'],
        fileName: () => 'content.js',
      },
      rollupOptions: {
        output: {
          extend: true,
        },
      },
    },
    logLevel: 'warn',
  });

  // 4. Copy public assets (icons + compiled offline WordNet dictionary + license)
  // and authoritative root LICENSE & THIRD_PARTY_NOTICES.txt
  copyDirRecursive(path.join(ROOT, 'public'), outDir);
  for (const legalFile of ['LICENSE', 'THIRD_PARTY_NOTICES.txt']) {
    const srcLegal = path.join(ROOT, legalFile);
    if (!fs.existsSync(srcLegal)) {
      throw new Error(`Missing required root legal file: ${legalFile}`);
    }
    fs.copyFileSync(srcLegal, path.join(outDir, legalFile));
  }

  // 5. Write browser-specific manifest.json
  const manifest = createManifest(target);
  fs.writeFileSync(
    path.join(outDir, 'manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8',
  );

  console.log(`[build] Completed dist/${target}`);
}

async function main() {
  const arg = process.argv[2] ?? 'all';
  const targets = arg === 'all' ? VALID_TARGETS : [arg];

  for (const target of targets) {
    if (!VALID_TARGETS.includes(target)) {
      throw new Error(
        `Invalid target "${target}". Expected one of: ${VALID_TARGETS.join(', ')}, all`,
      );
    }
  }

  // Ensure offline dictionary and icons exist before building
  const dictPath = path.join(ROOT, 'public', 'data', 'wordnet-dict.json.gz');
  if (!fs.existsSync(dictPath)) {
    throw new Error('Offline dictionary not built yet. Run "npm run dict:build" first.');
  }
  const iconPath = path.join(ROOT, 'public', 'icons', 'icon-128.png');
  if (!fs.existsSync(iconPath)) {
    throw new Error('Extension icons not generated yet. Run "npm run icons:generate" first.');
  }

  for (const target of targets) {
    await buildTarget(target);
  }
}

main().catch((err) => {
  console.error('[build] Error:', err);
  process.exit(1);
});
