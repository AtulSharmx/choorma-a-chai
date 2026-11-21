// `node scripts/table-qr.mjs [site] [tables]`: one printable QR image per table, saved as qr/table-N.png.
// Each opens <site>/menu?table=N, so an order placed after scanning it goes to that table.
// The address is printed inside the QR: make them again (and reprint) if the site's address changes.
import { mkdirSync } from 'node:fs';
import QRCode from 'qrcode';
import sharp from 'sharp';

const site = (process.argv[2] || 'https://choorma-a-chai.onrender.com').replace(/\/+$/, '');
const tables = Number(process.argv[3] || 4);
mkdirSync('qr', { recursive: true });

for (let n = 1; n <= tables; n++) {
  const url = `${site}/menu?table=${n}`;
  const qr = (await QRCode.toString(url, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' })).replace(
    '<svg ',
    '<svg x="100" y="210" width="600" height="600" ',
  );
  const card = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1040">
  <rect width="800" height="1040" fill="#ffffff"/>
  <text x="400" y="130" text-anchor="middle" font-family="Arial, sans-serif" font-size="110" font-weight="700" fill="#2A1E17">Table ${n}</text>
  ${qr}
  <text x="400" y="930" text-anchor="middle" font-family="Arial, sans-serif" font-size="48" fill="#2A1E17">Scan to order</text>
  <text x="400" y="990" text-anchor="middle" font-family="Arial, sans-serif" font-size="30" fill="#6b6460">Choorma à Chai</text>
</svg>`;
  await sharp(Buffer.from(card)).png().toFile(`qr/table-${n}.png`);
  console.log(`qr/table-${n}.png  →  ${url}`);
}
