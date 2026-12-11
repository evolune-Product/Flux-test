import React, { useState, useEffect, useCallback } from 'react';
import {
  Key, Plus, Trash2, Copy, CheckCircle, Terminal, RefreshCw, AlertTriangle, Activity, Eye, EyeOff,
  ChevronDown, ExternalLink,
} from 'lucide-react';
import { API_BASE_URL, apiFetch } from './lib/api.js';
import Page from './shell/Page.jsx';
import { Badge, Button, Field, IconButton, Input, Panel, Select, Tabs } from './ui';

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString();
}

function fmtMs(ms) {
  if (ms == null) return '—';
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`;
}

const STATUS_TONE = { passed: 'pass', failed: 'fail', running: 'info', queued: 'neutral', error: 'warn' };

function StatusBadge({ status }) {
  return <Badge tone={STATUS_TONE[status] || 'neutral'} className="w-[76px] justify-center capitalize">{status}</Badge>;
}

function CopyButton({ text }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = () => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <Button size="sm" onClick={handleCopy}>
      {copied ? <CheckCircle size={12} className="text-fq-pass" /> : <Copy size={12} />}
      {copied ? 'Copied' : 'Copy'}
    </Button>
  );
}

// ── CI Snippet Generator ───────────────────────────────────────────────────────

function buildSnippet(system, suiteId, backendUrl) {
  const url = backendUrl || 'https://flasqo.com';
  const sid = suiteId || 'YOUR_SUITE_ID';

  const snippets = {
    'github-actions': `# .github/workflows/ci.yml
- name: Flasqo API Quality Gate
  env:
    FLASQO_API_KEY: \${{ secrets.FLASQO_API_KEY }}
  run: |
    curl -sX POST "${url}/ci/trigger?fail_on_error=true" \\
      -H "Authorization: Bearer $FLASQO_API_KEY" \\
      -H "Content-Type: application/json" \\
      -d '{
        "suite_id":     "${sid}",
        "branch":       "\${{ github.ref_name }}",
        "commit_sha":   "\${{ github.sha }}",
        "triggered_by": "github-actions"
      }' \\
      --fail-with-body`,

    'gitlab-ci': `# .gitlab-ci.yml
flasqo-quality-gate:
  stage: test
  script:
    - |
      curl -sX POST "${url}/ci/trigger?fail_on_error=true" \\
        -H "Authorization: Bearer $FLASQO_API_KEY" \\
        -H "Content-Type: application/json" \\
        -d '{
          "suite_id":     "${sid}",
          "branch":       "$CI_COMMIT_REF_NAME",
          "commit_sha":   "$CI_COMMIT_SHA",
          "triggered_by": "gitlab-ci"
        }' \\
        --fail-with-body`,

    jenkins: `// Jenkinsfile (Declarative)
stage('Flasqo Quality Gate') {
  steps {
    sh """
      curl -sX POST "${url}/ci/trigger?fail_on_error=true" \\
        -H "Authorization: Bearer \${FLASQO_API_KEY}" \\
        -H "Content-Type: application/json" \\
        -d '{
          "suite_id":     "${sid}",
          "branch":       "\${env.BRANCH_NAME}",
          "commit_sha":   "\${env.GIT_COMMIT}",
          "triggered_by": "jenkins"
        }' \\
        --fail-with-body
    """
  }
}`,

    curl: `# Universal — works anywhere curl is available
curl -sX POST "${url}/ci/trigger?fail_on_error=true" \\
  -H "Authorization: Bearer YOUR_FLASQO_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "suite_id":     "${sid}",
    "triggered_by": "manual"
  }' \\
  --fail-with-body

