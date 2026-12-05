'use client';

import { useState, type ReactNode } from 'react';

export function AccountDirectory({entries}: {entries: {id:string; searchText:string; controls:ReactNode}[]}) {
  const [query, setQuery] = useState('');
  const term = query.toLocaleLowerCase().trim();
  const shown = entries.filter(entry => entry.searchText.toLocaleLowerCase().includes(term));
  return <section className="account-directory" aria-label="User directory">
    <label>Find an account<input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search by name, role or status"/></label>
    <p aria-live="polite">{shown.length} {shown.length === 1 ? 'account' : 'accounts'}</p>
    {shown.length ? shown.map(entry=> <div key={entry.id}>{entry.controls}</div>) : <p>No accounts match your search.</p>}
  </section>;
}

export function PermissionPreset() {
  return <label>Permission preset
    <select defaultValue="" onChange={event=>{
      const values = event.target.value.split(',');
      if (!event.target.value) return;
      event.target.form?.querySelectorAll<HTMLInputElement>('input[name="capability"]').forEach(input=>{
        if (input.value !== 'manage_members' && input.value !== 'restricted') input.checked = values.includes(input.value);
      });
    }}>
      <option value="">Choose a preset to set basic permissions</option>
      <option value="view">View records</option>
      <option value="view,create,edit">Create and edit records</option>
      <option value="view,export">View and export reports</option>
    </select>
  </label>;
}
