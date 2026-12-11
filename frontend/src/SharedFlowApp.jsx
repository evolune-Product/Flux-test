import { useState, useEffect } from 'react';
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  MiniMap,
  BackgroundVariant,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { GitFork, Loader, ArrowLeft, Calendar, User, Layers } from 'lucide-react';
import RequestNode from './components/nodes/RequestNode.jsx';

import { API_BASE_URL } from './lib/api.js';

// Module-level to prevent React Flow re-mounting
const nodeTypes = { requestNode: RequestNode };

function SharedFlowCanvas({ nodes, edges }) {
  const displayNodes = nodes.map((n) => ({
    ...n,
    data: { ...n.data, _result: null, _details: '' },
  }));

  return (
    <div style={{ width: '100%', height: '100%' }}>
      <ReactFlow
        nodes={displayNodes}
        edges={edges.map((e) => ({
          ...e,
          animated: true,
          style: { stroke: 'var(--fq-link)', strokeWidth: 2 },
        }))}
        nodeTypes={nodeTypes}
        fitView
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        panOnDrag={true}
        zoomOnScroll={true}
        defaultEdgeOptions={{ animated: true, style: { stroke: 'var(--fq-link)', strokeWidth: 2 } }}
      >
        <Background variant={BackgroundVariant.Dots} color="var(--fq-text)" gap={20} size={1} />
        <Controls />
        <MiniMap nodeColor={() => 'var(--fq-muted)'} maskColor="var(--fq-scrim)" />
      </ReactFlow>
    </div>
  );
}

