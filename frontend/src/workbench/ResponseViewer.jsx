import React, { useMemo, useState } from 'react';
import { Copy } from 'lucide-react';
import { Badge, Button, Table, TD, TH, THead, TR, Tabs, cx } from '../ui';
import { CHECK_TYPES, formatBytes } from './requestModel';

// The lower half of the workbench: what came back.

function statusTone(status) {
  if (!status) return 'text-fq-fail';
  if (status < 300) return 'text-fq-pass';
  if (status < 400) return 'text-fq-info';
  if (status < 500) return 'text-fq-warn';
  return 'text-fq-fail';
}

function pretty(body) {
  try { return JSON.stringify(JSON.parse(body), null, 2); } catch { return body; }
}

function PairTable({ rows, empty }) {
  if (!rows?.length) return <p className="text-xs text-fq-muted">{empty}</p>;
  return (
    <Table>
      <THead><tr><TH className="w-[32%]">Name</TH><TH>Value</TH></tr></THead>
      <tbody>
        {rows.map((row, i) => (
          <TR key={i}><TD mono>{row.key}</TD><TD mono className="break-all text-fq-soft">{row.value}</TD></TR>
        ))}
      </tbody>
    </Table>
  );
}

export default function ResponseViewer({ response, results, sending, tab, onTab, onCopy }) {
  const [view, setView] = useState('pretty');
  const text = useMemo(() => {
    if (!response?.is_text) return '';
    return view === 'pretty' ? pretty(response.body || '') : response.body || '';
  }, [response, view]);

  if (sending) {
    return <div className="flex flex-1 items-center justify-center text-fq-muted" aria-busy="true">Sending…</div>;
  }
  if (!response) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-1 px-6 text-center">
        <p className="text-fq-soft">Send the request to see the response here.</p>
        <p className="text-xs text-fq-muted">Ctrl + Enter sends from anywhere in the request.</p>
      </div>
    );
  }
  if (!response.ok) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
        <Badge tone="fail">The request could not be sent</Badge>
        <p className="max-w-xl break-words font-fq-mono text-xs text-fq-soft">{response.error}</p>
      </div>
    );
  }

  const passed = results.filter((item) => item.passed).length;
  const tabs = [
    { id: 'body', label: 'Body' },
    { id: 'headers', label: 'Headers', count: response.headers?.length || 0 },
    { id: 'cookies', label: 'Cookies', count: response.cookies?.length || 0 },
    { id: 'tests', label: results.length ? `Test results (${passed}/${results.length})` : 'Test results' },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-end justify-between gap-x-4 border-b border-fq-line px-3">
        <Tabs label="Response parts" tabs={tabs} value={tab} onChange={onTab} className="border-b-0" />
        <div className="flex items-center gap-4 py-2 font-fq-mono text-xs text-fq-muted" aria-label="Response summary">
          <span className={cx('font-medium', statusTone(response.status))}>{response.status} {response.status_text}</span>
          <span>{Math.round(response.time_ms)} ms</span>
          <span>{formatBytes(response.size_bytes)}</span>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-auto p-3">
        {tab === 'body' && (
          <>
            <div className="mb-2 flex items-center gap-2">
              <div role="group" aria-label="Body view" className="inline-flex rounded border border-fq-line-strong p-0.5 text-xs">
                {['pretty', 'raw'].map((mode) => (
                  <button key={mode} type="button" aria-pressed={view === mode} onClick={() => setView(mode)}
                    className={cx('h-6 rounded-[3px] px-2.5 capitalize focus-visible:outline-2 focus-visible:outline-fq-focus', view === mode ? 'bg-fq-selected text-fq-text' : 'text-fq-muted hover:text-fq-text')}>
                    {mode}
                  </button>
                ))}
              </div>
              {response.is_text && <Button size="sm" variant="ghost" onClick={() => onCopy(text)}><Copy size={13} aria-hidden="true" />Copy</Button>}
              {response.truncated && <Badge tone="warn">Only the first 5 MB is shown</Badge>}
            </div>
            {response.is_text
              ? <pre className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-words rounded border border-fq-line bg-fq-panel p-3 font-fq-mono text-[12.5px] leading-relaxed text-fq-text">{text || '(empty body)'}</pre>
              : <p className="text-xs text-fq-muted">This response is binary ({formatBytes(response.size_bytes)}) and cannot be shown as text.</p>}
          </>
        )}
        {tab === 'headers' && <PairTable rows={response.headers} empty="The response has no headers." />}
        {tab === 'cookies' && <PairTable rows={response.cookies} empty="The response set no cookies." />}
        {tab === 'tests' && (
          results.length === 0
            ? <p className="text-xs text-fq-muted">This request has no checks. Add some under “Checks” and send again.</p>
            : (
              <Table>
                <THead><tr><TH>Check</TH><TH>Expected</TH><TH>Actual</TH><TH className="w-[110px]">Result</TH></tr></THead>
                <tbody>
                  {results.map((item, i) => (
                    <TR key={i} tone={item.passed ? undefined : 'fail'}>
                      <TD>{CHECK_TYPES.find((kind) => kind.id === item.type)?.label || item.type}{item.target ? <span className="ml-1.5 font-fq-mono text-fq-muted">{item.target}</span> : null}</TD>
                      <TD mono>{item.value}</TD>
                      <TD mono className="break-all">{item.actual}</TD>
                      <TD><Badge tone={item.passed ? 'pass' : 'fail'}>{item.passed ? 'Passed' : 'Failed'}</Badge></TD>
                    </TR>
                  ))}
                </tbody>
              </Table>
            )
        )}
      </div>
    </div>
  );
}
