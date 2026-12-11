import React from 'react';
import { FlaskConical, Plus, Trash2 } from 'lucide-react';
import { Button, Field, IconButton, Input, Select, Tabs, Textarea } from '../ui';
import KeyValueTable from './KeyValueTable';
import { CHECK_TYPES } from './requestModel';

// The middle of the workbench: what is sent. One sub-tab per part of a request.

const BODY_MODES = [
  { id: 'none', label: 'None' },
  { id: 'json', label: 'JSON' },
  { id: 'raw', label: 'Raw' },
  { id: 'urlencoded', label: 'URL-encoded' },
  { id: 'formdata', label: 'Form data' },
  { id: 'graphql', label: 'GraphQL' },
];

const count = (rows) => rows.filter((row) => row.enabled && row.key).length;

function AuthPanel({ auth, onChange }) {
  return (
    <div className="grid max-w-3xl grid-cols-1 gap-3 sm:grid-cols-[180px_minmax(0,1fr)]">
      <Field label="Type">
        <Select value={auth.type} onChange={(e) => onChange({ type: e.target.value })}>
          <option value="none">No auth</option>
          <option value="bearer">Bearer token</option>
          <option value="basic">Basic auth</option>
          <option value="apikey">API key</option>
        </Select>
      </Field>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {auth.type === 'none' && <p className="self-end pb-2 text-xs text-fq-muted">This request is sent without credentials.</p>}
        {auth.type === 'bearer' && (
          <Field label="Token" className="sm:col-span-2" hint="Sent as Authorization: Bearer <token>. Variables like {{token}} work.">
            <Input mono value={auth.token || ''} onChange={(e) => onChange({ token: e.target.value })} autoComplete="off" />
          </Field>
        )}
        {auth.type === 'basic' && (
          <>
            <Field label="Username"><Input value={auth.username || ''} onChange={(e) => onChange({ username: e.target.value })} autoComplete="off" /></Field>
            <Field label="Password"><Input type="password" value={auth.password || ''} onChange={(e) => onChange({ password: e.target.value })} autoComplete="new-password" /></Field>
          </>
        )}
        {auth.type === 'apikey' && (
          <>
            <Field label="Key name"><Input mono value={auth.key || ''} onChange={(e) => onChange({ key: e.target.value })} placeholder="X-API-Key" /></Field>
            <Field label="Value"><Input mono value={auth.value || ''} onChange={(e) => onChange({ value: e.target.value })} autoComplete="off" /></Field>
            <Field label="Send in">
              <Select value={auth.add_to} onChange={(e) => onChange({ add_to: e.target.value })}>
                <option value="header">Header</option>
                <option value="query">Query string</option>
              </Select>
            </Field>
          </>
        )}
      </div>
    </div>
  );
}

function BodyPanel({ body, onChange }) {
  const formatJson = () => {
    try { onChange({ raw: JSON.stringify(JSON.parse(body.raw || ''), null, 2) }); } catch { /* not valid JSON yet: leave it */ }
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
        {BODY_MODES.map((mode) => (
          <label key={mode.id} className="flex cursor-pointer items-center gap-1.5 text-fq-soft">
            <input type="radio" name="body-mode" checked={body.mode === mode.id} onChange={() => onChange({ mode: mode.id })} className="accent-[var(--fq-action)]" />
            {mode.label}
          </label>
        ))}
        {body.mode === 'json' && <Button size="sm" variant="ghost" onClick={formatJson} className="ml-auto">Format</Button>}
      </div>
      {body.mode === 'none' && <p className="text-xs text-fq-muted">This request has no body.</p>}
      {body.mode === 'json' && (
        <Textarea mono aria-label="JSON body" value={body.raw || ''} onChange={(e) => onChange({ raw: e.target.value })} placeholder={'{\n  "key": "value"\n}'} spellCheck={false} className="min-h-[120px] flex-1 resize-none" />
      )}
      {body.mode === 'raw' && (
        <>
          <Input mono aria-label="Content type" value={body.content_type || ''} onChange={(e) => onChange({ content_type: e.target.value })} placeholder="Content-Type, for example text/plain" className="max-w-sm" />
          <Textarea mono aria-label="Raw body" value={body.raw || ''} onChange={(e) => onChange({ raw: e.target.value })} spellCheck={false} className="min-h-[100px] flex-1 resize-none" />
        </>
      )}
      {body.mode === 'urlencoded' && <KeyValueTable label="URL-encoded fields" rows={body.urlencoded} onChange={(rows) => onChange({ urlencoded: rows })} />}
      {body.mode === 'formdata' && <KeyValueTable label="Form fields" rows={body.formdata} onChange={(rows) => onChange({ formdata: rows })} />}
      {body.mode === 'graphql' && (
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-2.5 md:grid-cols-2">
          <Textarea mono aria-label="GraphQL query" value={body.graphql_query || ''} onChange={(e) => onChange({ graphql_query: e.target.value })} placeholder={'query {\n  viewer { id }\n}'} spellCheck={false} className="min-h-[120px] resize-none" />
          <Textarea mono aria-label="GraphQL variables" value={body.graphql_variables || ''} onChange={(e) => onChange({ graphql_variables: e.target.value })} placeholder={'{ "id": 1 }'} spellCheck={false} className="min-h-[120px] resize-none" />
        </div>
      )}
    </div>
  );
}

