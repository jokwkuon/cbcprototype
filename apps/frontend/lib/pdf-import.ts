export const pdfLimit = 4 * 1024 * 1024;

export const importTargets = {
  organization: 'Organization',
  contact: 'Contact',
  contribution: 'Sponsorship & Giving',
  document: 'Document only',
} as const;

export type ImportTarget = keyof typeof importTargets;
export type ImportStatus = 'upload_pending' | 'uploaded' | 'extracting' | 'review' | 'failed' | 'paused' | 'approved';
export type Suggestion = { value: string; page: number };
export type Extraction = Record<string, Suggestion>;
export type ImportDraft = {
  id: string;
  original_filename: string;
  file_size: number;
  created_at: string;
  status: ImportStatus;
  classification: ImportTarget | null;
  target: ImportTarget | null;
  extraction: Extraction;
  review_values: Record<string, string> | null;
  issue: string | null;
  revision: number;
  document_id: string | null;
  record_id: string | null;
};

export const importStatus: Record<ImportStatus, string> = {
  upload_pending: 'Upload incomplete',
  uploaded: 'Ready to extract',
  extracting: 'Extracting fields',
  review: 'Ready for review',
  failed: 'Extraction needs attention',
  paused: 'Paused',
  approved: 'Approved',
};

type Field = { name: string; label: string; required?: boolean; options?: string[]; type?: string };
export const importFields: Record<ImportTarget, Field[]> = {
  organization: [
    { name: 'name', label: 'Organization name', required: true },
    { name: 'organization_type', label: 'Organization type' },
    { name: 'industry', label: 'Industry' },
    { name: 'website', label: 'Website' },
    { name: 'location', label: 'Location' },
  ],
  contact: [
    { name: 'first_name', label: 'First name', required: true },
    { name: 'last_name', label: 'Last name', required: true },
    { name: 'title', label: 'Title' },
    { name: 'email', label: 'Email', type: 'email' },
    { name: 'phone', label: 'Phone', type: 'tel' },
    { name: 'organization_id', label: 'Linked organization' },
  ],
  contribution: [
    { name: 'organization_id', label: 'Linked organization' },
    { name: 'amount', label: 'Commitment amount (CAD)', required: true },
    { name: 'contribution_date', label: 'Commitment date', required: true, type: 'date' },
    { name: 'contribution_type', label: 'Contribution type', required: true, options: ['Cash','In-Kind'] },
    { name: 'funding_status', label: 'Funding stage', required: true, options: ['Prospect','Committed','Invoiced','Cancelled'] },
    { name: 'sponsorship_level', label: 'Sponsorship level' },
    { name: 'agreement_start', label: 'Agreement start', type: 'date' },
    { name: 'agreement_end', label: 'Agreement end', type: 'date' },
    { name: 'renewal_date', label: 'Renewal date', type: 'date' },
  ],
  document: [],
};

export function isImportTarget(value: unknown): value is ImportTarget {
  return typeof value === 'string' && Object.hasOwn(importTargets, value);
}

export function targetsFor(role: string): ImportTarget[] {
  if (role === 'admin') return ['organization', 'contact', 'contribution', 'document'];
  if (role === 'staff') return ['organization', 'contact', 'document'];
  if (role === 'finance') return ['contribution'];
  return [];
}

export function pdfSize(bytes: number) {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
