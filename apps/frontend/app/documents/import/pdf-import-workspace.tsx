'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Icon } from '../../../components/icons';
import { Button, Card, Pill } from '../../../components/ui';
import { importFields, importStatus, importTargets, pdfLimit, pdfSize, type ImportDraft, type ImportTarget } from '../../../lib/pdf-import';
import styles from './pdf-import.module.css';

const api = '/api/document-imports';

function suggested(draft: ImportDraft | null) {
  return draft?.review_values ?? Object.fromEntries(Object.entries(draft?.extraction ?? {}).map(([name, field]) => [name, field.value]));
}

function uploadPdf(file: File, onProgress: (percent: number) => void, xhr: XMLHttpRequest): Promise<ImportDraft> {
  return new Promise((resolve, reject) => {
    xhr.open('POST', api);
    xhr.responseType = 'json';
    xhr.setRequestHeader('Content-Type', 'application/pdf');
    xhr.setRequestHeader('X-PDF-Filename', encodeURIComponent(file.name));
    xhr.upload.onprogress = event => { if (event.lengthComputable) onProgress(Math.round(event.loaded * 100 / event.total)); };
    xhr.onload = () => xhr.status >= 200 && xhr.status < 300 && xhr.response?.id
      ? resolve(xhr.response) : reject(new Error(xhr.response?.error ?? 'Upload failed. Select the file and try again.'));
    xhr.onerror = () => reject(new Error('Connection interrupted. Retry the upload.'));
    xhr.onabort = () => reject(new DOMException('Upload canceled.', 'AbortError'));
    xhr.timeout = 45_000;
    xhr.ontimeout = () => reject(new Error('Upload timed out. Retry the upload.'));
    xhr.send(file);
  });
}

