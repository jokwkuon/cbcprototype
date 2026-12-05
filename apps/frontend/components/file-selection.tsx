'use client';

import { useState } from 'react';

export function FileSelection() {
  const [name,setName] = useState('');
  return <label className="file-selection">
    <span>Upload PDF, PNG or JPEG</span>
    <span className="file-picker">
      <input aria-label="Upload PDF, PNG or JPEG" name="file" type="file" accept=".pdf,.png,.jpeg,.jpg" required onChange={event=>setName(event.target.files?.[0]?.name ?? '')}/>
      <span className="button button-secondary" aria-hidden="true">Choose file</span>
      <span aria-live="polite">{name || 'No file selected'}</span>
    </span>
  </label>;
}
