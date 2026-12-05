import { crmContext } from '../../../../../lib/crm-context';

import { cashReportPdf, type CashReportRow } from '../../../../../lib/cash-report-pdf';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const context = await crmContext().catch(() => null);
  if (!context || !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id)) return new Response(null, { status: 404 });
  const permission = await context.client.rpc('finance_access', { capability: 'export' });
  if (permission.data !== true) return new Response(null, { status: 404 });
  const { data, error } = await context.client.from('analytics_snapshots').select('id,generated_at,period_start,period_end,metric_version,results')
    .eq('id', id).maybeSingle();
  if (error) return new Response(null, { status: 503 });
  if (!data) return new Response(null, { status: 404 });
  const rows = data.results as CashReportRow[];
  if (!Array.isArray(rows) || rows.some(row => !/^\d{4}-\d{2}$/.test(row.month) ||
      !/^\d+\.\d{2}$/.test(row.amount) || !Number.isSafeInteger(row.receipt_count))) {
    return new Response(null, { status: 503 });
  }
  if (new URL(request.url).searchParams.get('format') === 'pdf') {
    try {
      const pdf = await cashReportPdf(data, rows);
      return new Response(Buffer.from(pdf), { headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'attachment; filename="cbc-cash-received.pdf"',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      } });
    } catch {
      return new Response(null, { status: 503 });
    }
  }
  return new Response(['Month,Cash received (CAD),Receipts', ...rows.map(row => `${row.month},${row.amount},${row.receipt_count}`)].join('\r\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="cbc-cash-received.csv"',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
