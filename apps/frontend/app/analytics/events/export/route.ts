import { assignedWorkspaces } from '../../../../lib/assigned-workspaces';
import { crmContext } from '../../../../lib/crm-context';
import { csvCell } from '../../../../lib/csv';
import { readAll } from '../../../../lib/read-all';

const headers = { 'Cache-Control': 'private, no-store' };
type Row = { id: string; name: string; starts_at: string; category: string; reservations: number; checked_in: number; cancellations: number };

export async function GET(request: Request) {
  try {
    const { client } = await crmContext();
    if (!(await assignedWorkspaces()).some(scope => scope.capabilities.includes('export'))) return new Response(null, { status: 403, headers });
    const category = new URL(request.url).searchParams.get('category');
    const records = await readAll<Row>((from, to) => {
      let query = client.from('event_attendance_exports')
        .select('id,name,starts_at,category,reservations,checked_in,cancellations', { count: 'exact' }).order('id');
      if (category) query = query.eq('category', category.slice(0, 120));
      return query.range(from, to);
    });
    if (!records.length) return new Response(null, { status: 404, headers });
    const rows = [
      ['Event', 'Category', 'Start', 'Reservations', 'Checked in', 'Cancelled'],
      ...records.map(row => [row.name, row.category, row.starts_at, row.reservations, row.checked_in, row.cancellations]),
    ];
    return new Response(rows.map(row => row.map(csvCell).join(',')).join('\r\n'), {
      headers: { ...headers, 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="cbc-event-attendance.csv"' },
    });
  } catch {
    return new Response(null, { status: 404, headers });
  }
}
