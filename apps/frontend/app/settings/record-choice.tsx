'use client';

import { useState } from 'react';

export function RecordChoice({ records }: { records: { id: string; label: string }[] }) {
  const [search, setSearch] = useState('');
  const matching = records.filter(record => record.label.toLowerCase().includes(search.trim().toLowerCase()));
  return <>
    <label>Find a record<input value={search} onChange={event => setSearch(event.target.value)} maxLength={100}/></label>
    <label>Record<select name="record" required defaultValue="">
      <option value="" disabled>{matching.length ? 'Choose a record' : 'No matching records'}</option>
      {matching.map(record => <option key={record.id} value={record.id}>{record.label}</option>)}
    </select></label>
  </>;
}
