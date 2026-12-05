export function RecordedChart({label, rows}: {
  label: string;
  rows: { label: string; value: number; display: string }[];
}) {
  const max = Math.max(1, ...rows.map(row => row.value));
  return <figure className="recorded-chart" aria-label={label}>
    <ul>{rows.map((row,index) => <li key={`${row.label}-${index}`}>
      <span>{row.label}</span>
      <span className="chart-track" aria-hidden="true"><i style={{width: `${Math.max(0, row.value / max * 100)}%`}}/></span>
      <strong>{row.display}</strong>
    </li>)}</ul>
  </figure>;
}
