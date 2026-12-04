import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PageSizes, PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import { money } from './giving-validation';

export type CashReportRow = { month: string; amount: string; receipt_count: number };

export async function cashReportPdf(snapshot: {
  id: string;
  generated_at: string;
  period_start: string;
  period_end: string;
  metric_version: number;
}, results: CashReportRow[]) {
  const document = await PDFDocument.create();
  document.setTitle('Calgary Black Chambers | Cash received');
  document.setAuthor('Calgary Black Chambers');
  document.setCreationDate(new Date(snapshot.generated_at));
  document.setModificationDate(new Date(snapshot.generated_at));
  const [body, bold, logo] = await Promise.all([
    document.embedFont(StandardFonts.Helvetica),
    document.embedFont(StandardFonts.HelveticaBold),
    readFile(join(process.cwd(), 'public/brand/cbc-logo-light-original.png')).then(bytes => document.embedPng(bytes)),
  ]);
  const ink = rgb(0.13, 0.11, 0.09);
  const muted = rgb(0.33, 0.30, 0.25);
  const gold = rgb(254 / 255, 204 / 255, 102 / 255);
  const pale = rgb(0.98, 0.97, 0.94);
  const pageLength = 24;
  const numberOfPages = Math.max(1, Math.ceil(results.length / pageLength));

  for (let index = 0; index < numberOfPages; index++) {
    const page = document.addPage(PageSizes.Letter);
    const { width, height } = page.getSize();
    const inset = 48;
    const usable = width - inset * 2;
    const draw = (text: string, x: number, y: number, size = 11, emphasized = false) =>
      page.drawText(text, { x, y, size, font: emphasized ? bold : body, color: emphasized ? ink : muted });
    const right = (text: string, end: number, y: number) =>
      draw(text, end - body.widthOfTextAtSize(text, 11), y);
    const mark = logo.scaleToFit(44, 57);
    page.drawImage(logo, { ...mark, x: width - inset - mark.width, y: height - 42 - mark.height });
    draw('CALGARY BLACK CHAMBERS', inset, height - 48, 11, true);
    draw('Cash received', inset, height - 81, 25, true);
    draw(`${snapshot.period_start} to ${snapshot.period_end}  |  Archived metric version ${snapshot.metric_version}`, inset, height - 106);
    draw(`Generated ${new Date(snapshot.generated_at).toISOString().slice(0, 16).replace('T', ' ')} UTC`, inset, height - 124);
    const head = height - 158;
    page.drawRectangle({ x: inset, y: head, width: usable, height: 23, color: gold });
    draw('Receipt month', inset + 12, head + 7, 11, true);
    draw('Cash received (CAD)', inset + 210, head + 7, 11, true);
    draw('Receipts', width - inset - 65, head + 7, 11, true);

    const entries = results.slice(index * pageLength, (index + 1) * pageLength);
    if (!entries.length) draw('No receipts in this date range.', inset + 12, head - 21);
    for (const [row, entry] of entries.entries()) {
      const y = head - 21 * (row + 1);
      if (row % 2 === 0) page.drawRectangle({ x: inset, y: y - 7, width: usable, height: 21, color: pale });
      draw(entry.month, inset + 12, y);
      right(money(entry.amount).slice(4), width - inset - 90, y);
      right(String(entry.receipt_count), width - inset - 12, y);
    }
    draw('CBC Workspace Beta 1.0  |  Fictional demonstration data', inset, 70, 9);
    draw(`Snapshot ${snapshot.id}`, inset, 53, 9);
    right(`${index + 1} / ${numberOfPages}`, width - inset, 52);
  }
  return document.save();
}
