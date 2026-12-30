import fs from 'node:fs';
import path from 'node:path';

/**
 * Generates a minimal, spec-compliant PDF 1.4 document with real selectable text
 * for testing Firefox's built-in PDF.js viewer and Chrome/Edge PDF viewers.
 */
function buildMinimalPdf() {
  const streamContent = [
    'BT',
    '/F1 18 Tf',
    '72 720 Td',
    '(WordLens PDF Compatibility Test Document) Tj',
    '0 -32 Td',
    '/F1 14 Tf',
    '(Select the word ephemeral or serendipity or algorithm to test dictionary lookup.) Tj',
    'ET',
  ].join('\n');

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${Buffer.byteLength(streamContent, 'ascii')} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'ascii'));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'ascii');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return pdf;
}

const outPath = path.join(process.cwd(), 'tests', 'e2e', 'sample.pdf');
fs.writeFileSync(outPath, buildMinimalPdf(), 'ascii');
console.log(`[pdf] Generated valid PDF fixture at ${outPath}`);