function ChecksPanel({ tests, onChange, onSuggest, suggesting, canSuggest, onFullSuite }) {
  const update = (index, patch) => onChange(tests.map((test, i) => (i === index ? { ...test, ...patch } : test)));
  const add = () => onChange([...tests, { type: 'status_equals', target: '', value: '200', enabled: true }]);
  return (
    <div className="flex flex-col gap-2">
      {tests.length === 0 && <p className="text-xs text-fq-muted">Checks run against the response each time you send. Add one to see it under “Test results”.</p>}
      {tests.map((test, i) => {
        const kind = CHECK_TYPES.find((item) => item.id === test.type) || CHECK_TYPES[0];
        return (
          <div key={i} className="grid grid-cols-[16px_190px_minmax(0,1fr)_minmax(0,1fr)_26px] items-center gap-2">
            <input type="checkbox" checked={test.enabled} onChange={(e) => update(i, { enabled: e.target.checked })} aria-label={`Use check ${i + 1}`} className="h-3.5 w-3.5 accent-[var(--fq-action)]" />
            <Select aria-label={`Check ${i + 1} type`} value={test.type} onChange={(e) => update(i, { type: e.target.value })}>
              {CHECK_TYPES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </Select>
            {kind.target
              ? <Input mono aria-label={`Check ${i + 1} target`} value={test.target} onChange={(e) => update(i, { target: e.target.value })} placeholder={kind.target} />
              : <span className="text-xs text-fq-muted">the response</span>}
            <Input mono aria-label={`Check ${i + 1} expected value`} value={test.value} onChange={(e) => update(i, { value: e.target.value })} placeholder={kind.value} />
            <IconButton label={`Remove check ${i + 1}`} size="sm" onClick={() => onChange(tests.filter((_, index) => index !== i))}><Trash2 size={13} /></IconButton>
          </div>
        );
      })}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={add}><Plus size={13} aria-hidden="true" />Add check</Button>
        <Button size="sm" variant="outline" onClick={onSuggest} disabled={suggesting || !canSuggest}
          title={canSuggest ? 'Draft checks from the last response' : 'Send the request first'}>
          <FlaskConical size={13} aria-hidden="true" />{suggesting ? 'Drafting…' : 'Suggest from response'}
        </Button>
        <button type="button" onClick={onFullSuite} className="text-xs text-fq-link hover:underline">Generate a full test suite in API Testing</button>
      </div>
      <p className="text-xs text-fq-muted">
        Suggestions use the last response: its status, timing, header names and field names with short values. Request headers and credentials are not sent.
      </p>
    </div>
  );
}

function SettingsPanel({ def, onChange }) {
  return (
    <div className="flex max-w-md flex-col gap-3">
      <Field label="Timeout (seconds)" hint="At most 60.">
        <Input type="number" min={1} max={60} value={def.timeout} onChange={(e) => onChange({ timeout: Math.min(60, Math.max(1, Number(e.target.value) || 1)) })} className="w-28" />
      </Field>
      <label className="flex items-center gap-2 text-fq-soft">
        <input type="checkbox" checked={def.follow_redirects} onChange={(e) => onChange({ follow_redirects: e.target.checked })} className="h-3.5 w-3.5 accent-[var(--fq-action)]" />
        Follow redirects
      </label>
      <label className="flex items-center gap-2 text-fq-soft">
        <input type="checkbox" checked={def.verify_ssl} onChange={(e) => onChange({ verify_ssl: e.target.checked })} className="h-3.5 w-3.5 accent-[var(--fq-action)]" />
        Verify the TLS certificate
      </label>
    </div>
  );
}

export default function RequestEditor({ def, tab, onTab, onChange, onAuth, onBody, onSuggestChecks, suggesting, canSuggest, onFullSuite }) {
  const tabs = [
    { id: 'params', label: 'Params', count: count(def.params) || undefined },
    { id: 'auth', label: def.auth.type === 'none' ? 'Authorization' : 'Authorization ●' },
    { id: 'headers', label: 'Headers', count: count(def.headers) || undefined },
    { id: 'body', label: def.body.mode === 'none' ? 'Body' : 'Body ●' },
    { id: 'tests', label: 'Checks', count: def.tests.length || undefined },
    { id: 'settings', label: 'Settings' },
  ];
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Tabs label="Request parts" tabs={tabs} value={tab} onChange={onTab} className="px-3" />
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3">
        {tab === 'params' && <KeyValueTable label="Query parameters" rows={def.params} onChange={(rows) => onChange({ params: rows })} />}
        {tab === 'auth' && <AuthPanel auth={def.auth} onChange={onAuth} />}
        {tab === 'headers' && <KeyValueTable label="Headers" keyLabel="Header" rows={def.headers} onChange={(rows) => onChange({ headers: rows })} />}
        {tab === 'body' && <BodyPanel body={def.body} onChange={onBody} />}
        {tab === 'tests' && <ChecksPanel tests={def.tests} onChange={(tests) => onChange({ tests })} onSuggest={onSuggestChecks} suggesting={suggesting} canSuggest={canSuggest} onFullSuite={onFullSuite} />}
        {tab === 'settings' && <SettingsPanel def={def} onChange={onChange} />}
      </div>
    </div>
  );
}
