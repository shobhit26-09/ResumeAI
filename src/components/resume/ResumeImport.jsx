import { useEffect, useRef, useState } from 'react';
import { FileUp } from 'lucide-react';
import { importIsEmpty, parseResumeText } from '@/lib/resume-import.js';
import { pdfToText } from '@/lib/ats';
import { createBackup } from '@/lib/resume-storage.js';
import './import.css';

const MAX_FILE_BYTES = 2 * 1024 * 1024;

const READ_ERRORS = {
  scan: 'We could not read text from this PDF. It may be a scanned image, and this import does not do OCR. Export a text PDF, or paste the text below.',
  type: 'Choose a PDF or a .txt file, or paste the text below.',
  thin: 'That file had almost no text in it. Paste the text below instead.',
  empty: 'Nothing that looks like a resume was found in that text. Paste it below and edit by hand.',
  big: 'Choose a file smaller than 2 MB.',
};

const ROWS = [
  ['name', 'Name'],
  ['title', 'Headline'],
  ['email', 'Email'],
  ['phone', 'Phone'],
  ['location', 'Location'],
  ['links', 'Links'],
];

export default function ResumeImport({ resume, template, hasDraft, onApply, autoOpen = false }) {
  const [open, setOpen] = useState(autoOpen);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [parsed, setParsed] = useState(null);
  const [source, setSource] = useState('');
  const [paste, setPaste] = useState('');
  const [showPaste, setShowPaste] = useState(false);
  const [pending, setPending] = useState(false);
  const input = useRef(null);
  const confirmBox = useRef(null);

  useEffect(() => { if (pending) confirmBox.current?.focus({ preventScroll: true }); }, [pending]);

  const reset = () => { setParsed(null); setSource(''); setError(''); setNotice(''); setPending(false); setPaste(''); };

  const readText = (text, label) => {
    const result = parseResumeText(text);
    if (importIsEmpty(result.resume)) throw new Error(READ_ERRORS.empty);
    setParsed(result);
    setSource(label);
  };

  const readFile = async file => {
    setBusy(true); setError(''); setNotice(''); setParsed(null); setPending(false);
    try {
      if (file.size > MAX_FILE_BYTES) throw new Error(READ_ERRORS.big);
      let text;
      if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
        text = await pdfToText(file);
        if (text.trim().length < 50) throw new Error(READ_ERRORS.scan);
      } else if (file.type.startsWith('text/') || /\.(txt|md)$/i.test(file.name)) {
        text = await file.text();
        if (text.trim().length < 30) throw new Error(READ_ERRORS.thin);
      } else throw new Error(READ_ERRORS.type);
      readText(text, file.name);
    } catch (err) {
      const known = Object.values(READ_ERRORS).includes(err?.message);
      setError(known ? err.message : 'That file could not be read. Try another PDF, or paste the text below.');
    } finally { setBusy(false); }
  };

  const readPaste = () => {
    setError(''); setNotice(''); setPending(false);
    try { readText(paste, ''); } catch (err) { setError(err.message); }
  };

  const downloadBackup = () => {
    try {
      const url = URL.createObjectURL(new Blob([createBackup(resume, template)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'ResumeAI-backup.json';
      document.body.appendChild(link);
      link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice('Backup downloaded. Keep it private: it contains your resume details.');
    } catch (err) { setError(err.message || 'A backup could not be created.'); }
  };

  const apply = () => {
    onApply(parsed.resume);
    setPending(false);
    setParsed(null);
    setSource('');
    setPaste('');
    setShowPaste(false);
    setOpen(false);
    setError('');
    setNotice('Imported into the editor. Check every field, then download the PDF.');
  };

  const request = () => { if (hasDraft) setPending(true); else apply(); };

  const found = parsed?.found;
  const filled = found ? ROWS.filter(([key]) => found[key]) : [];

  return <section className="importPanel" aria-label="Import an existing resume">
    <div className="importHead">
      <div>
        <h2>Already have a resume?</h2>
        <p>Import a PDF or paste the text. It is read here in this browser, then fills the fields below so you edit instead of retyping. Nothing is uploaded.</p>
      </div>
      {!open && <button className="btn btnGhost btnSm" onClick={() => { setOpen(true); setNotice(''); }}><FileUp size={15} /> Import a resume</button>}
    </div>
    {notice && <p className="importNotice" role="status">{notice}</p>}
    {open && !parsed && <>
      <div className="importActions">
        <button className="btn btnGhost btnSm" disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Reading your file…' : 'Choose a PDF or .txt'}</button>
        <button className="btn btnGhost btnSm" disabled={busy} onClick={() => setShowPaste(value => !value)}>{showPaste ? 'Hide the text box' : 'Paste the text'}</button>
        <input ref={input} hidden type="file" accept=".pdf,.txt,application/pdf,text/plain" aria-label="Choose a resume to import" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) readFile(file); }} />
      </div>
      {showPaste && <div className="importPaste">
        <label htmlFor="import-text">Resume text</label>
        <textarea id="import-text" rows={8} value={paste} onChange={event => setPaste(event.target.value)} placeholder="Select all the text in your resume and paste it here." />
        <button className="btn btnPrimary btnSm" disabled={paste.trim().length < 30} onClick={readPaste}>Read this text</button>
      </div>}
      {error && <p className="importError" role="alert">{error}</p>}
    </>}
    {parsed && <>
      <p className="importSource">{source ? `Read from ${source}` : 'Read from the text you pasted'} · check each field</p>
      <dl className="importFields">
        {filled.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{found[key]}</dd></div>)}
        <div><dt>Roles</dt><dd>{found.experience || 'None found'}</dd></div>
        <div><dt>Projects</dt><dd>{found.projects || 'None found'}</dd></div>
        <div><dt>Education</dt><dd>{found.education || 'None found'}</dd></div>
        <div><dt>Skills</dt><dd>{found.skills || 'None found'}</dd></div>
        <div><dt>Summary</dt><dd>{found.summary ? 'Found' : 'None found'}</dd></div>
        <div><dt>Certifications</dt><dd>{found.certifications || 'None found'}</dd></div>
      </dl>
      {parsed.warnings.length > 0 && <ul className="importWarnings" role="status">{parsed.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>}
      {parsed.other.length > 0 && <div className="importOther">
        <h3>Not imported</h3>
        <p>These sections do not have a field in the builder. Copy anything you need into the editor yourself.</p>
        <ul>{parsed.other.map(group => <li key={group.heading}>
          <details><summary>{group.heading} <span>{group.lines.length} {group.lines.length === 1 ? 'line' : 'lines'}</span></summary><pre>{group.text}</pre></details>
        </li>)}</ul>
      </div>}
      <div className="importActions">
        <button className="btn btnPrimary btnSm" onClick={request}>Use this in the builder</button>
        <button className="btn btnGhost btnSm" onClick={reset}>Choose something else</button>
      </div>
      {pending && <div className="importConfirm" ref={confirmBox} tabIndex={-1} role="group" aria-label="Confirm replacing the draft">
        <h3>Replace your current draft?</h3>
        <p>The import replaces what is in the editor now. Keep a copy first if you want to come back to it.</p>
        <div className="importActions">
          <button className="btn btnGhost btnSm" onClick={downloadBackup}>Download a backup first</button>
          <button className="btn btnGhost btnSm" onClick={() => setPending(false)}>Cancel</button>
          <button className="btn btnPrimary btnSm" onClick={apply}>Replace draft</button>
        </div>
      </div>}
      {error && <p className="importError" role="alert">{error}</p>}
    </>}
  </section>;
}
