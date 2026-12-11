import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { BookOpen, Code2, FlaskConical, Plus, Save, Send, Settings2, X } from 'lucide-react';
import { Badge, Button, IconButton, MethodTag, Select, cx } from '../ui';
import { useShellSidebar } from '../shell/ShellContext';
import RequestEditor from './RequestEditor';
import ResponseViewer from './ResponseViewer';
import SidebarPanel from './SidebarPanel';
import { CodeDialog, EnvironmentsDialog, ImportDialog, RunReportDialog, SaveDialog } from './Dialogs';
import { METHODS, api, applyEnvironment, evaluateAssertions, newDefinition, normalizeDefinition } from './requestModel';

/**
 * The workbench (/workbench): build a request, send it, read the response.
 *
 * Several requests can be open at once, each in its own tab with its own
 * response. Collections and history sit in the shell's sidebar. Requests are
 * sent by the server (see backend/request_builder.py), so only public
 * addresses can be reached from the cloud app.
 */

let nextTabId = 1;
const newTab = (overrides = {}) => ({
  id: nextTabId++,
  name: 'Untitled request',
  def: newDefinition(),
  requestId: null,       // the saved request this tab edits, if any
  dirty: false,
  response: null,
  results: [],
  sending: false,
  suggesting: false,
  requestTab: 'params',
  responseTab: 'body',
  ...overrides,
});

const METHOD_TEXT = {
  GET: 'text-fq-pass', POST: 'text-fq-warn', PUT: 'text-fq-put', PATCH: 'text-fq-shield', DELETE: 'text-fq-fail',
};

