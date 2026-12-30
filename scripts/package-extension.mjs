import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const ARTIFACTS_DIR = path.join(ROOT, 'artifacts');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function collectFiles(baseDir, currentDir = baseDir, acc = []) {
  const entries = fs
    .readdirSync(currentDir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(baseDir, fullPath, acc);
    } else {
      const relPath = path.relative(baseDir, fullPath).split(path.sep).join('/');
      acc.push({ relPath, fullPath });
    }
  }
  return acc;
}

function createZipFromFileList(files, outPath) {
  const localChunks = [];
  const centralChunks = [];
  let offset = 0;

  // Deterministic DOS timestamp: 2026-01-01 00:00:00
  const dosTime = 0x0000;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;

  for (const { relPath, fullPath } of files) {
    const nameBuf = Buffer.from(relPath, 'utf8');
    const rawData = fs.readFileSync(fullPath);
    const crc = crc32(rawData);

    const alreadyCompressed = relPath.endsWith('.gz') || relPath.endsWith('.png');
    const method = alreadyCompressed ? 0 : 8;
    const payload = method === 8 ? zlib.deflateRawSync(rawData, { level: 9 }) : rawData;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // Local file header signature
    localHeader.writeUInt16LE(20, 4); // Version needed to extract (2.0)
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(rawData.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // Extra field length

    localChunks.push(localHeader, nameBuf, payload);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // Central directory signature
    centralHeader.writeUInt16LE(20, 4); // Version made by
    centralHeader.writeUInt16LE(20, 6); // Version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(rawData.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // Extra length
    centralHeader.writeUInt16LE(0, 32); // Comment length
    centralHeader.writeUInt16LE(0, 34); // Disk number start
    centralHeader.writeUInt16LE(0, 36); // Internal file attributes
    centralHeader.writeUInt32LE(0, 38); // External file attributes
    centralHeader.writeUInt32LE(offset, 42); // Relative offset of local header

    centralChunks.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDir = Buffer.concat(centralChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // End of central directory signature
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  const archive = Buffer.concat([...localChunks, centralDir, eocd]);
  fs.writeFileSync(outPath, archive);
  return archive.length;
}

/**
 * Pure-Node reproducible ZIP/XPI creator using standard Deflate (method 8)
 * or Store (method 0) for already-compressed files (.gz, .png).
 * Uses fixed DOS timestamps for deterministic builds.
 */
function createZipArchive(sourceDir, outPath) {
  return createZipFromFileList(collectFiles(sourceDir), outPath);
}

/**
 * Builds a clean, AMO-reviewer-ready source archive excluding node_modules, dist, artifacts, and coverage.
 */
function collectSourceArchiveFiles() {
  const rootFiles = [
    '.gitignore',
    '.prettierrc',
    'AGENTS.md',
    'LICENSE',
    'README.md',
    'THIRD_PARTY_NOTICES.txt',
    'eslint.config.js',
    'package-lock.json',
    'package.json',
    'tsconfig.json',
    'vitest.config.ts',
  ];
  const dirs = ['src', 'scripts', 'tests', 'docs'];
  const collected = [];

  for (const rel of rootFiles) {
    const full = path.join(ROOT, rel);
    if (fs.existsSync(full)) {
      collected.push({ relPath: rel, fullPath: full });
    }
  }
  for (const dir of dirs) {
    const fullDir = path.join(ROOT, dir);
    if (fs.existsSync(fullDir)) {
      collectFiles(ROOT, fullDir, collected);
    }
  }
  return collected.sort((a, b) => a.relPath.localeCompare(b.relPath));
}

function main() {
  fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });

  const targets = [
    { name: 'firefox', ext: 'xpi' },
    { name: 'firefox', ext: 'zip' },
    { name: 'chrome', ext: 'zip' },
    { name: 'edge', ext: 'zip' },
  ];

  const checksumLines = [];
  for (const { name, ext } of targets) {
    const distDir = path.join(ROOT, 'dist', name);
    if (!fs.existsSync(distDir)) {
      throw new Error(`Missing build directory ${distDir}. Run "npm run build:all" first.`);
    }
    const filename = `wordlens-${name}-v${pkg.version}.${ext}`;
    const outPath = path.join(ARTIFACTS_DIR, filename);
    const bytes = createZipArchive(distDir, outPath);
    const sha256 = crypto.createHash('sha256').update(fs.readFileSync(outPath)).digest('hex');
    checksumLines.push(`${sha256}  ${filename}`);
    console.log(
      `[package] Created ${filename} (${(bytes / (1024 * 1024)).toFixed(2)} MB) sha256=${sha256.slice(0, 16)}…`,
    );
  }

  // Create clean AMO / GitHub Releases source archive
  const sourceFilename = `wordlens-source-v${pkg.version}.zip`;
  const sourceOutPath = path.join(ARTIFACTS_DIR, sourceFilename);
  const sourceFiles = collectSourceArchiveFiles();
  const sourceBytes = createZipFromFileList(sourceFiles, sourceOutPath);
  const sourceSha256 = crypto
    .createHash('sha256')
    .update(fs.readFileSync(sourceOutPath))
    .digest('hex');
  checksumLines.push(`${sourceSha256}  ${sourceFilename}`);
  console.log(
    `[package] Created ${sourceFilename} (${(sourceBytes / 1024).toFixed(1)} KB, ${sourceFiles.length} files) sha256=${sourceSha256.slice(0, 16)}…`,
  );

  fs.writeFileSync(
    path.join(ARTIFACTS_DIR, 'SHA256SUMS.txt'),
    `${checksumLines.join('\n')}\n`,
    'utf8',
  );
  console.log('[package] Wrote artifacts/SHA256SUMS.txt');
}

main();