# Async trigger (for large suites >30s)
RUN_ID=$(curl -sX POST "${url}/ci/trigger/async" \\
  -H "Authorization: Bearer YOUR_FLASQO_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"suite_id":"${sid}"}' | jq -r '.run_id')

# Poll until done
until [ "$(curl -s "${url}/ci/run/$RUN_ID" \\
  -H "Authorization: Bearer YOUR_FLASQO_API_KEY" | jq -r '.status')" != "running" ] && \\
  [ "$(curl -s "${url}/ci/run/$RUN_ID" \\
  -H "Authorization: Bearer YOUR_FLASQO_API_KEY" | jq -r '.status')" != "queued" ]; do
  sleep 3
done`,
  };

  return snippets[system] || snippets.curl;
}

// ── Tabs ──────────────────────────────────────────────────────────────────────

const TABS = [
  { id: 'keys',      label: 'API keys'    },
  { id: 'integrate', label: 'Integrate'   },
  { id: 'runs',      label: 'Run history' },
];

const SNIPPET_FILES = {
  'github-actions': 'GitHub Actions — .github/workflows/ci.yml',
  'gitlab-ci': 'GitLab CI — .gitlab-ci.yml',
  jenkins: 'Jenkins — Jenkinsfile',
  curl: 'curl — universal',
};

// ── Main Component ─────────────────────────────────────────────────────────────

export default function CITriggerApp() {
  const [tab, setTab]         = useState('keys');
  const [apiKeys, setApiKeys] = useState([]);
  const [runs, setRuns]       = useState([]);
  const [suites, setSuites]   = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');

  // Create key modal
  const [showCreate, setShowCreate]     = useState(false);
  const [keyName, setKeyName]           = useState('');
  const [expiryDays, setExpiryDays]     = useState('');
  const [newKeyValue, setNewKeyValue]   = useState('');   // shown once after creation
  const [showNewKey, setShowNewKey]     = useState(false);

  // Integrate tab
  const [ciSystem, setCiSystem]         = useState('github-actions');
  const [selectedSuite, setSelectedSuite] = useState('');

  // ── Fetch ────────────────────────────────────────────────────────────────────

  const fetchKeys = useCallback(async () => {
    try {
      const res  = await apiFetch('/ci/keys');
      const data = await res.json();
      setApiKeys(Array.isArray(data) ? data : []);
    } catch {
      setError('Failed to load API keys');
    }
  }, []);

  const fetchRuns = useCallback(async () => {
    try {
      const res  = await apiFetch('/ci/runs');
      const data = await res.json();
      setRuns(Array.isArray(data) ? data : []);
    } catch {
      setError('Failed to load run history');
    }
  }, []);

  const fetchSuites = useCallback(async () => {
    try {
      const res  = await apiFetch('/test-suites/my-suites');
      const data = await res.json();
      setSuites(data.suites || []);
    } catch {
      // non-fatal
    }
  }, []);

  useEffect(() => { fetchKeys(); fetchSuites(); }, [fetchKeys, fetchSuites]);
  useEffect(() => { if (tab === 'runs') fetchRuns(); }, [tab, fetchRuns]);

  // ── Actions ──────────────────────────────────────────────────────────────────

  const handleCreateKey = async () => {
    if (!keyName.trim()) return;
    setLoading(true);
    setError('');
    try {
      const body = { name: keyName.trim() };
      if (expiryDays) body.expires_in_days = parseInt(expiryDays);

      const res  = await apiFetch('/ci/keys', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify(body),
      });
      const data = await res.json();

      if (!res.ok) throw new Error(data.detail || 'Failed to create key');

      setNewKeyValue(data.key);
      setShowCreate(false);
      setKeyName('');
      setExpiryDays('');
      fetchKeys();
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRevoke = async (keyId) => {
    if (!window.confirm('Revoke this key? Any pipeline using it will immediately fail.')) return;
    try {
      await apiFetch(`/ci/keys/${keyId}`, { method: 'DELETE' });
      fetchKeys();
    } catch {
      setError('Failed to revoke key');
    }
  };

  // ── Render ────────────────────────────────────────────────────────────────────

  return (
    <Page
      title="CI/CD"
      subtitle="Trigger saved suites from your pipeline"
      className="space-y-4"
      actions={(
        <a href="/docs#ci-trigger" className="flex flex-shrink-0 items-center gap-1 text-xs text-fq-muted transition-colors hover:text-fq-text">
          Docs <ExternalLink size={11} />
        </a>
      )}
    >
        {error && (
          <div role="alert" className="flex items-center gap-2 rounded border border-fq-fail-line bg-fq-fail-bg px-3 py-2 text-fq-fail">
            <AlertTriangle size={14} />
            {error}
            <button type="button" onClick={() => setError('')} aria-label="Dismiss" className="ml-auto">✕</button>
          </div>
        )}

        {/* New key — shown once after creation */}
        {newKeyValue && (
          <div className="space-y-2 rounded-md border border-fq-pass bg-fq-pass-bg p-3">
            <div className="flex items-center gap-2 font-semibold text-fq-pass">
              <CheckCircle size={14} />
              API key created. Copy it now; it will not be shown again.
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 break-all rounded border border-fq-line bg-fq-app px-2.5 py-1.5 font-fq-mono text-xs text-fq-text">
                {showNewKey ? newKeyValue : '•'.repeat(newKeyValue.length)}
              </code>
              <IconButton label={showNewKey ? 'Hide key' : 'Show key'} size="sm" onClick={() => setShowNewKey(v => !v)}>
                {showNewKey ? <EyeOff size={14} /> : <Eye size={14} />}
              </IconButton>
              <CopyButton text={newKeyValue} />
            </div>
            <button type="button" onClick={() => setNewKeyValue('')} className="text-xs text-fq-muted underline hover:text-fq-text">
              I have saved it, dismiss
            </button>
          </div>
        )}

        <Tabs tabs={TABS} value={tab} onChange={setTab} label="CI/CD" />

        {/* ── Keys Tab ─────────────────────────────────────────────────────── */}
        {tab === 'keys' && (
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-4">
              <p className="max-w-3xl text-xs leading-relaxed text-fq-muted">
                API keys authenticate your CI pipeline (or another platform, like EvoluneOS)
                to trigger test suites. Each key can be scoped to a specific pipeline.
              </p>
              <Button variant="primary" onClick={() => { setShowCreate(true); setNewKeyValue(''); }}>
                <Plus size={14} /> New key
              </Button>
            </div>

            {showCreate && (
              <Panel title="Create API key">
                <div className="grid max-w-2xl grid-cols-2 gap-3">
                  <Field label="Key name">
                    <Input
                      value={keyName}
                      onChange={e => setKeyName(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && handleCreateKey()}
                      placeholder="Production CI, Dev Pipeline…"
                      autoFocus
                    />
                  </Field>
                  <Field label="Expires in (days), optional">
                    <Input
                      type="number"
                      value={expiryDays}
                      onChange={e => setExpiryDays(e.target.value)}
                      placeholder="Leave blank for no expiry"
                      min="1"
                    />
                  </Field>
                </div>
                <div className="mt-3 flex gap-2">
                  <Button variant="primary" onClick={handleCreateKey} disabled={loading || !keyName.trim()}>
                    {loading ? 'Creating…' : 'Create key'}
                  </Button>
                  <Button variant="outline" onClick={() => { setShowCreate(false); setKeyName(''); setExpiryDays(''); }}>Cancel</Button>
                </div>
              </Panel>
            )}

            {apiKeys.length === 0 ? (
              <div className="rounded-md border border-fq-line bg-fq-panel py-12 text-center text-fq-muted">
                <Key size={26} className="mx-auto mb-3" />
                <p className="font-medium text-fq-text">No API keys yet</p>
                <p className="mt-1 text-xs">Create one to start triggering tests from your pipeline.</p>
              </div>
            ) : (
              <div className="divide-y divide-fq-line overflow-hidden rounded-md border border-fq-line bg-fq-panel">
                {apiKeys.map(k => (
                  <div key={k.key_id} className={`flex items-center gap-3 px-3 py-2.5 ${k.is_active ? '' : 'opacity-60'}`}>
                    <Key size={14} className="text-fq-muted" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-medium">{k.name}</span>
                        {!k.is_active && <Badge>revoked</Badge>}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-fq-muted">
                        <code className="font-fq-mono">{k.key_prefix}…</code>
                        <span>Created {fmtDate(k.created_at)}</span>
                        {k.last_used_at && <span>Last used {fmtDate(k.last_used_at)}</span>}
                        {k.expires_at   && <span>Expires {fmtDate(k.expires_at)}</span>}
                      </div>
                    </div>
                    {k.is_active && (
                      <Button variant="danger" size="sm" onClick={() => handleRevoke(k.key_id)}>
                        <Trash2 size={12} /> Revoke
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}

            <p className="flex items-start gap-2 rounded border border-fq-line bg-fq-panel px-3 py-2 text-xs leading-relaxed text-fq-muted">
              <AlertTriangle size={13} className="mt-0.5 flex-shrink-0 text-fq-warn" />
              <span>
                Store API keys as CI secrets (GitHub Secrets, GitLab CI Variables, etc.) or paste
                them into a connected platform's Connections page. Never commit them to source
                code. Flasqo stores only a hash, so the full key cannot be recovered after creation.
              </span>
            </p>
          </div>
        )}

        {/* ── Integrate Tab ─────────────────────────────────────────────────── */}
        {tab === 'integrate' && (
          <div className="space-y-4">
            <p className="max-w-3xl text-xs leading-relaxed text-fq-muted">
              Add one step to your pipeline. Tests run on every push; the step fails and blocks the deploy if any test fails.
            </p>

            <div className="grid max-w-2xl grid-cols-2 gap-3">
              <Field label="CI system">
                <Select value={ciSystem} onChange={e => setCiSystem(e.target.value)}>
                  <option value="github-actions">GitHub Actions</option>
                  <option value="gitlab-ci">GitLab CI</option>
                  <option value="jenkins">Jenkins</option>
                  <option value="curl">curl (universal)</option>
                </Select>
              </Field>
              <Field label="Test suite">
                <Select value={selectedSuite} onChange={e => setSelectedSuite(e.target.value)}>
                  <option value="">Select a suite</option>
                  {suites.map(s => (
                    <option key={s.suite_id} value={s.suite_id}>{s.suite_name}</option>
                  ))}
                </Select>
              </Field>
            </div>

            <div className="overflow-hidden rounded-md border border-fq-line bg-fq-panel">
              <div className="flex items-center justify-between border-b border-fq-line px-3 py-1.5">
                <div className="flex items-center gap-2 text-xs text-fq-muted">
                  <Terminal size={13} /> {SNIPPET_FILES[ciSystem]}
                </div>
                <CopyButton text={buildSnippet(ciSystem, selectedSuite, API_BASE_URL)} />
              </div>
              <pre className="overflow-x-auto whitespace-pre bg-fq-app p-3 font-fq-mono text-xs leading-relaxed text-fq-soft">
                {buildSnippet(ciSystem, selectedSuite, API_BASE_URL)}
              </pre>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {[
                { step: '1', title: 'Generate an API key', desc: 'Create a key in the API keys tab. Add it as a CI secret.' },
                { step: '2', title: 'Add the step',        desc: 'Paste the snippet into your pipeline. Set your suite_id.' },
                { step: '3', title: 'Pipeline is gated',   desc: 'Every deploy is blocked until all tests pass. Results appear in Flasqo.' },
              ].map(({ step, title, desc }) => (
                <div key={step} className="rounded-md border border-fq-line bg-fq-panel p-3">
                  <div className="font-semibold"><span className="mr-2 text-fq-muted">{step}</span>{title}</div>
                  <div className="mt-1 text-xs text-fq-muted">{desc}</div>
                </div>
              ))}
            </div>

            <div className="rounded border border-fq-line bg-fq-panel px-3 py-2 text-xs leading-relaxed text-fq-muted">
              <p className="font-semibold text-fq-text">How pipeline blocking works</p>
              <p className="mt-1">
                <code className="font-fq-mono text-fq-soft">?fail_on_error=true</code> makes Flasqo return HTTP 422
                when any test fails. <code className="font-fq-mono text-fq-soft">--fail-with-body</code> makes curl
                exit non-zero on any 4xx/5xx, halting the pipeline and printing the failure details.
                Without this flag, Flasqo always returns 200 and you can check the{' '}
                <code className="font-fq-mono text-fq-soft">.status</code> field manually.
              </p>
            </div>
          </div>
        )}

        {/* ── Runs Tab ──────────────────────────────────────────────────────── */}
        {tab === 'runs' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs text-fq-muted">Recent CI-triggered test runs across all pipelines.</p>
              <Button variant="outline" size="sm" onClick={fetchRuns}><RefreshCw size={12} /> Refresh</Button>
            </div>

            {runs.length === 0 ? (
              <div className="rounded-md border border-fq-line bg-fq-panel py-12 text-center text-fq-muted">
                <Activity size={26} className="mx-auto mb-3" />
                <p className="font-medium text-fq-text">No CI runs yet</p>
                <p className="mt-1 text-xs">Runs will appear here once your pipeline triggers a test suite.</p>
              </div>
            ) : (
              <div className="divide-y divide-fq-line overflow-hidden rounded-md border border-fq-line bg-fq-panel">
                {runs.map(run => (
                  <RunRow key={run.run_id} run={run} />
                ))}
              </div>
            )}
          </div>
        )}
    </Page>
  );
}

// ── Run Row ───────────────────────────────────────────────────────────────────

function RunRow({ run }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded(v => !v)}
        className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-fq-raised"
      >
        <StatusBadge status={run.status} />

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <code className="font-fq-mono text-xs text-fq-text">{run.run_id}</code>
            {run.branch     && <span className="rounded-[3px] bg-fq-raised px-1.5 py-0.5 font-fq-mono text-[11px] text-fq-soft">{run.branch}</span>}
            {run.commit_sha && <span className="font-fq-mono text-xs text-fq-muted">{run.commit_sha.slice(0, 7)}</span>}
            {run.triggered_by && <span className="text-xs text-fq-muted">{run.triggered_by}</span>}
          </div>
          <div className="mt-0.5 text-[11px] text-fq-muted">{fmtDate(run.triggered_at)}</div>
        </div>

        {/* Stats */}
        <div className="flex items-center gap-4 flex-shrink-0 text-xs">
          {run.total != null && (
            <>
              <span className="text-fq-pass">{run.passed} passed</span>
              <span className={run.failed ? 'text-fq-fail' : 'text-fq-muted'}>{run.failed} failed</span>
              {run.pass_rate != null && (
                <span className={`font-semibold ${run.pass_rate === 100 ? 'text-fq-pass' : run.pass_rate >= 70 ? 'text-fq-warn' : 'text-fq-fail'}`}>
                  {run.pass_rate}%
                </span>
              )}
            </>
          )}
          <span className="text-fq-muted">{fmtMs(run.duration_ms)}</span>
          <ChevronDown
            size={14}
            className={`text-fq-muted transition-transform ${expanded ? 'rotate-180' : ''}`}
          />
        </div>
      </button>

      {expanded && (
        <div className="space-y-3 border-t border-fq-line bg-fq-app px-3 py-3">
          {/* Meta */}
          <div className="grid grid-cols-3 gap-3 text-xs">
            {[
              { label: 'Suite ID',    value: run.suite_id },
              { label: 'Completed',   value: fmtDate(run.completed_at) },
              { label: 'Environment', value: run.environment || '—' },
            ].map(({ label, value }) => (
              <div key={label}>
                <div className="text-fq-muted mb-0.5">{label}</div>
                <div className="font-fq-mono text-fq-soft">{value}</div>
              </div>
            ))}
          </div>

          {/* Failures */}
          {run.failures && run.failures.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-fq-fail">Failures ({run.failures.length})</p>
              {run.failures.map((f, i) => (
                <div key={i} className="bg-fq-fail-bg border border-fq-fail-line rounded px-3 py-2">
                  <div className="text-xs text-fq-fail font-medium">{f.test}</div>
                  <div className="text-xs text-fq-muted mt-0.5">{f.details}</div>
                </div>
              ))}
            </div>
          )}

          {/* Error */}
          {run.error && (
            <div className="bg-fq-warn-bg border border-fq-warn rounded px-3 py-2 text-xs text-fq-warn">
              <span className="font-semibold">Error: </span>{run.error}
            </div>
          )}

          {/* Report link */}
          {run.report_url && (
            <a
              href={run.report_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs text-fq-link hover:underline"
            >
              <ExternalLink size={11} /> View in Test History
            </a>
          )}
        </div>
      )}
    </div>
  );
}
