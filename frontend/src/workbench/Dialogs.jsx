import React, { useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Badge, Button, Field, IconButton, Input, MethodTag, Modal, Select, Table, TD, TH, THead, TR, Tabs, Textarea, cx } from '../ui';
import KeyValueTable from './KeyValueTable';
import { CODE_GENERATORS, api, emptyKV } from './requestModel';

// The workbench's dialogs: save, environments, import, code, collection run.

export function SaveDialog({ collections, defaultName, onClose, onSave }) {
  const [name, setName] = useState(defaultName);
  const [collectionId, setCollectionId] = useState(collections[0]?.id || 'new');
  const [newName, setNewName] = useState('My collection');
  const [busy, setBusy] = useState(false);
  const isNew = collectionId === 'new';

  const submit = async (e) => {
    e.preventDefault();
    if (!name.trim() || (isNew && !newName.trim())) return;
    setBusy(true);
    await onSave({ name: name.trim(), collectionId: isNew ? null : collectionId, newCollectionName: newName.trim() });
    setBusy(false);
  };

  return (
    <Modal open onClose={onClose} title="Save request"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button variant="primary" type="submit" form="save-request" disabled={busy}>Save</Button></>}>
      <form id="save-request" onSubmit={submit} className="flex flex-col gap-3">
        <Field label="Request name"><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={200} /></Field>
        <Field label="Collection">
          <Select value={collectionId} onChange={(e) => setCollectionId(e.target.value)}>
            {collections.map((col) => <option key={col.id} value={col.id}>{col.name}</option>)}
            <option value="new">New collection…</option>
          </Select>
        </Field>
        {isNew && <Field label="New collection name"><Input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={200} /></Field>}
      </form>
    </Modal>
  );
}