export function PdfImport({ recent, initial, preferred, targets, orgs }: {
  recent: ImportDraft[];
  initial: ImportDraft | null;
  preferred?: ImportTarget;
  targets: ImportTarget[];
  orgs: { id: string; name: string }[] | null;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  const [target, setTarget] = useState<ImportTarget>(initial?.target ?? preferred ?? targets[0]);
  const [values, setValues] = useState(() => suggested(initial));
  const [file, setFile] = useState<File | null>(null);
  const [drag, setDrag] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const picker = useRef<HTMLInputElement>(null);
  const upload = useRef<XMLHttpRequest | null>(null);
  const extraction = useRef<AbortController | null>(null);
  const pausing = useRef(false);
  const work = useRef(0);

  useEffect(() => () => { upload.current?.abort(); extraction.current?.abort(); }, []);

  function show(next: ImportDraft) {
    setDraft(next);
    setTarget(next.target ?? preferred ?? targets[0]);
    setValues(suggested(next));
  }

  async function request(current: ImportDraft, action: string, payload: object = {}, signal?: AbortSignal) {
    const response = await fetch(api, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: current.id, revision: current.revision, action, ...payload }), signal,
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.id) {
      setErrors(result.fields ?? {});
      throw new Error(result.error ?? 'The request could not be completed. Check your connection and try again.');
    }
    return result as ImportDraft;
  }

  async function reload(id: string) {
    const response = await fetch(`${api}?id=${id}`, { cache: 'no-store' });
    if (!response.ok) throw new Error('Unable to refresh the import. Try again.');
    return await response.json() as ImportDraft;
  }

  async function extract(current: ImportDraft) {
    const operation = ++work.current;
    const controller = new AbortController();
    extraction.current = controller;
    setBusy('extracting');
    setError('');
    try {
      const next = await request(current, 'extract', { target: current.target ?? preferred }, controller.signal);
      if (work.current === operation) show(next);
    } catch (cause) {
      if (work.current === operation && !controller.signal.aborted) setError((cause as Error).message);
    } finally {
      if (work.current === operation) {
        extraction.current = null;
        setBusy('');
        router.refresh();
      }
    }
  }

  async function start(selected: File) {
    if (busy) return;
    setError('');
    setNotice('');
    setFile(selected);
    if (selected.size < 1 || selected.size > pdfLimit || !/\.pdf$/i.test(selected.name)) {
      setError('Select a nonempty PDF of up to 4 MB.');
      return;
    }
    const xhr = new XMLHttpRequest();
    upload.current = xhr;
    setProgress(0);
    setBusy('uploading');
    try {
      const next = await uploadPdf(selected, setProgress, xhr);
      show(next);
      window.history.replaceState(null, '', `/documents/import?id=${next.id}`);
      if (next.status === 'uploaded') await extract(next);
    } catch (cause) {
      if ((cause as Error).name === 'AbortError') setNotice('Upload canceled. Select the same file to resume if it reached the workspace.');
      else setError((cause as Error).message);
    } finally {
      upload.current = null;
      setProgress(null);
      if (!pausing.current) setBusy('');
      router.refresh();
    }
  }

  async function pause(current: ImportDraft) {
    const operation = ++work.current;
    pausing.current = true;
    setBusy('pausing');
    setError('');
    try {
      let latest = await reload(current.id);
      if (['uploaded', 'extracting', 'failed'].includes(latest.status)) {
        try { latest = await request(latest, 'pause'); }
        catch {
          latest = await reload(current.id);
          if (latest.status === 'extracting' || latest.status === 'uploaded') latest = await request(latest, 'pause');
        }
      }
      if (work.current === operation) show(latest);
    } catch (cause) { setError((cause as Error).message); }
    finally {
      extraction.current?.abort();
      extraction.current = null;
      pausing.current = false;
      setBusy('');
      router.refresh();
    }
  }

  async function review(action: 'save' | 'approve') {
    if (!draft) return;
    setErrors({});
    setError('');
    setNotice('');
    setBusy(action);
    try {
      let current = draft;
      if (action === 'approve' && target !== draft.target) {
        current = await request(draft, 'save', { target, values });
        setDraft(current);
      }
      show(await request(current, action, { target, values }));
      if (action === 'save') setNotice('Review saved. You can close this page and return later.');
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(''); router.refresh(); }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void review('approve');
  }

  const uploadVisible = !draft || draft.status === 'upload_pending';
  const active = busy === 'extracting' || draft?.status === 'extracting';
  const duplicate = target === 'organization' && values.name?.trim() && orgs?.some(org => org.name.trim().toLowerCase() === values.name.trim().toLowerCase());
  const preview = draft && ['review','approved'].includes(draft.status);
  const rows = draft ? [draft, ...recent.filter(item => item.id !== draft.id)]
    .sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 15) : recent;
  const selectFile = () => picker.current?.click();

  return <div className={styles.workspace}>
    <div className={styles.main}>
      <nav className={styles.steps} aria-label="Import steps">
        {['Upload PDF', 'Review fields', 'Approval'].map((step, index) => {
          const stage = draft?.status === 'approved' ? 2 : draft?.status === 'review' ? 1 : 0;
          return <span key={step} aria-current={index === stage ? 'step' : undefined}><b>{index + 1}</b>{step}</span>;
        })}
      </nav>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {notice && <p className={styles.notice} role="status">{notice}</p>}

      {uploadVisible && <Card className={styles.panel}>
        <div className={styles.heading}><h2>Upload a PDF</h2><p>{draft ? 'Select the same PDF to finish the upload.' : 'Text-searchable PDFs, up to 4 MB and 30 pages.'}</p></div>
        <input type="file" accept=".pdf,application/pdf" aria-label="Choose PDF file" ref={picker} className="sr-only"
          tabIndex={-1} onChange={event => { const selected = event.target.files?.[0]; event.target.value = ''; if (selected) void start(selected); }}/>
        <div className={styles.drop} data-dragging={drag} onDragOver={event => { event.preventDefault(); if (!busy) setDrag(true); }}
          onDragLeave={() => setDrag(false)} onDrop={event => { event.preventDefault(); setDrag(false); const selected = event.dataTransfer.files[0]; if (selected) void start(selected); }}>
          <span className={styles.fileIcon}><Icon name="documents" size={24}/></span>
          <strong>Drag and drop your PDF here</strong>
          <Button type="button" onClick={selectFile} disabled={!!busy}>Choose PDF</Button>
        </div>
        {file && <div className={styles.fileBar}>
          <div><strong>{file.name}</strong><small>{pdfSize(file.size)}</small></div>
          {busy === 'uploading' ? <Button variant="secondary" onClick={() => upload.current?.abort()}>Cancel upload</Button>
            : <Button variant="secondary" disabled={!!busy} onClick={() => void start(file)}>Retry upload</Button>}
        </div>}
        {progress !== null && <div className={styles.progress}>
          <label htmlFor="pdf-upload-progress">{progress === 100 ? 'Saving to private storage…' : `Uploading · ${progress}%`}</label>
          <progress id="pdf-upload-progress" value={progress} max={100}/>
        </div>}
      </Card>}

      {draft && !uploadVisible && <Card className={styles.panel}>
        <div className={styles.fileBar}>
          <div><strong>{draft.original_filename}</strong><small>{pdfSize(draft.file_size)} · PDF</small></div>
          <Pill tone={draft.status === 'approved' ? 'success' : draft.status === 'failed' ? 'warning' : 'primary'}>{importStatus[draft.status]}</Pill>
        </div>
        {draft.classification && <p>Detected type <strong>{importTargets[draft.classification]}</strong></p>}
        {draft.issue && <p className={styles.notice} role="status">{draft.issue}</p>}
        {active && <div className={styles.progress} role="status"><label htmlFor="pdf-extraction-progress">Reading the PDF and identifying fields…</label><progress id="pdf-extraction-progress"/></div>}
        {['uploaded','extracting','paused','failed'].includes(draft.status) && <div className={styles.actions}>
          {(!active || busy === '') && <Button disabled={!!busy} onClick={() => void extract(draft)}>{active ? 'Retry interrupted extraction' : 'Extract fields'}</Button>}
          {active && <Button variant="secondary" disabled={busy === 'pausing'} onClick={() => void pause(draft)}>{busy === 'pausing' ? 'Canceling…' : 'Cancel extraction'}</Button>}
          {busy === '' && active && <Button variant="secondary" onClick={() => void reload(draft.id).then(show).catch(cause => setError(cause.message))}>Refresh status</Button>}
        </div>}
      </Card>}

      {draft?.status === 'review' && <div className={styles.review}>
        <Card className={styles.panel}>
          <div className={styles.heading}><h2>Review suggested fields</h2><p>Verify each value against the PDF. Approval creates the record and links the original.</p></div>
          <form onSubmit={save} className={styles.form}>
            <label>Destination<select value={target} onChange={event => { setTarget(event.target.value as ImportTarget); setErrors({}); }} disabled={!!busy}>
              {targets.map(item => <option key={item} value={item}>{importTargets[item]}</option>)}
            </select></label>
            {duplicate && <p className={styles.notice}>An organization with this name already exists. Approval creates a separate record.</p>}
            {!orgs && ['contact','contribution'].includes(target) && <p className={styles.notice}>Linked organizations are temporarily unavailable. Reopen the review to try loading them again.</p>}
            {[{ name: 'document_name', label: 'Document name', required: false }, ...importFields[target]].map(field => {
              const value = values[field.name] ?? '';
              const source = draft.extraction[field.name];
              const change = (next: string) => setValues(previous => ({ ...previous, [field.name]: next }));
              const settings = { value, required: field.required, disabled: !!busy, 'aria-invalid': !!errors[field.name] };
              return <label key={field.name}>{field.label}{field.required && <span aria-hidden="true"> *</span>}
                {field.name === 'organization_id'
                  ? <select {...settings} onChange={event => change(event.target.value)}>
                      <option value="">No organization linked</option>
                      {!orgs?.some(org => org.id === value) && value && <option value={value}>Previously selected organization</option>}
                      {orgs?.map(org => <option key={org.id} value={org.id}>{org.name}</option>)}
                    </select>
                  : 'options' in field && field.options
                  ? <select {...settings} onChange={event => change(event.target.value)}>
                      <option value="">Choose an option</option>{field.options.map(option => <option key={option}>{option}</option>)}
                    </select>
                  : <input {...settings} type={'type' in field ? field.type : 'text'} maxLength={255}
                      placeholder={field.name === 'document_name' ? draft.original_filename : undefined} onChange={event => change(event.target.value)}/>}
                {source && <small>{value === source.value ? 'Suggested from' : 'Source'} page {source.page}</small>}
                {field.name === 'organization_id' && draft.extraction.name && <small>PDF names {draft.extraction.name.value}. Select the intended organization.</small>}
                {errors[field.name] && <small className={styles.fieldError}>{errors[field.name]}</small>}
              </label>;
            })}
            <div className={styles.actions}>
              <Button type="submit" disabled={!!busy}>{busy === 'approve' ? 'Approving…' : 'Approve import'}</Button>
              <Button type="button" variant="secondary" disabled={!!busy} onClick={() => void review('save')}>{busy === 'save' ? 'Saving…' : 'Save for later'}</Button>
            </div>
          </form>
        </Card>
        {preview && <PdfPreview id={draft.id}/>}
      </div>}

      {draft?.status === 'approved' && <>
        <Card className={styles.panel}><div className={styles.heading}><h2>Import approved</h2><p>The original PDF is linked to the saved record.</p></div>
          <div className={styles.actions}>
            <Link className="button button-primary" href={`/documents/${draft.document_id}`}>Open document</Link>
            {draft.target && draft.target !== 'document' && <Link className="button button-secondary"
              href={`/${{ organization: 'organizations', contact: 'contacts', contribution: 'giving' }[draft.target]}/${draft.record_id}`}>Open saved record</Link>}
            <Link className="button button-secondary" href="/documents/import">Start another import</Link>
          </div>
        </Card>
        <PdfPreview id={draft.id}/>
      </>}
    </div>

    <Card className={styles.history}>
      <div className={styles.heading}><h2>Recent imports</h2><p>Reopen an upload or continue a saved review.</p></div>
      {rows.length ? <ul>{rows.map(item => <li key={item.id}>
        <Link href={`/documents/import?id=${item.id}`} aria-current={draft?.id === item.id ? 'page' : undefined}>
          <Icon name="documents" size={16}/><span><strong>{item.original_filename}</strong>
            <small>{importStatus[item.status]} · {pdfSize(item.file_size)}</small></span>
        </Link>
      </li>)}</ul> : <p className={styles.empty}>Your imports will appear here.</p>}
      {draft && draft.status !== 'approved' && <Link className="button button-secondary" href="/documents/import">New import</Link>}
    </Card>
  </div>;
}

function PdfPreview({ id }: { id: string }) {
  const url = `${api}?id=${id}&preview`;
  return <Card className={styles.panel}>
    <div className={styles.previewHeading}><h2>Original PDF</h2>
      <a href={url} target="_blank" rel="noreferrer">Open PDF</a></div>
    <iframe title="Original PDF preview" src={url} className={styles.preview}/>
  </Card>;
}
