import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Download, Play, Plus, Trash2, Upload } from 'lucide-react';
import { Button, IconButton, Input, MethodTag, Tabs, cx } from '../ui';

// What the workbench puts in the shell's sidebar: saved collections and the
// requests sent recently.

const SIDE_TABS = [
  { id: 'collections', label: 'Collections' },
  { id: 'history', label: 'History' },
];

function timeAgo(seconds) {
  const diff = Date.now() / 1000 - seconds;
  if (diff < 60) return 'now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  return `${Math.floor(diff / 86400)}d`;
}

function Collections({ collections, activeRequestId, onOpen, onCreate, onDelete, onDeleteRequest, onRun, onExport, onImport }) {
  const [open, setOpen] = useState({});
  const [filter, setFilter] = useState('');
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const query = filter.trim().toLowerCase();

  const create = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    await onCreate(name.trim());
    setName('');
    setAdding(false);
  };

  return (
    <>
      <div className="flex items-center gap-1.5 px-2 pt-2">
        <Input aria-label="Filter requests" placeholder="Filter" value={filter} onChange={(e) => setFilter(e.target.value)} className="h-7 text-xs" />
        <IconButton label="New collection" size="sm" onClick={() => setAdding(true)}><Plus size={14} /></IconButton>
        <IconButton label="Import" size="sm" onClick={onImport}><Upload size={14} /></IconButton>
      </div>
      {adding && (
        <form onSubmit={create} className="flex items-center gap-1.5 px-2 pt-2">
          <Input autoFocus aria-label="Collection name" placeholder="Collection name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setAdding(false); }} className="h-7 text-xs" />
          <Button type="submit" size="sm" variant="primary">Add</Button>
        </form>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto px-1 py-2">
        {collections.length === 0 && !adding && (
          <p className="px-2 text-xs leading-relaxed text-fq-muted">No collections yet. Save a request, or import a Postman collection or a cURL command.</p>
        )}
        {collections.map((col) => {
          const requests = query ? col.requests.filter((req) => req.name.toLowerCase().includes(query) || (req.definition.url || '').toLowerCase().includes(query)) : col.requests;
          if (query && requests.length === 0) return null;
          const expanded = query ? true : open[col.id] ?? requests.some((req) => req.id === activeRequestId);
          return (
            <div key={col.id}>
              <div className="group flex h-7 items-center rounded pr-1 hover:bg-fq-raised">
                <button type="button" aria-expanded={expanded} onClick={() => setOpen((state) => ({ ...state, [col.id]: !expanded }))}
                  className="flex h-full min-w-0 flex-1 items-center gap-1 rounded px-1.5 text-left text-[12.5px] font-medium focus-visible:outline-2 focus-visible:outline-fq-focus">
                  {expanded ? <ChevronDown size={13} className="shrink-0 text-fq-muted" /> : <ChevronRight size={13} className="shrink-0 text-fq-muted" />}
                  <span className="truncate">{col.name}</span>
                  <span className="ml-1 shrink-0 text-[11px] font-normal text-fq-muted">{col.requests.length}</span>
                </button>
                <span className="hidden shrink-0 items-center group-focus-within:flex group-hover:flex">
                  <IconButton label={`Run all requests in ${col.name}`} size="sm" onClick={() => onRun(col)}><Play size={12} /></IconButton>
                  <IconButton label={`Export ${col.name}`} size="sm" onClick={() => onExport(col)}><Download size={12} /></IconButton>
                  <IconButton label={`Delete ${col.name}`} size="sm" onClick={() => onDelete(col)}><Trash2 size={12} /></IconButton>
                </span>
              </div>
              {expanded && requests.map((req) => (
                <div key={req.id} className={cx('group flex h-7 items-center rounded pr-1', req.id === activeRequestId ? 'bg-fq-selected' : 'hover:bg-fq-raised')}>
                  <button type="button" onClick={() => onOpen(col, req)} title={req.definition.url}
                    className="flex h-full min-w-0 flex-1 items-center gap-2 rounded pl-5 pr-1 text-left text-[12.5px] focus-visible:outline-2 focus-visible:outline-fq-focus">
                    <MethodTag method={req.definition.method === 'DELETE' ? 'DEL' : req.definition.method} className="w-8 shrink-0 text-right text-[10.5px]" />
                    <span className="truncate text-fq-soft">{req.name}</span>
                  </button>
                  <span className="hidden shrink-0 group-focus-within:flex group-hover:flex">
                    <IconButton label={`Delete ${req.name}`} size="sm" onClick={() => onDeleteRequest(req)}><Trash2 size={12} /></IconButton>
                  </span>
                </div>
              ))}
              {expanded && requests.length === 0 && <p className="py-1 pl-7 text-xs text-fq-muted">Empty</p>}
            </div>
          );
        })}
      </div>
    </>
  );
}

function History({ history, onOpen, onClear }) {
  return (
    <>
      <div className="flex items-center justify-between px-3 pt-2 text-xs text-fq-muted">
        <span>{history.length ? `Last ${history.length} sent` : 'Nothing sent yet'}</span>
        {history.length > 0 && <Button size="sm" variant="ghost" onClick={onClear}>Clear</Button>}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-1 py-2">
        {history.map((entry) => (
          <button key={entry.id} type="button" onClick={() => onOpen(entry)} title={entry.url}
            className="flex h-7 w-full items-center gap-2 rounded px-2 text-left text-[12.5px] hover:bg-fq-raised focus-visible:outline-2 focus-visible:outline-fq-focus">
            <MethodTag method={entry.method === 'DELETE' ? 'DEL' : entry.method} className="w-8 shrink-0 text-right text-[10.5px]" />
            <span className="min-w-0 flex-1 truncate font-fq-mono text-xs text-fq-soft">{entry.url.replace(/^https?:\/\//, '')}</span>
            <span className={cx('shrink-0 font-fq-mono text-[11px]', !entry.status || entry.status >= 400 ? 'text-fq-fail' : 'text-fq-pass')}>{entry.status || 'ERR'}</span>
            <span className="w-6 shrink-0 text-right text-[11px] text-fq-muted">{timeAgo(entry.created_at)}</span>
          </button>
        ))}
      </div>
    </>
  );
}

export default function SidebarPanel({ collections, history, activeRequestId, actions }) {
  const [tab, setTab] = useState('collections');
  return (
    <div className="flex h-full min-h-0 flex-col font-fq text-[13px] text-fq-text">
      <Tabs label="Workspace" tabs={SIDE_TABS} value={tab} onChange={setTab} className="px-1.5" />
      {tab === 'collections'
        ? <Collections collections={collections} activeRequestId={activeRequestId} onOpen={actions.openSaved} onCreate={actions.createCollection}
            onDelete={actions.deleteCollection} onDeleteRequest={actions.deleteRequest} onRun={actions.runCollection} onExport={actions.exportCollection} onImport={actions.showImport} />
        : <History history={history} onOpen={actions.openHistory} onClear={actions.clearHistory} />}
    </div>
  );
}