export function EnvironmentsDialog({ environments, onClose, onChanged, notify }) {
  const [envs, setEnvs] = useState(() => environments.map((env) => ({ ...env, variables: env.variables.length ? env.variables : [emptyKV()] })));
  const [selectedId, setSelectedId] = useState(environments.find((env) => env.is_active)?.id || environments[0]?.id || null);
  const selected = envs.find((env) => env.id === selectedId);
  const saveTimer = useRef(null);
  const pending = useRef({});      // environment id → changes not yet saved

  const flush = async () => {
    clearTimeout(saveTimer.current);
    const batch = pending.current;
    pending.current = {};
    for (const [id, changes] of Object.entries(batch)) {
      const body = { ...changes };
      if (body.variables) body.variables = body.variables.filter((row) => row.key || row.value);
      try { await api.put(`/rb/environments/${id}`, body); } catch (e) { notify(`Could not save the environment: ${e.message}`, false); }
    }
    if (Object.keys(batch).length) onChanged();
  };

  // Edits are saved a moment after typing stops, and at once when the dialog closes.
  const patch = (id, changes) => {
    setEnvs((list) => list.map((env) => (env.id === id ? { ...env, ...changes } : env)));
    pending.current[id] = { ...pending.current[id], ...changes };
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(flush, 500);
  };
  const close = async () => { await flush(); onClose(); };

  const add = async () => {
    try {
      const created = await api.post('/rb/environments', { name: 'New environment', variables: [] });
      setEnvs((list) => [...list, { ...created, variables: [emptyKV()] }]);
      setSelectedId(created.id);
      onChanged();
    } catch (e) { notify(`Could not add an environment: ${e.message}`, false); }
  };

  const remove = async (env) => {
    if (!window.confirm(`Delete the environment "${env.name}"?`)) return;
    try {
      delete pending.current[env.id];
      await api.del(`/rb/environments/${env.id}`);
      const rest = envs.filter((item) => item.id !== env.id);
      setEnvs(rest);
      setSelectedId(rest[0]?.id || null);
      onChanged();
    } catch (e) { notify(`Could not delete the environment: ${e.message}`, false); }
  };

  return (
    <Modal open onClose={close} title="Environments" width="max-w-3xl" footer={<Button variant="primary" onClick={close}>Done</Button>}>
      <div className="flex min-h-[300px] flex-col gap-4 sm:flex-row">
        <div className="flex shrink-0 flex-col gap-1 sm:w-48">
          {envs.map((env) => (
            <button key={env.id} type="button" onClick={() => setSelectedId(env.id)}
              className={cx('flex h-7 items-center rounded px-2 text-left text-[12.5px] focus-visible:outline-2 focus-visible:outline-fq-focus', env.id === selectedId ? 'bg-fq-selected' : 'text-fq-soft hover:bg-fq-raised')}>
              <span className="truncate">{env.name}</span>
            </button>
          ))}
          <Button size="sm" variant="outline" onClick={add} className="mt-1 self-start"><Plus size={13} aria-hidden="true" />New environment</Button>
        </div>
        <div className="min-w-0 flex-1">
          {!selected && <p className="text-xs leading-relaxed text-fq-muted">An environment is a named set of variables, such as a base URL and a token for staging. Write {'{{name}}'} in a request and the value of the chosen environment is filled in when you send.</p>}
          {selected && (
            <div className="flex flex-col gap-3">
              <div className="flex items-end gap-2">
                <Field label="Name" className="flex-1"><Input value={selected.name} onChange={(e) => patch(selected.id, { name: e.target.value })} maxLength={200} /></Field>
                <IconButton label={`Delete ${selected.name}`} onClick={() => remove(selected)}><Trash2 size={15} /></IconButton>
              </div>
              <KeyValueTable label="Variables" keyLabel="Variable" rows={selected.variables} onChange={(rows) => patch(selected.id, { variables: rows })} />
              <p className="text-xs text-fq-muted">Values are stored encrypted. Use a variable as {'{{name}}'} in the URL, headers, authorization or body.</p>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

const IMPORT_TABS = [
  { id: 'curl', label: 'cURL command' },
  { id: 'postman', label: 'Postman collection' },
];

export function ImportDialog({ onClose, onCurl, onPostman, notify }) {
  const [mode, setMode] = useState('curl');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const readFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setText(String(reader.result || ''));
    reader.readAsText(file);
  };

  const run = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try {
      if (mode === 'curl') onCurl(await api.post('/rb/import/curl', { curl: text }));
      else onPostman(await api.post('/rb/import/postman', { collection_json: text }));
    } catch (e) {
      notify(mode === 'curl' ? 'That cURL command could not be read.' : 'That file is not a Postman collection.', false);
      console.error(e);
    } finally { setBusy(false); }
  };

  return (
    <Modal open onClose={onClose} title="Import" width="max-w-2xl"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={run} disabled={busy || !text.trim()}>Import</Button></>}>
      <Tabs label="What to import" tabs={IMPORT_TABS} value={mode} onChange={(id) => { setMode(id); setText(''); }} />
      <div className="mt-3 flex flex-col gap-2">
        {mode === 'postman' && <input type="file" accept=".json,application/json" onChange={readFile} aria-label="Postman collection file" className="text-xs text-fq-muted file:mr-2 file:h-[26px] file:rounded file:border file:border-fq-line-strong file:bg-fq-raised file:px-2.5 file:text-xs file:text-fq-text" />}
        <Textarea mono rows={10} spellCheck={false} value={text} onChange={(e) => setText(e.target.value)}
          aria-label={mode === 'curl' ? 'cURL command' : 'Postman collection JSON'}
          placeholder={mode === 'curl' ? "curl -X POST 'https://api.example.com/users' -H 'Content-Type: application/json' -d '{\"name\":\"Ada\"}'" : 'Choose a file above, or paste the collection JSON (v2.0 or v2.1) here.'} />
        <p className="text-xs text-fq-muted">{mode === 'curl' ? 'The command opens as a new request tab.' : 'The collection is added to your sidebar with all its requests.'}</p>
      </div>
    </Modal>
  );
}

export function CodeDialog({ definition, onClose, onCopy }) {
  const languages = Object.keys(CODE_GENERATORS);
  const [language, setLanguage] = useState(languages[0]);
  let code;
  try { code = CODE_GENERATORS[language](definition); } catch (e) { code = `Could not generate code: ${e.message}`; }
  return (
    <Modal open onClose={onClose} title="Code for this request" width="max-w-3xl"
      footer={<><Button variant="outline" onClick={onClose}>Close</Button><Button variant="primary" onClick={() => onCopy(code)}>Copy</Button></>}>
      <Field label="Language" className="max-w-xs">
        <Select value={language} onChange={(e) => setLanguage(e.target.value)}>
          {languages.map((name) => <option key={name} value={name}>{name}</option>)}
        </Select>
      </Field>
      <pre className="mt-3 max-h-[50vh] overflow-auto whitespace-pre-wrap break-words rounded border border-fq-line bg-fq-app p-3 font-fq-mono text-[12.5px] leading-relaxed">{code}</pre>
      <p className="mt-2 text-xs text-fq-muted">Variables from the chosen environment are already filled in, so this code contains your real credentials.</p>
    </Modal>
  );
}

export function RunReportDialog({ report, onClose }) {
  const passed = report.items.filter((item) => item.passed).length;
  return (
    <Modal open onClose={onClose} title={`Run: ${report.name}`} width="max-w-3xl" footer={<Button variant="primary" onClick={onClose}>Close</Button>}>
      <p className="mb-3 text-fq-soft" aria-live="polite">
        {report.done ? `${passed} of ${report.items.length} requests passed.` : `Running… ${report.items.length} of ${report.total} done.`}
      </p>
      <Table>
        <THead><tr><TH>Request</TH><TH className="w-[90px]">Status</TH><TH align="right" className="w-[90px]">Time</TH><TH className="w-[110px]">Result</TH></tr></THead>
        <tbody>
          {report.items.map((item, i) => (
            <TR key={i} tone={item.passed ? undefined : 'fail'}>
              <TD><MethodTag method={item.method} className="mr-2" />{item.name}
                {item.assertions.filter((check) => !check.passed).map((check, n) => (
                  <div key={n} className="mt-0.5 font-fq-mono text-[11.5px] text-fq-fail">{check.type}: expected {check.value}, got {check.actual}</div>
                ))}
                {!item.result.ok && <div className="mt-0.5 font-fq-mono text-[11.5px] text-fq-fail">{item.result.error}</div>}
              </TD>
              <TD mono>{item.result.status || '—'}</TD>
              <TD mono align="right">{Math.round(item.result.time_ms || 0)} ms</TD>
              <TD><Badge tone={item.passed ? 'pass' : 'fail'}>{item.passed ? 'Passed' : 'Failed'}</Badge></TD>
            </TR>
          ))}
        </tbody>
      </Table>
    </Modal>
  );
}
