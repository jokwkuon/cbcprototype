import type { Extraction, ImportTarget, Suggestion } from './pdf-import.ts';

const labels: Record<string, RegExp> = {
  document_name: /^(?:document title|document name)\s*[:–]\s*(.+)$/i,
  name: /^(?:organization(?: name)?|company(?: name)?|legal name|sponsor(?: name)?)\s*[:–]\s*(.+)$/i,
  organization_type: /^organization type\s*[:–]\s*(.+)$/i,
  industry: /^(?:industry|sector)\s*[:–]\s*(.+)$/i,
  website: /^(?:website|web site)\s*[:–]\s*(.+)$/i,
  location: /^(?:location|city)\s*[:–]\s*(.+)$/i,
  first_name: /^(?:first|given) name\s*[:–]\s*(.+)$/i,
  last_name: /^(?:(?:last|family) name|surname)\s*[:–]\s*(.+)$/i,
  title: /^(?:job title|position|role|title)\s*[:–]\s*(.+)$/i,
  email: /^(?:e-?mail(?: address)?)\s*[:–]\s*(\S+@\S+\.\S+)$/i,
  phone: /^(?:phone|telephone|mobile)(?: number)?\s*[:–]\s*(.+)$/i,
  amount: /^(?:amount|commitment(?: amount)?|pledge(?: amount)?|sponsorship amount)\s*[:–]\s*(?:(?:CAD|CA\$)\s*\$?\s*([\d,.]+)|\$?\s*([\d,.]+)\s*CAD)$/i,
  contribution_date: /^(?:commitment|pledge|contribution) date\s*[:–]\s*(\d{4}-\d{2}-\d{2})$/i,
  contribution_type: /^contribution type\s*[:–]\s*(cash|in-kind)$/i,
  funding_status: /^(?:funding|commitment) (?:status|stage)\s*[:–]\s*(prospect|committed|invoiced|cancelled)$/i,
  sponsorship_level: /^sponsorship (?:level|tier)\s*[:–]\s*(.+)$/i,
  agreement_start: /^agreement start(?: date)?\s*[:–]\s*(\d{4}-\d{2}-\d{2})$/i,
  agreement_end: /^agreement end(?: date)?\s*[:–]\s*(\d{4}-\d{2}-\d{2})$/i,
  renewal_date: /^renewal date\s*[:–]\s*(\d{4}-\d{2}-\d{2})$/i,
};

export function suggestPdfFields(pages: string[]) {
  const candidates = new Map<string, Map<string, Suggestion>>();
  for (const [index, text] of pages.entries()) {
    for (const line of text.split('\n')) {
      for (const [field, pattern] of Object.entries(labels)) {
        const match = line.trim().match(pattern);
        if (!match) continue;
        let value = (match[1] ?? match[2]).trim();
        if (value.length > 255 || /[\u0000-\u001f\u007f]/.test(value)) continue;
        if (field === 'amount') {
          if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(value)) continue;
          value = value.replaceAll(',', '');
        }
        if (field === 'contribution_type') value = /^cash$/i.test(value) ? 'Cash' : 'In-Kind';
        if (field === 'funding_status') value = value[0].toUpperCase() + value.slice(1).toLowerCase();
        const values = candidates.get(field) ?? new Map<string, Suggestion>();
        if (!values.has(value)) values.set(value, { value, page: index + 1 });
        candidates.set(field, values);
      }
    }
  }
  const extraction: Extraction = {};
  let ambiguous = false;
  for (const [field, values] of candidates) {
    if (values.size === 1) extraction[field] = [...values.values()][0];
    else ambiguous = true;
  }
  const heading = pages[0]?.split('\n').slice(0, 6).join('\n') ?? '';
  const classification: ImportTarget = /\b(sponsorship agreement|sponsorship commitment|pledge|giving commitment)\b/i.test(heading) || extraction.amount || extraction.contribution_date
    ? 'contribution'
    : extraction.first_name || extraction.last_name || /\bcontact profile\b/i.test(heading) ? 'contact'
    : extraction.name || /\borganization profile\b/i.test(heading) ? 'organization'
    : 'document';
  const issue = !pages.some(page => page.trim())
    ? 'This PDF has no readable text. Enter the fields manually or upload a text-searchable copy.'
    : ambiguous ? 'Some labels have conflicting values. Verify the source and enter those fields manually.'
    : !Object.keys(extraction).length ? 'No supported field labels were found. Choose a destination and enter the relevant fields.' : null;
  return { classification, extraction, issue };
}

export async function readPdfText(bytes: Uint8Array, signal: AbortSignal) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  signal.throwIfAborted();
  const task = getDocument({ data: bytes, stopAtErrors: true, useSystemFonts: false, useWasm: false, verbosity: 0 });
  const abort = () => { void task.destroy().catch(() => {}); };
  signal.addEventListener('abort', abort, { once: true });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 30) throw new Error('page_limit');
    const pages: string[] = [];
    let length = 0;
    for (let index = 1; index <= pdf.numPages; index++) {
      signal.throwIfAborted();
      const page = await pdf.getPage(index);
      const { items } = await page.getTextContent();
      let text = '';
      for (const item of items) {
        if (!('str' in item)) continue;
        length += item.str.length + 1;
        if (length > 160_000) throw new Error('text_limit');
        text += item.str + (item.hasEOL ? '\n' : ' ');
      }
      pages.push(text);
      page.cleanup();
    }
    return pages;
  } finally {
    signal.removeEventListener('abort', abort);
    await task.destroy().catch(() => {});
  }
}
