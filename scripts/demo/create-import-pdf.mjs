import { randomUUID } from 'node:crypto';
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { local } from './prepare.mjs';
import { fictionalPdf } from '../../apps/frontend/tests/fictional-pdf.ts';

mkdirSync(local, { recursive: true, mode: 0o700 });
const path = resolve(local, 'Maple Fen Design Cooperative - Organization Profile.pdf');
writeFileSync(path, fictionalPdf([
  'Fictional demonstration - Organization profile',
  'Document title: Maple Fen Design Cooperative Profile',
  'Organization name: Maple Fen Design Cooperative',
  'Organization type: Cooperative',
  'Industry: Graphic design',
  'Website: maplefen.example',
  'Location: Calgary',
  `Reference: ${randomUUID()}`,
]), { mode: 0o600 });
chmodSync(path, 0o600);
console.log(path);
