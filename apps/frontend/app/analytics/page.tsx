import Link from 'next/link';
import { RecordedChart } from '../../components/recorded-chart';
import { Shell } from '../../components/shell';
import { PageHeader } from '../../components/ui';
import { crmContext } from '../../lib/crm-context';
import { businessToday } from '../../lib/activity-data';
import { money } from '../../lib/giving-validation';
import { localDate } from '../../lib/presentation';
import { saveCashReport } from './actions';

type ReportRow = { month: string; amount: string; receipt_count: number };

export default async function AnalyticsPage({ searchParams }: {
  searchParams: Promise<{ start?: string; end?: string; snapshot?: string; error?: string }>;
}) {
  const { client, profile } = await crmContext();
  const params = await searchParams;
  const finance = (profile.role === 'admin' || profile.role === 'finance')
    && (await client.rpc('finance_access', { capability: 'view' })).data === true;
  if (!finance) return <Shell>
    <PageHeader title="Analytics Studio" subtitle="Review receipts, event attendance and the records behind each report." />
    <p>Explore the reports available to your account.</p><div className="dashboard-quick"><Link className="button" href="/reports">Browse reports</Link><Link className="button" href="/analytics/events">Event attendance</Link></div>
  </Shell>;

  const today = await businessToday(client);
  const start = params.start ?? `${today.slice(0, 4)}-01-01`;
  const end = params.end ?? today;
  const [catalog, archive, selected, live] = await Promise.all([
    client.from('analytics_metrics').select('*').eq('metric_key', 'cash-received').eq('version', 1).single(),
    client.from('analytics_snapshots').select('id,generated_at,period_start,period_end').order('generated_at', { ascending: false }).order('id').limit(30),
    params.snapshot ? client.from('analytics_snapshots').select('*').eq('id', params.snapshot).maybeSingle() : null,
    !params.snapshot ? client.rpc('cash_received_by_month', { period_start: start, period_end: end }) : null,
  ]);
  const snapshot = selected?.data;
  const rows = (snapshot?.results ?? live?.data) as ReportRow[] | null;
  const metric = snapshot?.definition ?? catalog.data;
  return <Shell>
    <PageHeader title="Analytics Studio" subtitle="Review receipts, event attendance and the records behind each report." />
    <nav className="dashboard-quick analytics-links" aria-label="Analytics sections"><Link className="button" href="/reports">Browse reports</Link><Link className="button" href="/giving">Funding records</Link><Link className="button" href="/analytics/events">Event attendance</Link></nav>
    <section className="card p-5 mb-5">
      <h2>Cash received</h2>
      <p>Recorded receipts grouped by month. Compare periods in the <Link href="/reports/financial">financial report</Link>.</p>
      {metric && <details className="metric-definition"><summary>How cash received is calculated</summary><p>{metric.formula} {metric.date_basis} Metric version {metric.version}.</p></details>}
      {params.error === 'save' && <p role="alert">The snapshot could not be saved.</p>}
      <form className="flex flex-wrap items-end gap-3 my-4">
        <label>Start date<input type="date" name="start" required defaultValue={start} /></label>
        <label>End date<input type="date" name="end" required defaultValue={end} /></label>
        <button type="submit">Run live report</button>
      </form>
      {selected && !snapshot && <p role="alert">The snapshot is unavailable.</p>}
      {live?.error && <p role="alert">Unable to calculate the report. Check the date range and try again.</p>}
      {rows && <>
        <p className="mb-3">{snapshot ? `Archived on ${localDate(snapshot.generated_at, true)} · ${snapshot.period_start} to ${snapshot.period_end}` : 'Live results by month'}</p>
        {rows.length ? <>
          <RecordedChart label="Cash received by month" rows={rows.map(row => ({
            label: new Intl.DateTimeFormat('en-CA',{month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(row.month + '-01T12:00:00Z')), value: Number(row.amount), display: money(row.amount),
          }))}/>
          <details className="metric-definition"><summary>Monthly receipt details</summary><div className="table-scroll report-values"><table>
          <thead><tr><th>Month</th><th>Cash received</th><th>Receipts</th></tr></thead>
          <tbody>{rows.map(row => <tr key={row.month}><td>{row.month}</td><td>{money(row.amount)}</td><td>{row.receipt_count}</td></tr>)}</tbody>
        </table></div></details></> : <p>No receipts in this date range.</p>}
        {snapshot ? <div className="flex flex-wrap gap-3 mt-3">
          <a className="button" href={`/analytics/snapshots/${snapshot.id}/export`}>Download snapshot CSV</a>
          <a className="button" href={`/analytics/snapshots/${snapshot.id}/export?format=pdf`}>Download branded PDF</a>
        </div> :
          <form action={saveCashReport} className="mt-3">
            <input type="hidden" name="start" value={start} /><input type="hidden" name="end" value={end} />
            <button type="submit">Generate and save snapshot</button>
          </form>}
      </>}
    </section>
    <section className="card p-5">
      <h2>My saved snapshots</h2>
      {archive.error ? <p role="alert">Saved snapshots could not be loaded.</p> : archive.data?.length
        ? <ul>{archive.data.map(report => <li className="follow-up-row" key={report.id}>
          <Link href={`/analytics?snapshot=${report.id}`}>{report.period_start} to {report.period_end}</Link>
          <p>{localDate(report.generated_at, true)}</p>
        </li>)}</ul> : <p>No saved snapshots.</p>}
    </section>
  </Shell>;
}