export default function WorkbenchApp() {
  const navigate = useNavigate();
  const sidebarElement = useShellSidebar();

  const [collections, setCollections] = useState([]);
  const [environments, setEnvironments] = useState([]);
  const [history, setHistory] = useState([]);
  const [tabs, setTabs] = useState(() => [newTab()]);
  const [activeId, setActiveId] = useState(() => tabs[0].id);
  const [dialog, setDialog] = useState(null);          // 'save' | 'environments' | 'import' | 'code'
  const [runReport, setRunReport] = useState(null);
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  const active = tabs.find((tab) => tab.id === activeId) || tabs[0];
  const activeEnv = environments.find((env) => env.is_active);

  const notify = useCallback((message, ok = true) => {
    setToast({ message, ok });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3000);
  }, []);

  const copy = useCallback((text) => {
    navigator.clipboard.writeText(text).then(() => notify('Copied'), () => notify('Could not copy', false));
  }, [notify]);

  const loadCollections = useCallback(() => api.get('/rb/collections').then(setCollections), []);
  const loadEnvironments = useCallback(() => api.get('/rb/environments').then(setEnvironments), []);
  const loadHistory = useCallback(() => api.get('/rb/history?limit=100').then(setHistory), []);

  useEffect(() => {
    Promise.all([loadCollections(), loadEnvironments(), loadHistory()])
      .catch(() => notify('Your collections could not be loaded. Check your connection and reload.', false));
  }, [loadCollections, loadEnvironments, loadHistory, notify]);

  // ── Tabs ──
  const patchTab = useCallback((id, changes) => {
    setTabs((list) => list.map((tab) => (tab.id === id ? { ...tab, ...(typeof changes === 'function' ? changes(tab) : changes) } : tab)));
  }, []);
  const patchDef = (changes) => patchTab(active.id, (tab) => ({ def: { ...tab.def, ...changes }, dirty: true }));
  const patchAuth = (changes) => patchTab(active.id, (tab) => ({ def: { ...tab.def, auth: { ...tab.def.auth, ...changes } }, dirty: true }));
  const patchBody = (changes) => patchTab(active.id, (tab) => ({ def: { ...tab.def, body: { ...tab.def.body, ...changes } }, dirty: true }));

  const openTab = (tab) => {
    setTabs((list) => {
      // An untouched blank tab is reused, so opening things does not pile up empties.
      const blank = list.length === 1 && !list[0].dirty && !list[0].requestId && !list[0].def.url && !list[0].response;
      return blank ? [tab] : [...list, tab];
    });
    setActiveId(tab.id);
  };

  const closeTab = (id) => {
    const tab = tabs.find((item) => item.id === id);
    if (tab?.dirty && !window.confirm(`Close "${tab.name}" without saving your changes?`)) return;
    const index = tabs.findIndex((item) => item.id === id);
    const rest = tabs.filter((item) => item.id !== id);
    if (rest.length === 0) {
      const fresh = newTab();
      setTabs([fresh]);
      setActiveId(fresh.id);
      return;
    }
    setTabs(rest);
    if (id === activeId) setActiveId(rest[Math.min(index, rest.length - 1)].id);
  };

  const openSaved = (_collection, request) => {
    const existing = tabs.find((tab) => tab.requestId === request.id);
    if (existing) { setActiveId(existing.id); return; }
    openTab(newTab({ name: request.name, def: normalizeDefinition(request.definition), requestId: request.id }));
  };

  const openHistory = (entry) => {
    openTab(newTab({ name: `${entry.method} ${entry.url.replace(/^https?:\/\//, '').slice(0, 40)}`, def: normalizeDefinition(entry.definition), dirty: true }));
  };

  // ── Send ──
  const send = async () => {
    const tab = active;
    if (tab.sending) return;
    if (!tab.def.url.trim()) { notify('Enter a URL first.', false); return; }
    patchTab(tab.id, { sending: true });
    let response;
    try {
      response = await api.post('/rb/send', { request: applyEnvironment(tab.def, activeEnv?.variables), save_history: true });
    } catch (e) {
      response = { ok: false, error: e.message, time_ms: 0 };
    }
    const results = response.ok ? evaluateAssertions(tab.def.tests, response) : [];
    patchTab(tab.id, {
      sending: false, response, results,
      responseTab: results.some((item) => !item.passed) ? 'tests' : tab.responseTab,
    });
    loadHistory().catch(() => {});
  };

  // ── Save ──
  const save = async () => {
    if (!active.requestId) { setDialog('save'); return; }
    try {
      await api.put(`/rb/requests/${active.requestId}`, { name: active.name, definition: active.def });
      patchTab(active.id, { dirty: false });
      notify('Saved');
      loadCollections();
    } catch (e) { notify(`Could not save: ${e.message}`, false); }
  };

  const saveAs = async ({ name, collectionId, newCollectionName }) => {
    try {
      const targetId = collectionId || (await api.post('/rb/collections', { name: newCollectionName })).id;
      const saved = await api.post(`/rb/collections/${targetId}/requests`, { name, definition: active.def });
      patchTab(active.id, { name, requestId: saved.id, dirty: false });
      setDialog(null);
      notify('Saved to the collection');
      loadCollections();
    } catch (e) { notify(`Could not save: ${e.message}`, false); }
  };

  // ── Sidebar actions ──
  const actions = {
    openSaved,
    openHistory,
    showImport: () => setDialog('import'),
    createCollection: async (name) => {
      try { await api.post('/rb/collections', { name }); await loadCollections(); } catch (e) { notify(`Could not add the collection: ${e.message}`, false); }
    },
    deleteCollection: async (collection) => {
      if (!window.confirm(`Delete "${collection.name}" and its ${collection.requests.length} requests?`)) return;
      try {
        await api.del(`/rb/collections/${collection.id}`);
        const gone = new Set(collection.requests.map((request) => request.id));
        setTabs((list) => list.map((tab) => (gone.has(tab.requestId) ? { ...tab, requestId: null, dirty: true } : tab)));
        await loadCollections();
      } catch (e) { notify(`Could not delete the collection: ${e.message}`, false); }
    },
    deleteRequest: async (request) => {
      if (!window.confirm(`Delete "${request.name}"?`)) return;
      try {
        await api.del(`/rb/requests/${request.id}`);
        setTabs((list) => list.map((tab) => (tab.requestId === request.id ? { ...tab, requestId: null, dirty: true } : tab)));
        await loadCollections();
      } catch (e) { notify(`Could not delete the request: ${e.message}`, false); }
    },
    clearHistory: async () => {
      if (!window.confirm('Clear your request history?')) return;
      try { await api.del('/rb/history'); setHistory([]); } catch (e) { notify(`Could not clear the history: ${e.message}`, false); }
    },
    exportCollection: async (collection) => {
      try {
        const data = await api.get(`/rb/collections/${collection.id}/export`);
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
        link.download = `${collection.name.replace(/[^\w-]+/g, '_')}.postman_collection.json`;
        link.click();
        URL.revokeObjectURL(link.href);
      } catch (e) { notify(`Could not export: ${e.message}`, false); }
    },
    runCollection: async (collection) => {
      if (!collection.requests.length) { notify('This collection is empty.', false); return; }
      const items = [];
      setRunReport({ name: collection.name, total: collection.requests.length, items, done: false });
      for (const request of collection.requests) {
        const def = normalizeDefinition(request.definition);
        const resolved = applyEnvironment(def, activeEnv?.variables);
        let result;
        try { result = await api.post('/rb/send', { request: resolved, save_history: false }); } catch (e) { result = { ok: false, error: e.message, time_ms: 0 }; }
        const assertions = result.ok ? evaluateAssertions(def.tests, result) : [];
        // With no checks of its own, a request passes when it answers below 400.
        const passed = result.ok && (assertions.length ? assertions.every((check) => check.passed) : result.status < 400);
        items.push({ name: request.name, method: def.method, result, assertions, passed });
        setRunReport({ name: collection.name, total: collection.requests.length, items: [...items], done: false });
      }
      setRunReport({ name: collection.name, total: collection.requests.length, items: [...items], done: true });
    },
  };

  const chooseEnvironment = async (id) => {
    try {
      if (id) await api.put(`/rb/environments/${id}`, { is_active: true });
      else if (activeEnv) await api.put(`/rb/environments/${activeEnv.id}`, { is_active: false });
      await loadEnvironments();
    } catch (e) { notify(`Could not switch environment: ${e.message}`, false); }
  };

  // Draft checks from the response this request last returned. The server
  // only offers checks that hold for that response, so they start out green.
  const suggestChecks = async () => {
    const tab = active;
    if (tab.suggesting) return;
    if (!tab.response?.ok) { notify('Send the request first. Checks are drafted from its response.', false); return; }
    patchTab(tab.id, { suggesting: true });
    try {
      const { checks, source } = await api.post('/rb/suggest-checks', {
        method: tab.def.method,
        url: applyEnvironment(tab.def, activeEnv?.variables).url,
        status: tab.response.status,
        time_ms: tab.response.time_ms,
        headers: tab.response.headers || [],
        body: tab.response.is_text ? tab.response.body : null,
        existing: tab.def.tests,
      });
      if (!checks.length) {
        patchTab(tab.id, { suggesting: false, requestTab: 'tests' });
        notify('Nothing new to add: the checks you have already cover this response.');
        return;
      }
      patchTab(tab.id, (current) => {
        const tests = [...current.def.tests, ...checks];
        return {
          suggesting: false, dirty: true, requestTab: 'tests',
          def: { ...current.def, tests },
          results: current.response?.ok ? evaluateAssertions(tests, current.response) : current.results,
        };
      });
      notify(`Added ${checks.length} check${checks.length === 1 ? '' : 's'}${source === 'ai' ? ', chosen by AI' : ''}. Review them before saving.`);
    } catch (e) {
      patchTab(tab.id, { suggesting: false });
      notify(`Could not draft checks: ${e.message.slice(0, 120)}`, false);
    }
  };

  // Hand the request to the AI test generator, which works from a URL, a
  // method and a sample JSON body and writes a whole suite.
  const generateTests = () => {
    const resolved = applyEnvironment(active.def, activeEnv?.variables);
    if (!resolved.url.trim()) { notify('Enter a URL first.', false); return; }
    navigate('/functional', { state: { prefill: { apiUrl: resolved.url, httpMethod: resolved.method, sampleData: resolved.body.mode === 'json' ? resolved.body.raw : '' } } });
  };

  const onKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); send(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
  };

  return (
    <div className="flex h-[var(--fq-page-h)] flex-col bg-fq-app font-fq text-[13px] text-fq-text" onKeyDown={onKeyDown}>
      {sidebarElement && createPortal(
        <SidebarPanel collections={collections} history={history} activeRequestId={active.requestId} actions={actions} />,
        sidebarElement,
      )}

      {/* Open requests */}
      <div className="flex h-[34px] shrink-0 items-stretch border-b border-fq-line">
        <div role="tablist" aria-label="Open requests" className="flex min-w-0 items-stretch overflow-x-auto">
          {tabs.map((tab) => {
            const selected = tab.id === active.id;
            return (
              <div key={tab.id} className={cx('group flex shrink-0 items-center border-r border-fq-line', selected ? 'bg-fq-panel shadow-[inset_0_2px_0_var(--fq-focus)]' : 'text-fq-muted hover:text-fq-text')}>
                <button type="button" role="tab" aria-selected={selected} onClick={() => setActiveId(tab.id)}
                  className="flex h-full max-w-[220px] items-center gap-2 pl-3 pr-1.5 text-[12.5px] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-fq-focus">
                  <MethodTag method={tab.def.method} className="text-[10.5px]" />
                  <span className="truncate">{tab.name}</span>
                  {tab.dirty && <span role="img" aria-label="Unsaved changes" className="h-1.5 w-1.5 shrink-0 rounded-full bg-fq-warn" />}
                </button>
                <button type="button" aria-label={`Close ${tab.name}`} onClick={() => closeTab(tab.id)}
                  className={cx('mr-1.5 flex h-5 w-5 items-center justify-center rounded text-fq-muted hover:bg-fq-raised hover:text-fq-text focus-visible:outline-2 focus-visible:outline-fq-focus', selected ? '' : 'opacity-0 focus-visible:opacity-100 group-hover:opacity-100')}>
                  <X size={12} aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
        <IconButton label="New request" onClick={() => { const tab = newTab(); setTabs((list) => [...list, tab]); setActiveId(tab.id); }} className="mx-1 self-center" size="sm"><Plus size={14} /></IconButton>
        <div className="ml-auto flex shrink-0 items-center gap-1.5 border-l border-fq-line px-2">
          <label htmlFor="workbench-environment" className="hidden text-xs text-fq-muted md:inline">Environment</label>
          <Select id="workbench-environment" value={activeEnv?.id || ''} onChange={(e) => chooseEnvironment(e.target.value)} className="h-[26px] w-40 text-xs">
            <option value="">No environment</option>
            {environments.map((env) => <option key={env.id} value={env.id}>{env.name}</option>)}
          </Select>
          <IconButton label="Manage environments" size="sm" onClick={() => setDialog('environments')}><Settings2 size={14} /></IconButton>
        </div>
      </div>

      {/* Name and actions */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 px-3 pt-2">
        <h1 className="min-w-0 flex-1">
          <input aria-label="Request name" value={active.name} onChange={(e) => patchTab(active.id, { name: e.target.value, dirty: true })} maxLength={200}
            className="w-full max-w-md truncate rounded border border-transparent bg-transparent px-1.5 py-0.5 text-[13px] font-semibold outline-none hover:border-fq-line-strong focus:border-fq-focus" />
        </h1>
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="outline" onClick={save}><Save size={13} aria-hidden="true" />Save</Button>
          <Button size="sm" variant="outline" onClick={() => setDialog('code')}><Code2 size={13} aria-hidden="true" />Code</Button>
          <Button size="sm" variant="outline" onClick={suggestChecks} disabled={active.suggesting}><FlaskConical size={13} aria-hidden="true" />{active.suggesting ? 'Drafting…' : 'Suggest checks'}</Button>
          <Link to="/help/workbench" aria-label="Workbench docs" title="How to use the workbench"
            className="inline-flex h-[26px] w-[26px] items-center justify-center rounded text-fq-muted hover:bg-fq-raised hover:text-fq-text focus-visible:outline-2 focus-visible:outline-fq-focus">
            <BookOpen size={14} aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* Method, URL, Send */}
      <div className="flex shrink-0 flex-wrap gap-2 px-3 py-2.5">
        <div className="flex h-[34px] min-w-0 flex-[1_1_320px] overflow-hidden rounded border border-fq-line-strong bg-fq-panel focus-within:border-fq-focus">
          <select aria-label="Method" value={active.def.method} onChange={(e) => patchDef({ method: e.target.value })}
            className={cx('shrink-0 border-r border-fq-line-strong bg-fq-panel px-2 font-fq-mono text-xs font-medium outline-none', METHOD_TEXT[active.def.method] || 'text-fq-text')}>
            {METHODS.map((method) => <option key={method} value={method}>{method}</option>)}
          </select>
          <input aria-label="Request URL" value={active.def.url} onChange={(e) => patchDef({ url: e.target.value })} spellCheck={false}
            placeholder="https://api.example.com/users   (use {{variables}} from the environment)"
            className="min-w-0 flex-1 bg-transparent px-2.5 font-fq-mono text-[12.5px] outline-none placeholder:text-fq-disabled" />
        </div>
        <Button variant="primary" onClick={send} disabled={active.sending} className="h-[34px] px-5"><Send size={14} aria-hidden="true" />Send</Button>
      </div>

      {/* Request above, response below */}
      <div className="flex min-h-0 flex-[45_1_0%] flex-col">
        <RequestEditor def={active.def} tab={active.requestTab} onTab={(id) => patchTab(active.id, { requestTab: id })} onChange={patchDef} onAuth={patchAuth} onBody={patchBody}
          onSuggestChecks={suggestChecks} suggesting={active.suggesting} canSuggest={Boolean(active.response?.ok)} onFullSuite={generateTests} />
      </div>
      <section aria-label="Response" className="flex min-h-0 flex-[55_1_0%] flex-col border-t border-fq-line bg-fq-panel">
        <ResponseViewer response={active.response} results={active.results} sending={active.sending} tab={active.responseTab} onTab={(id) => patchTab(active.id, { responseTab: id })} onCopy={copy} />
      </section>

      {dialog === 'save' && <SaveDialog collections={collections} defaultName={active.name} onClose={() => setDialog(null)} onSave={saveAs} />}
      {dialog === 'environments' && <EnvironmentsDialog environments={environments} onClose={() => setDialog(null)} onChanged={loadEnvironments} notify={notify} />}
      {dialog === 'code' && <CodeDialog definition={applyEnvironment(active.def, activeEnv?.variables)} onClose={() => setDialog(null)} onCopy={copy} />}
      {dialog === 'import' && (
        <ImportDialog
          onClose={() => setDialog(null)}
          notify={notify}
          onCurl={(result) => { openTab(newTab({ name: 'Imported request', def: normalizeDefinition(result.definition || result), dirty: true })); setDialog(null); }}
          onPostman={(result) => { loadCollections(); setDialog(null); notify(`Imported ${result.imported} requests into "${result.name}"`); }}
        />
      )}
      {runReport && <RunReportDialog report={runReport} onClose={() => setRunReport(null)} />}

      {toast && (
        <div role="status" className="fixed bottom-10 left-1/2 z-[70] -translate-x-1/2">
          <Badge tone={toast.ok ? 'pass' : 'fail'} className="px-3 py-1.5 shadow-lg">{toast.message}</Badge>
        </div>
      )}
    </div>
  );
}