export default function SharedFlowApp({ token }) {
  const [flow, setFlow] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isForking, setIsForking] = useState(false);
  const [forkDone, setForkDone] = useState(false);
  const [forkError, setForkError] = useState(null);

  const isLoggedIn = !!localStorage.getItem('token');

  useEffect(() => {
    fetch(`${API_BASE_URL}/flows/shared/${token}`)
      .then((r) => {
        if (!r.ok) throw new Error('not_found');
        return r.json();
      })
      .then((data) => { setFlow(data); setLoading(false); })
      .catch(() => { setError(true); setLoading(false); });
  }, [token]);

  const handleFork = async () => {
    if (!isLoggedIn) {
      window.location.href = '/';
      return;
    }
    setIsForking(true);
    setForkError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/flows/shared/${token}/fork`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      });
      if (!res.ok) throw new Error('Fork failed');
      const data = await res.json();
      // Redirect to flow-builder with the forked flow pre-loaded
      window.location.href = `/flow-builder?fork=${data.flow_id}`;
    } catch {
      setForkError('Fork failed. Please try again.');
      setIsForking(false);
    }
  };

  // ── Loading ────────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="min-h-screen bg-fq-panel flex items-center justify-center">
        <Loader className="w-6 h-6 text-fq-soft animate-spin" />
      </div>
    );
  }

  // ── Not found ──────────────────────────────────────────────────────────────
  if (error) {
    return (
      <div className="min-h-screen bg-fq-panel flex items-center justify-center text-center px-4">
        <div>
          <div className="text-5xl mb-4">🔗</div>
          <h1 className="text-fq-text text-[15px] font-semibold mb-2">Flow not found</h1>
          <p className="text-fq-muted text-[13px] mb-6">This link may have expired or the flow was deleted.</p>
          <a
            href="/"
            className="inline-flex items-center gap-2 px-4 py-2 bg-fq-raised hover:bg-fq-raised rounded text-fq-text text-[13px] font-medium transition-colors"
          >
            <ArrowLeft className="w-4 h-4" /> Go to Flasqo
          </a>
        </div>
      </div>
    );
  }

  // ── Main view ──────────────────────────────────────────────────────────────
  return (
    <div className="h-screen bg-fq-panel text-fq-text flex flex-col overflow-hidden">
      {/* ── Header ── */}
      <div className="shrink-0 bg-fq-raised border-b border-fq-line px-4 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
          {/* Left — branding + flow info */}
          <div className="flex items-center gap-4 min-w-0">
            <a
              href="/"
              className="shrink-0 flex items-center gap-2 text-fq-muted hover:text-fq-text transition-colors text-[13px]"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="font-semibold text-fq-text">Flasqo</span>
            </a>
            <div className="w-px h-5 bg-fq-selected shrink-0" />
            <div className="min-w-0">
              <h1 className="text-fq-text font-semibold text-[13px] truncate">{flow.name}</h1>
              {flow.description && (
                <p className="text-fq-muted text-xs truncate">{flow.description}</p>
              )}
            </div>
          </div>

          {/* Right — meta + fork */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:flex items-center gap-3 text-xs text-fq-muted">
              <span className="flex items-center gap-1">
                <User className="w-3 h-3" /> {flow.owner}
              </span>
              <span className="flex items-center gap-1">
                <Layers className="w-3 h-3" /> {flow.node_count} node{flow.node_count !== 1 ? 's' : ''}
              </span>
              <span className="flex items-center gap-1">
                <Calendar className="w-3 h-3" />
                {new Date(flow.updated_at).toLocaleDateString()}
              </span>
            </div>

            {forkDone ? (
              <div className="flex items-center gap-2 px-4 py-2 bg-fq-pass-bg border border-fq-pass rounded text-fq-pass text-[13px] font-medium">
                Forked to your workspace!
              </div>
            ) : (
              <button
                onClick={handleFork}
                disabled={isForking}
                className="flex items-center gap-2 px-4 py-2 bg-fq-raised hover:bg-fq-raised disabled:opacity-60 disabled:cursor-not-allowed rounded text-[13px] font-semibold text-fq-text transition-all shadow-lg"
              >
                {isForking ? (
                  <Loader className="w-4 h-4 animate-spin" />
                ) : (
                  <GitFork className="w-4 h-4" />
                )}
                {isLoggedIn ? 'Fork to my workspace' : 'Sign up to fork'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ── Fork error ── */}
      {forkError && (
        <div className="shrink-0 bg-fq-fail-bg border-b border-fq-fail-line px-4 py-2 text-center text-fq-fail text-[13px]">
          {forkError}
        </div>
      )}

      {/* ── Not logged in banner ── */}
      {!isLoggedIn && (
        <div className="shrink-0 bg-fq-raised border-b border-fq-line px-4 py-3">
          <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
            <p className="text-fq-soft text-[13px]">
              You're viewing a shared API flow. Sign up free to fork it into your own workspace and run it.
            </p>
            <a
              href="/"
              className="shrink-0 px-3 py-1.5 bg-fq-raised hover:bg-fq-raised rounded text-fq-text text-xs font-semibold transition-colors"
            >
              Get started free
            </a>
          </div>
        </div>
      )}

      {/* ── Canvas ── */}
      <div className="flex-1 relative" style={{ minHeight: 0 }}>
        {flow.nodes.length === 0 ? (
          <div className="absolute inset-0 flex items-center justify-center text-center">
            <div>
              <div className="text-4xl mb-3">⬡</div>
              <p className="text-fq-muted text-[13px]">This flow has no nodes yet.</p>
            </div>
          </div>
        ) : (
          <div style={{ position: 'absolute', inset: 0 }}>
            <ReactFlowProvider>
              <SharedFlowCanvas nodes={flow.nodes} edges={flow.edges} />
            </ReactFlowProvider>
          </div>
        )}
      </div>

      {/* React Flow dark theme overrides */}
      <style>{`
        .react-flow__background { background: var(--fq-app); }
        .react-flow__controls { background: var(--fq-app) !important; border: 1px solid var(--fq-line-strong) !important; border-radius: 10px !important; overflow: hidden; }
        .react-flow__controls-button { background: var(--fq-app) !important; border-color: var(--fq-line-strong) !important; color: var(--fq-text) !important; fill: var(--fq-text) !important; }
        .react-flow__controls-button:hover { background: var(--fq-app) !important; }
        .react-flow__minimap { background: var(--fq-app) !important; border: 1px solid var(--fq-line-strong) !important; border-radius: 10px !important; overflow: hidden; }
        .react-flow__attribution { display: none !important; }
      `}</style>
    </div>
  );
}
