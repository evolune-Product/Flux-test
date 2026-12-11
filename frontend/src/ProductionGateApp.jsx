/**
 * PROD-GATE MODULE — ProductionGateApp.jsx
 * To remove from the platform:
 *   1. Delete this file
 *   2. Remove the /prod-gate route from AppWrapper.jsx
 *   3. Remove the prod-gate card from TestingTypesLanding.jsx
 *   4. Delete PROD-GATE blocks from backend/backend.py
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Shield, Activity, CheckCircle, Globe, Database, Gauge,
  AlertTriangle, ArrowRight, ArrowLeft, LogOut, Plus, X,
  Save, Play, Square, RefreshCw, Download, TrendingUp,
  Clock, History, Zap, ChevronRight, Loader, User,
  FileText, Eye, Trash2
} from 'lucide-react';

import { API_BASE_URL } from './lib/api.js';
import Page from './shell/Page.jsx';
import AreaTabs from './components/AreaTabs.jsx';
import { RELEASE_AREA_TABS } from './lib/areas.js';
import { saveTestRun } from './testHistoryUtils.js';
import ApiProfileBar from './components/ApiProfileBar.jsx';

// ─── Suite Definitions ──────────────────────────────────────────────────────
const SUITES = [
  {
    id: 'health', name: 'Health & Availability',
    desc: 'Ping endpoints, verify uptime, response codes and latency',
    icon: Globe, color: 'var(--fq-pass)', glow: 'var(--fq-pass-bg)',
    weight: 0.25, alwaysOn: true,
  },
  {
    id: 'security', name: 'Security Probe',
    desc: 'SQL injection, XSS, path traversal, oversized payloads',
    icon: Shield, color: 'var(--fq-fail)', glow: 'var(--fq-fail-bg)',
    weight: 0.30,
  },
  {
    id: 'load', name: 'Load Simulation',
    desc: 'Concurrent requests, latency percentiles, throughput',
    icon: TrendingUp, color: 'var(--fq-shield)', glow: 'var(--fq-info-bg)',
    weight: 0.20,
  },
  {
    id: 'functional', name: 'Functional Check',
    desc: 'Endpoint validation, JSON schema, status codes',
    icon: CheckCircle, color: 'var(--fq-link)', glow: 'var(--fq-info-bg)',
    weight: 0.15,
  },
  {
    id: 'rate_limit', name: 'Rate Limit Validation',
    desc: 'Burst detection, 429 responses, X-RateLimit headers',
    icon: Gauge, color: 'var(--fq-warn)', glow: 'var(--fq-warn-bg)',
    weight: 0.07,
  },
  {
    id: 'data_integrity', name: 'Data Integrity',
    desc: 'Response consistency, Content-Type, schema stability',
    icon: Database, color: 'var(--fq-link)', glow: 'var(--fq-info-bg)',
    weight: 0.03,
  },
];

// ─── Scoring helpers ─────────────────────────────────────────────────────────
function calcScore(results, selected) {
  const w = { health: 0.25, security: 0.30, load: 0.20, functional: 0.15, rate_limit: 0.07, data_integrity: 0.03 };
  let ws = 0, wt = 0;
  for (const id of selected) {
    if (results[id] != null) { ws += (results[id].score || 0) * (w[id] || 0); wt += (w[id] || 0); }
  }
  return wt > 0 ? Math.round(ws / wt) : 0;
}

function gateDecision(score, results) {
  const hasCritical = Object.values(results).some(r => r?.findings?.some(f => f.severity === 'CRITICAL'));
  if (hasCritical || score < 50) return { label: 'DO NOT DEPLOY', color: 'var(--fq-fail)', bg: 'var(--fq-fail-bg)', border: 'var(--fq-fail-line)' };
  if (score < 75)                 return { label: 'NEEDS ATTENTION', color: 'var(--fq-warn)', bg: 'var(--fq-warn-bg)', border: 'var(--fq-warn)' };
  return                                  { label: 'DEPLOY READY',   color: 'var(--fq-pass)', bg: 'var(--fq-pass-bg)',  border: 'var(--fq-pass)' };
}

function statusColor(s) {
  if (s === 'PASS') return 'var(--fq-pass)';
  if (s === 'WARN') return 'var(--fq-warn)';
  return 'var(--fq-fail)';
}

function scoreColor(n) {
  if (n >= 80) return 'var(--fq-pass)';
  if (n >= 55) return 'var(--fq-warn)';
  return 'var(--fq-fail)';
}

// ─── Small reusable UI parts ─────────────────────────────────────────────────
const Card = ({ children, className = '', style = {} }) => (
  <div className={`rounded overflow-hidden ${className}`}
    style={{ background: 'var(--fq-app)', border: '1px solid var(--fq-line)', ...style }}>
    {children}
  </div>
);

const Input = ({ label, ...props }) => (
  <div>
    {label && <label className="block text-[13px] font-medium text-fq-muted mb-1.5">{label}</label>}
    <input
      {...props}
      className="w-full px-3 py-2 rounded text-[13px] text-fq-soft placeholder:text-fq-disabled outline-none font-mono"
      style={{ background: 'var(--fq-raised)', border: '1px solid var(--fq-line)', focusRingColor: 'var(--fq-link)' }}
    />
  </div>
);

const Select = ({ label, children, ...props }) => (
  <div>
    {label && <label className="block text-[13px] font-medium text-fq-muted mb-1.5">{label}</label>}
    <select
      {...props}
      className="w-full px-3 py-2 rounded text-[13px] text-fq-soft outline-none"
      style={{ background: 'var(--fq-app)', border: '1px solid var(--fq-line)' }}
    >
      {children}
    </select>
  </div>
);

// ─── Main Component ───────────────────────────────────────────────────────────
export default function ProductionGateApp() {
  const [activeTab, setActiveTab]       = useState('run');   // 'run' | 'history'
  const [phase, setPhase]               = useState('config'); // 'config' | 'running' | 'report'

  // Profile config state
  const [profile, setProfile] = useState({
    name: '', baseUrl: '', authType: 'none',
    authToken: '', apiKey: '', apiKeyHeader: 'X-API-Key',
    basicUser: '', basicPass: '',
    customHeaders: '{}', concurrentUsers: 20, timeout: 5000,
    endpoints: [],
  });
  const [newEndpointPath,   setNewEndpointPath]   = useState('/');
  const [newEndpointMethod, setNewEndpointMethod] = useState('GET');
  const [selectedSuites,    setSelectedSuites]    = useState(['health', 'security', 'load', 'functional']);
  const [savedProfiles,     setSavedProfiles]     = useState([]);
  const [profilesOpen,      setProfilesOpen]      = useState(false);

  // Run state
  const [suiteResults,   setSuiteResults]   = useState({});
  const [currentSuite,   setCurrentSuite]   = useState(null);
  const [completedSuites,setCompletedSuites]= useState([]);
  const [logs,           setLogs]           = useState([]);
  const [report,         setReport]         = useState(null);
  const stopRef = useRef(false);
  const logsEndRef = useRef(null);

  // History state
  const [history, setHistory] = useState([]);
  const [histLoading, setHistLoading] = useState(false);

  const token = localStorage.getItem('token');

  // ── Effects ────────────────────────────────────────────────────────────────
  useEffect(() => {
    fetchProfiles();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once on mount; fetchProfiles is re-created every render
  }, []);

  useEffect(() => {
    if (activeTab === 'history') fetchHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only when the tab changes; fetchHistory is re-created every render
  }, [activeTab]);

  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  // ── API helpers ────────────────────────────────────────────────────────────
  const authHeaders = useCallback(() => ({
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`,
  }), [token]);

  async function fetchProfiles() {
    try {
      const r = await fetch(`${API_BASE_URL}/prod-gate/profiles`, { headers: authHeaders() });
      if (r.ok) setSavedProfiles(await r.json());
    } catch { /* saved profiles are optional: keep the current list */ }
  }

  async function fetchHistory() {
    setHistLoading(true);
    try {
      const r = await fetch(`${API_BASE_URL}/prod-gate/sessions`, { headers: authHeaders() });
      if (r.ok) setHistory(await r.json());
    } catch { /* history could not be loaded: keep the current list */ }
    setHistLoading(false);
  }

  async function saveProfile() {
    const headers = (() => { try { return JSON.parse(profile.customHeaders); } catch { return {}; } })();
    await fetch(`${API_BASE_URL}/prod-gate/profiles`, {
      method: 'POST', headers: authHeaders(),
      body: JSON.stringify({
        name: profile.name || profile.baseUrl || 'Profile',
        baseUrl: profile.baseUrl,
        authConfig: buildAuthConfig(),
        customHeaders: headers,
        loadConfig: { concurrentUsers: profile.concurrentUsers, timeout: profile.timeout },
        endpoints: profile.endpoints,
      }),
    });
    fetchProfiles();
  }

  async function deleteProfile(id) {
    await fetch(`${API_BASE_URL}/prod-gate/profiles/${id}`, { method: 'DELETE', headers: authHeaders() });
    fetchProfiles();
  }

  function loadProfile(p) {
    const auth = p.authConfig || {};
    setProfile(prev => ({
      ...prev,
      name: p.name, baseUrl: p.baseUrl,
      authType: auth.type || 'none',
      savedApi: auth.type === 'profile' ? auth : null,
      authToken: auth.token || '',
      apiKey: auth.key || '',
      apiKeyHeader: auth.header || 'X-API-Key',
      basicUser: auth.username || '',
      basicPass: auth.password || '',
      customHeaders: JSON.stringify(p.customHeaders || {}, null, 2),
      concurrentUsers: (p.loadConfig || {}).concurrentUsers || 20,
      timeout: (p.loadConfig || {}).timeout || 5000,
      endpoints: p.endpoints || [],
    }));
    setProfilesOpen(false);
  }

  // ── Auth config builder ───────────────────────────────────────────────────
  function buildAuthConfig() {
    if (profile.authType === 'profile' && profile.savedApi) return profile.savedApi;
    if (profile.authType === 'bearer')  return { type: 'bearer', token: profile.authToken };
    if (profile.authType === 'api_key') return { type: 'api_key', key: profile.apiKey, header: profile.apiKeyHeader };
    if (profile.authType === 'basic')   return { type: 'basic', username: profile.basicUser, password: profile.basicPass };
    return { type: 'none' };
  }

  function buildCustomHeaders() {
    try { return JSON.parse(profile.customHeaders); } catch { return {}; }
  }

  // ── Run logic ──────────────────────────────────────────────────────────────
  function addLog(msg) {
    const ts = new Date().toLocaleTimeString('en-US', { hour12: false });
    setLogs(l => [...l, `[${ts}] ${msg}`]);
  }

  async function runGate() {
    if (!profile.baseUrl.trim()) return;
    stopRef.current = false;
    setSuiteResults({});
    setCompletedSuites([]);
    setLogs([]);
    setReport(null);
    setPhase('running');

    const results = {};
    const authConfig    = buildAuthConfig();
    const customHeaders = buildCustomHeaders();

    addLog(`→ Production Gate started for ${profile.baseUrl}`);
    addLog(`→ Running ${selectedSuites.length} suites: ${selectedSuites.join(', ')}`);

    for (const suiteId of selectedSuites) {
      if (stopRef.current) { addLog('✗ Run stopped by user'); break; }
      const suite = SUITES.find(s => s.id === suiteId);
      setCurrentSuite(suiteId);
      addLog(`\n→ Starting: ${suite?.name || suiteId}`);

      try {
        const res = await fetch(`${API_BASE_URL}/prod-gate/suite`, {
          method: 'POST', headers: authHeaders(),
          body: JSON.stringify({
            suiteId, baseUrl: profile.baseUrl,
            authConfig, customHeaders,
            endpoints: profile.endpoints,
            loadConfig: { concurrentUsers: profile.concurrentUsers, timeout: profile.timeout },
          }),
        });
        const data = await res.json();

        // Append backend logs
        (data.logs || []).forEach(l => addLog(l));

        const statusIcon = data.status === 'PASS' ? '✓' : data.status === 'WARN' ? '⚠' : '✗';
        addLog(`${statusIcon} ${suite?.name}: ${data.status} — ${data.score}/100 — ${data.summary || ''}`);

        results[suiteId] = data;
        setSuiteResults(prev => ({ ...prev, [suiteId]: data }));
        setCompletedSuites(prev => [...prev, suiteId]);

        // Stop on CRITICAL failure in security suite
        if (suiteId === 'security' && data.findings?.some(f => f.severity === 'CRITICAL')) {
          addLog('⚠ Critical security finding — remaining suites will still run');
        }
      } catch (e) {
        addLog(`✗ ${suite?.name} failed: ${e.message}`);
        results[suiteId] = {
          score: 0, status: 'FAIL', tests: [],
          findings: [{ severity: 'CRITICAL', message: e.message }],
          summary: `Failed: ${e.message}`,
        };
        setSuiteResults(prev => ({ ...prev, [suiteId]: results[suiteId] }));
        setCompletedSuites(prev => [...prev, suiteId]);
      }
    }

    setCurrentSuite(null);
    const finalScore    = calcScore(results, selectedSuites);
    const decision      = gateDecision(finalScore, results);
    const allFindings   = Object.values(results).flatMap(r => r?.findings || []);
    const reportObj     = { score: finalScore, decision, results, findings: allFindings, ts: new Date().toISOString() };
    setReport(reportObj);

    addLog(`\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
    addLog(`GATE DECISION: ${decision.label} (${finalScore}/100)`);
    addLog(`Critical: ${allFindings.filter(f=>f.severity==='CRITICAL').length}  Warnings: ${allFindings.filter(f=>f.severity==='WARN').length}`);

    // Save to history
    try {
      await fetch(`${API_BASE_URL}/prod-gate/sessions`, {
        method: 'POST', headers: authHeaders(),
        body: JSON.stringify({
          profileName: profile.name || profile.baseUrl,
          baseUrl: profile.baseUrl,
          score: finalScore,
          gateDecision: decision.label,
          suitesRun: selectedSuites,
          resultJson: results,
        }),
      });
    } catch { /* saving the session is best-effort: the report is already on screen */ }

    // Also list the run in Test History, next to every other module's runs.
    const suiteRows = selectedSuites.map((id) => ({
      test: `Suite: ${id}`,
      status: results[id]?.status === 'PASS' ? 'PASS' : 'FAIL',
      details: results[id]?.summary || '',
    }));
    const suitesFailed = suiteRows.filter((r) => r.status !== 'PASS').length;
    saveTestRun({
      module: 'production-gate',
      apiUrl: profile.baseUrl,
      totalTests: suiteRows.length,
      passed: suiteRows.length - suitesFailed,
      failed: suitesFailed,
      overallStatus: decision.label === 'DEPLOY READY' ? 'PASS' : 'FAIL',
      resultJson: { summary: { score: finalScore, decision: decision.label }, results: suiteRows },
    });

    setPhase('report');
  }

  // ── Endpoint management ───────────────────────────────────────────────────
  function addEndpoint() {
    if (!newEndpointPath.trim()) return;
    setProfile(p => ({
      ...p,
      endpoints: [...p.endpoints, { path: newEndpointPath.trim(), method: newEndpointMethod }],
    }));
    setNewEndpointPath('/');
  }

  function removeEndpoint(idx) {
    setProfile(p => ({ ...p, endpoints: p.endpoints.filter((_, i) => i !== idx) }));
  }

  // ── Reset to a blank new test ─────────────────────────────────────────────
  function loadNewSuite() {
    setPhase('config');
    setReport(null);
    setLogs([]);
    setSuiteResults({});
    setCompletedSuites([]);
    setCurrentSuite(null);
    setSelectedSuites(['health', 'security', 'load', 'functional']);
    setProfile({
      name: '', baseUrl: '', authType: 'none',
      authToken: '', apiKey: '', apiKeyHeader: 'X-API-Key',
      basicUser: '', basicPass: '',
      customHeaders: '{}', concurrentUsers: 20, timeout: 5000,
      endpoints: [],
    });
    setActiveTab('run');
  }

  // ── Suite toggle ─────────────────────────────────────────────────────────
  function toggleSuite(id) {
    const suite = SUITES.find(s => s.id === id);
    if (suite?.alwaysOn) return;
    setSelectedSuites(prev =>
      prev.includes(id) ? prev.filter(s => s !== id) : [...prev, id]
    );
  }

  // ─────────────────────────────────────────────────────────────────────────
  // RENDER PHASES
  // ─────────────────────────────────────────────────────────────────────────

  const renderConfig = () => (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">

      {/* Left: Profile Config */}
      <div className="xl:col-span-2 space-y-4">

        {/* Saved Profiles */}
        <Card>
          <button
            className="w-full flex items-center justify-between px-5 py-3.5 text-left"
            onClick={() => setProfilesOpen(o => !o)}
          >
            <div className="flex items-center gap-2.5">
              <FileText size={15} className="text-fq-muted" />
              <span className="text-[13px] font-semibold text-fq-soft">Saved Profiles</span>
              {savedProfiles.length > 0 && (
                <span className="text-xs px-2 py-0.5 rounded-full font-mono"
                  style={{ background: 'var(--fq-info-bg)', color: 'var(--fq-link)', border: '1px solid var(--fq-focus)' }}>
                  {savedProfiles.length}
                </span>
              )}
            </div>
            <ChevronRight size={14} className="text-fq-muted" style={{ transform: profilesOpen ? 'rotate(90deg)' : 'none', transition: 'transform 0.15s' }} />
          </button>
          {profilesOpen && (
            <div className="px-5 pb-4 space-y-2" style={{ borderTop: '1px solid var(--fq-line)' }}>
              {savedProfiles.length === 0 ? (
                <p className="text-[13px] text-fq-muted py-2 font-mono">no saved profiles — save one below</p>
              ) : savedProfiles.map(p => (
                <div key={p.profileId} className="flex items-center justify-between gap-2 rounded px-3 py-2"
                  style={{ background: 'var(--fq-panel)', border: '1px solid var(--fq-line)' }}>
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-fq-soft truncate">{p.name}</div>
                    <div className="text-xs font-mono text-fq-muted truncate">{p.baseUrl}</div>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <button onClick={() => loadProfile(p)}
                      className="text-[13px] px-2.5 py-1 rounded font-mono text-fq-link hover:text-fq-link transition-colors"
                      style={{ background: 'var(--fq-info-bg)', border: '1px solid var(--fq-focus)' }}>
                      Load
                    </button>
                    <button onClick={() => deleteProfile(p.profileId)}
                      className="p-1 rounded text-fq-muted hover:text-fq-fail transition-colors">
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Environment Config */}
        <Card>
          <div className="px-5 py-4 space-y-4">
            <div className="flex items-center gap-2.5 mb-1">
              <Globe size={15} className="text-fq-link" />
              <span className="text-[13px] font-semibold text-fq-soft">Environment Config</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input label="Profile Name (optional)"
                placeholder="My Production API"
                value={profile.name}
                onChange={e => setProfile(p => ({ ...p, name: e.target.value }))}
              />
              <Input label="Base URL *"
                placeholder="https://api.yourapp.com"
                value={profile.baseUrl}
                onChange={e => setProfile(p => ({ ...p, baseUrl: e.target.value }))}
              />
            </div>

            <ApiProfileBar
              baseUrl={profile.baseUrl}
              auth={buildAuthConfig()}
              urlLabel="base URL"
              onUse={({ baseUrl, auth }) => setProfile(p => ({
                ...p, baseUrl: baseUrl || p.baseUrl, authType: 'profile', savedApi: auth,
                authToken: '', apiKey: '', basicUser: '', basicPass: '',
              }))}
              onClear={() => setProfile(p => ({ ...p, authType: 'none', savedApi: null }))}
            />

            {/* Auth */}
            <div>
              <label className="block text-[13px] font-medium text-fq-muted mb-2">Authentication</label>
              <div className="flex gap-1.5 flex-wrap mb-3">
                {['none', 'bearer', 'api_key', 'basic'].map(t => (
                  <button key={t} onClick={() => setProfile(p => ({ ...p, authType: t }))}
                    className="px-3 py-1 rounded text-[13px] font-mono transition-all"
                    style={{
                      background: profile.authType === t ? 'var(--fq-info-bg)' : 'var(--fq-raised)',
                      border: `1px solid ${profile.authType === t ? 'var(--fq-focus)' : 'var(--fq-line)'}`,
                      color: profile.authType === t ? 'var(--fq-link)' : 'var(--fq-muted)',
                    }}>
                    {t === 'none' ? 'None' : t === 'bearer' ? 'Bearer Token' : t === 'api_key' ? 'API Key' : 'Basic Auth'}
                  </button>
                ))}
              </div>
              {profile.authType === 'bearer' && (
                <Input label="Bearer Token" placeholder="eyJhbGc..." value={profile.authToken}
                  onChange={e => setProfile(p => ({ ...p, authToken: e.target.value }))} />
              )}
              {profile.authType === 'api_key' && (
                <div className="grid grid-cols-2 gap-3">
                  <Input label="Header Name" placeholder="X-API-Key" value={profile.apiKeyHeader}
                    onChange={e => setProfile(p => ({ ...p, apiKeyHeader: e.target.value }))} />
                  <Input label="API Key Value" placeholder="sk-..." value={profile.apiKey}
                    onChange={e => setProfile(p => ({ ...p, apiKey: e.target.value }))} />
                </div>
              )}
              {profile.authType === 'basic' && (
                <div className="grid grid-cols-2 gap-3">
                  <Input label="Username" placeholder="admin" value={profile.basicUser}
                    onChange={e => setProfile(p => ({ ...p, basicUser: e.target.value }))} />
                  <Input label="Password" type="password" placeholder="••••••••" value={profile.basicPass}
                    onChange={e => setProfile(p => ({ ...p, basicPass: e.target.value }))} />
                </div>
              )}
            </div>

            {/* Custom Headers */}
            <div>
              <label className="block text-[13px] font-medium text-fq-muted mb-1.5">Custom Headers (JSON)</label>
              <textarea rows={2} value={profile.customHeaders}
                onChange={e => setProfile(p => ({ ...p, customHeaders: e.target.value }))}
                placeholder='{"X-Environment": "production", "X-App-Version": "2.1.0"}'
                className="w-full px-3 py-2 rounded text-[13px] text-fq-soft placeholder:text-fq-disabled outline-none font-mono resize-none"
                style={{ background: 'var(--fq-raised)', border: '1px solid var(--fq-line)' }}
              />
            </div>

            {/* Load Config */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[13px] font-medium text-fq-muted mb-1.5">
                  Concurrent Users
                  <span className="ml-1.5 text-fq-link font-mono">{profile.concurrentUsers}</span>
                </label>
                <input type="range" min={5} max={50} step={5} value={profile.concurrentUsers}
                  onChange={e => setProfile(p => ({ ...p, concurrentUsers: +e.target.value }))}
                  className="w-full h-1.5 rounded-full appearance-none cursor-pointer"
                  style={{ background: `var(--fq-action)${(profile.concurrentUsers - 5) / 45 * 100}%, var(--fq-selected) 0%)` }}
                />
                <div className="flex justify-between text-[13px] font-mono text-fq-muted mt-1">
                  <span>5</span><span>50</span>
                </div>
              </div>
              <Input label={`Request Timeout (ms)`} type="number" placeholder="5000"
                value={profile.timeout}
                onChange={e => setProfile(p => ({ ...p, timeout: +e.target.value }))}
              />
            </div>
          </div>
        </Card>

        {/* Endpoints */}
        <Card>
          <div className="px-5 py-4">
            <div className="flex items-center gap-2.5 mb-3">
              <ArrowRight size={14} className="text-fq-muted" />
              <span className="text-[13px] font-semibold text-fq-soft">Endpoint Paths</span>
              <span className="text-xs text-fq-muted font-mono">(optional — improves accuracy)</span>
            </div>
            {/* Add endpoint row */}
            <div className="flex gap-2 mb-3">
              <select value={newEndpointMethod} onChange={e => setNewEndpointMethod(e.target.value)}
                className="px-2 py-1.5 rounded text-[13px] font-mono text-fq-soft outline-none flex-shrink-0"
                style={{ background: 'var(--fq-raised)', border: '1px solid var(--fq-line)', minWidth: 80 }}>
                {['GET','POST','PUT','PATCH','DELETE'].map(m => <option key={m}>{m}</option>)}
              </select>
              <input value={newEndpointPath} onChange={e => setNewEndpointPath(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && addEndpoint()}
                placeholder="/api/users"
                className="flex-1 px-3 py-1.5 rounded text-[13px] font-mono text-fq-soft placeholder:text-fq-disabled outline-none"
                style={{ background: 'var(--fq-raised)', border: '1px solid var(--fq-line)' }}
              />
              <button onClick={addEndpoint}
                className="flex-shrink-0 px-3 py-1.5 rounded flex items-center gap-1 text-[13px] font-mono text-fq-pass transition-colors hover:text-fq-pass"
                style={{ background: 'var(--fq-pass-bg)', border: '1px solid var(--fq-pass)' }}>
                <Plus size={12} /> Add
              </button>
            </div>
            {/* Endpoint list */}
            {profile.endpoints.length === 0 ? (
              <p className="text-[13px] font-mono text-fq-muted">no endpoints added — base URL will be probed</p>
            ) : (
              <div className="space-y-1.5">
                {profile.endpoints.map((ep, i) => (
                  <div key={i} className="flex items-center gap-2 rounded px-3 py-1.5"
                    style={{ background: 'var(--fq-panel)', border: '1px solid var(--fq-line)' }}>
                    <span className="text-xs font-semibold font-mono px-1.5 py-0.5 rounded flex-shrink-0"
                      style={{ background: 'var(--fq-info-bg)', color: 'var(--fq-link)' }}>{ep.method}</span>
                    <span className="text-[13px] font-mono text-fq-muted flex-1 truncate">{ep.path}</span>
                    <button onClick={() => removeEndpoint(i)} className="text-fq-muted hover:text-fq-fail transition-colors flex-shrink-0">
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        {/* Save Profile + Launch */}
        <div className="flex gap-3">
          <button onClick={saveProfile}
            className="flex items-center gap-2 px-4 py-2.5 rounded text-[13px] font-mono text-fq-muted transition-all hover:text-fq-soft"
            style={{ background: 'var(--fq-raised)', border: '1px solid var(--fq-line)' }}>
            <Save size={14} /> Save Profile
          </button>
          <button
            disabled={!profile.baseUrl.trim()}
            onClick={runGate}
            className="flex-1 flex items-center justify-center gap-2.5 py-2.5 rounded text-[13px] font-semibold text-fq-text transition-all"
            style={{
              background: profile.baseUrl.trim()
                ? 'var(--fq-action)'
                : 'var(--fq-raised)', color: profile.baseUrl.trim() ? 'var(--fq-on-action)' : 'var(--fq-muted)',
              opacity: profile.baseUrl.trim() ? 1 : 0.4,
              boxShadow: profile.baseUrl.trim() ? 'none' : 'none',
            }}>
            <Play size={16} />
            Launch Production Gate
          </button>
        </div>
      </div>

      {/* Right: Suite Selection */}
      <div>
        <Card>
          <div className="px-5 py-4">
            <div className="flex items-center gap-2.5 mb-4">
              <Shield size={15} className="text-fq-shield" />
              <span className="text-[13px] font-semibold text-fq-soft">Test Suites</span>
            </div>
            <div className="space-y-2">
              {SUITES.map(suite => {
                const SIcon = suite.icon;
                const on    = selectedSuites.includes(suite.id);
                return (
                  <button key={suite.id} onClick={() => toggleSuite(suite.id)}
                    className="w-full text-left rounded px-3 py-3 transition-all duration-150"
                    style={{
                      background: on ? suite.glow : 'var(--fq-panel)',
                      border: `1px solid ${on ? `color-mix(in srgb, ${suite.color} 25%, transparent)` : 'var(--fq-line)'}`,
                    }}>
                    <div className="flex items-start gap-3">
                      <div className="w-7 h-7 rounded flex items-center justify-center flex-shrink-0"
                        style={{ background: on ? `color-mix(in srgb, ${suite.color} 15%, transparent)` : 'var(--fq-raised)' }}>
                        <SIcon size={14} style={{ color: on ? suite.color : 'var(--fq-muted)' }} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[13px] font-semibold" style={{ color: on ? 'var(--fq-text)' : 'var(--fq-muted)' }}>
                            {suite.name}
                          </span>
                          <div className="flex items-center gap-1 flex-shrink-0">
                            {suite.alwaysOn && (
                              <span className="text-xs font-mono px-1.5 py-0.5 rounded"
                                style={{ background: 'var(--fq-pass-bg)', color: 'var(--fq-pass)', border: '1px solid var(--fq-pass)' }}>
                                required
                              </span>
                            )}
                            <span className="text-xs font-mono px-1.5 py-0.5 rounded"
                              style={{ background: 'var(--fq-raised)', color: 'var(--fq-muted)', border: '1px solid var(--fq-line)' }}>
                              {Math.round(suite.weight * 100)}%
                            </span>
                            <div className="w-4 h-4 rounded border flex items-center justify-center flex-shrink-0"
                              style={{ borderColor: on ? suite.color : 'var(--fq-line)', background: on ? `color-mix(in srgb, ${suite.color} 19%, transparent)` : 'transparent' }}>
                              {on && <div className="w-2 h-2 rounded-sm" style={{ background: suite.color }} />}
                            </div>
                          </div>
                        </div>
                        <p className="text-[13px] mt-0.5 leading-relaxed" style={{ color: on ? 'var(--fq-muted)' : 'var(--fq-text)' }}>
                          {suite.desc}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Weight total */}
            <div className="mt-4 pt-3 flex items-center justify-between" style={{ borderTop: '1px solid var(--fq-line)' }}>
              <span className="text-[13px] font-mono text-fq-muted">weighted coverage</span>
              <span className="text-[13px] font-mono font-semibold text-fq-link">
                {Math.round(selectedSuites.reduce((acc, id) => acc + (SUITES.find(s=>s.id===id)?.weight||0), 0) * 100)}%
              </span>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );

  // ─── Running Phase ──────────────────────────────────────────────────────────
  const renderRunning = () => (
    <div className="grid grid-cols-1 xl:grid-cols-5 gap-5">
      {/* Suite progress */}
      <div className="xl:col-span-2 space-y-3">
        <Card>
          <div className="px-5 py-4">
            <div className="flex items-center justify-between mb-4">
              <span className="text-[13px] font-semibold text-fq-soft">Suite Progress</span>
              <div className="flex items-center gap-2">
                <button onClick={() => { stopRef.current = true; }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded text-[13px] font-mono text-fq-fail transition-all hover:text-fq-fail"
                  style={{ background: 'var(--fq-fail-bg)', border: '1px solid var(--fq-fail-line)' }}>
                  <Square size={10} /> Stop
                </button>
                <button onClick={loadNewSuite}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded text-[13px] font-mono text-fq-pass transition-all hover:text-fq-pass"
                  style={{ background: 'var(--fq-pass-bg)', border: '1px solid var(--fq-pass)' }}>
                  <Plus size={10} /> New Suite
                </button>
              </div>
            </div>
            <div className="space-y-3">
              {selectedSuites.map(id => {
                const suite = SUITES.find(s => s.id === id);
                const SIcon  = suite?.icon || Activity;
                const done   = completedSuites.includes(id);
                const active = currentSuite === id;
                const result = suiteResults[id];
                const waiting = !done && !active;
                return (
                  <div key={id}>
                    <div className="flex items-center gap-3 mb-1.5">
                      <div className="w-7 h-7 rounded flex items-center justify-center flex-shrink-0"
                        style={{ background: active ? `color-mix(in srgb, ${suite?.color} 15%, transparent)` : done ? 'var(--fq-pass-bg)' : 'var(--fq-raised)' }}>
                        {active
                          ? <Loader size={13} style={{ color: suite?.color, animation: 'spin 1s linear infinite' }} />
                          : done
                          ? <CheckCircle size={13} style={{ color: statusColor(result?.status) }} />
                          : <SIcon size={13} style={{ color: 'var(--fq-text)' }} />
                        }
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[13px] font-semibold" style={{ color: active ? 'var(--fq-text)' : done ? 'var(--fq-text)' : 'var(--fq-text)' }}>
                            {suite?.name}
                          </span>
                          {done && result && (
                            <span className="text-[13px] font-mono font-semibold" style={{ color: scoreColor(result.score) }}>
                              {result.score}/100
                            </span>
                          )}
                          {active && <span className="text-[13px] font-mono text-fq-link animate-pulse">running...</span>}
                          {waiting && <span className="text-[13px] font-mono text-fq-muted">waiting</span>}
                        </div>
                      </div>
                    </div>
                    {/* Progress bar */}
                    <div className="h-1 rounded-full overflow-hidden ml-10" style={{ background: 'var(--fq-raised)' }}>
                      <div className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: done ? '100%' : active ? '60%' : '0%',
                          background: done
                            ? `var(--fq-action)${statusColor(result?.status)}, color-mix(in srgb, ${statusColor(result?.status)} 73%, transparent))`
                            : `var(--fq-action)${suite?.color}, color-mix(in srgb, ${suite?.color} 53%, transparent))`,
                          animation: active ? 'loadPulse 1.5s ease-in-out infinite' : 'none',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </Card>

        {/* Live results preview */}
        {Object.keys(suiteResults).length > 0 && (
          <Card>
            <div className="px-5 py-4">
              <span className="text-[13px] font-semibold text-fq-muted">Live Results</span>
              <div className="mt-3 space-y-1.5">
                {Object.entries(suiteResults).map(([id, r]) => (
                  <div key={id} className="flex items-center justify-between">
                    <span className="text-[13px] text-fq-muted">{SUITES.find(s=>s.id===id)?.name}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-mono" style={{ color: scoreColor(r.score) }}>{r.score}/100</span>
                      <span className="text-[13px] font-semibold font-mono" style={{ color: statusColor(r.status) }}>{r.status}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </Card>
        )}
      </div>

      {/* Live Log terminal */}
      <div className="xl:col-span-3">
        <div className="rounded overflow-hidden font-mono text-[13px] h-full" style={{ background: 'var(--fq-app)', border: '1px solid var(--fq-line)' }}>
          <div className="flex items-center gap-1.5 px-4 py-2.5" style={{ borderBottom: '1px solid var(--fq-line)', background: 'var(--fq-app)' }}>
            <div className="w-2.5 h-2.5 rounded-full bg-[#ff5f57]" />
            <div className="w-2.5 h-2.5 rounded-full bg-[#febc2e]" />
            <div className="w-2.5 h-2.5 rounded-full bg-[#28c840]" />
            <span className="ml-2 text-xs tracking-wider text-fq-muted">flasqo / prod-gate / live-log</span>
            <div className="ml-auto flex items-center gap-1.5">
              <div className="w-1.5 h-1.5 rounded-full bg-fq-pass animate-pulse" />
              <span className="text-xs text-fq-pass">running</span>
            </div>
          </div>
          <div className="p-4 overflow-y-auto" style={{ height: 420 }}>
            {logs.map((l, i) => {
              const isSection = l.trim().startsWith('\n') || l.includes('━');
              const isError   = l.includes('✗') || l.includes('CRITICAL');
              const isWarn    = l.includes('⚠') || l.includes('WARN');
              const isSuccess = l.includes('✓') || l.includes('PASS');
              const isGate    = l.includes('GATE DECISION');
              return (
                <div key={i} className="leading-relaxed"
                  style={{
                    color: isGate ? 'var(--fq-shield)'
                         : isError ? 'var(--fq-fail)'
                         : isWarn  ? 'var(--fq-warn)'
                         : isSuccess ? 'var(--fq-pass)'
                         : l.startsWith('[') && l.indexOf(']') < 12 ? 'var(--fq-muted)'
                         : 'var(--fq-muted)',
                    marginTop: isSection ? '12px' : undefined,
                    fontWeight: isGate ? '700' : undefined,
                  }}>
                  {l}
                </div>
              );
            })}
            <div ref={logsEndRef} />
            {currentSuite && (
              <div className="flex items-center gap-1 mt-2" style={{ color: 'var(--fq-muted)' }}>
                <span>&gt;</span>
                <span className="inline-block w-1.5 h-3 ml-0.5 animate-pulse" style={{ background: 'var(--fq-selected)' }} />
              </div>
            )}
          </div>
        </div>
      </div>

      <style>{`
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        @keyframes loadPulse { 0%,100% { opacity: 0.6; } 50% { opacity: 1; } }
      `}</style>
    </div>
  );

  // ─── Report Phase ──────────────────────────────────────────────────────────
  const renderReport = () => {
    if (!report) return null;
    const { score, decision, results, findings } = report;
    const criticals = findings.filter(f => f.severity === 'CRITICAL');
    const warnings  = findings.filter(f => f.severity === 'WARN');
    const ringDash  = 2 * Math.PI * 52;
    const ringOffset = ringDash * (1 - score / 100);

    return (
      <div className="space-y-5">
        {/* Score header */}
        <Card>
          <div className="px-4 py-4">
            <div className="flex flex-col sm:flex-row items-center gap-6">
              {/* Score ring */}
              <div className="relative flex-shrink-0">
                <svg width={130} height={130} viewBox="0 0 130 130">
                  <circle cx={65} cy={65} r={52} fill="none" stroke="var(--fq-raised)" strokeWidth={10} />
                  <circle cx={65} cy={65} r={52} fill="none"
                    stroke={scoreColor(score)} strokeWidth={10}
                    strokeDasharray={ringDash} strokeDashoffset={ringOffset}
                    strokeLinecap="round"
                    style={{ transform: 'rotate(-90deg)', transformOrigin: '65px 65px', transition: 'stroke-dashoffset 1.2s ease-out', filter: `drop-shadow(0 0 8px color-mix(in srgb, ${scoreColor(score)} 44%, transparent))` }}
                  />
                  <text x={65} y={60} textAnchor="middle" fill={scoreColor(score)} fontSize={28} fontWeight={800} fontFamily="monospace">{score}</text>
                  <text x={65} y={76} textAnchor="middle" fill="var(--fq-muted)" fontSize={10} fontFamily="monospace">/100</text>
                </svg>
              </div>

              {/* Decision + stats */}
              <div className="flex-1 w-full">
                <div className="inline-flex items-center gap-2.5 px-5 py-2.5 rounded mb-4"
                  style={{ background: decision.bg, border: `1px solid ${decision.border}` }}>
                  <div className="w-2 h-2 rounded-full animate-pulse" style={{ background: decision.color }} />
                  <span className="text-[13px] font-semibold tracking-wider" style={{ color: decision.color }}>{decision.label}</span>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  {[
                    { label: 'Critical', value: criticals.length, color: 'var(--fq-fail)' },
                    { label: 'Warnings', value: warnings.length, color: 'var(--fq-warn)' },
                    { label: 'Suites Run', value: selectedSuites.length, color: 'var(--fq-link)' },
                  ].map(stat => (
                    <div key={stat.label} className="rounded px-3 py-2.5 text-center"
                      style={{ background: 'var(--fq-panel)', border: '1px solid var(--fq-line)' }}>
                      <div className="text-[13px] font-semibold font-mono" style={{ color: stat.color }}>{stat.value}</div>
                      <div className="text-[13px] text-fq-muted mt-0.5">{stat.label}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Actions */}
              <div className="flex sm:flex-col gap-2 flex-shrink-0">
                <button onClick={() => { setPhase('config'); }}
                  className="flex items-center gap-1.5 px-4 py-2 rounded text-[13px] font-mono text-fq-muted transition-all hover:text-fq-soft"
                  style={{ background: 'var(--fq-raised)', border: '1px solid var(--fq-line)' }}>
                  <RefreshCw size={12} /> Re-run
                </button>
                <button onClick={loadNewSuite}
                  className="flex items-center gap-1.5 px-4 py-2 rounded text-[13px] font-mono text-fq-pass transition-all hover:text-fq-pass"
                  style={{ background: 'var(--fq-pass-bg)', border: '1px solid var(--fq-pass)' }}>
                  <Plus size={12} /> New Suite
                </button>
                <button onClick={() => {
                  const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
                  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `prod-gate-${Date.now()}.json` });
                  a.click();
                }}
                  className="flex items-center gap-1.5 px-4 py-2 rounded text-[13px] font-mono text-fq-link transition-all hover:text-fq-link"
                  style={{ background: 'var(--fq-info-bg)', border: '1px solid var(--fq-focus)' }}>
                  <Download size={12} /> Export
                </button>
              </div>
            </div>
          </div>
        </Card>

        {/* Suite breakdown */}
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          {selectedSuites.map(id => {
            const suite = SUITES.find(s => s.id === id);
            const r     = results[id];
            const SIcon = suite?.icon || Activity;
            if (!r) return null;
            return (
              <div key={id} className="rounded overflow-hidden"
                style={{ background: 'var(--fq-app)', border: `1px solid color-mix(in srgb, ${statusColor(r.status)} 15%, transparent)` }}>
                <div className="h-0.5" style={{ background: `var(--fq-action)${suite?.color}, color-mix(in srgb, ${suite?.color} 50%, transparent))` }} />
                <div className="p-3 text-center">
                  <div className="w-8 h-8 rounded mx-auto mb-2 flex items-center justify-center"
                    style={{ background: `color-mix(in srgb, ${suite?.color} 13%, transparent)` }}>
                    <SIcon size={15} style={{ color: suite?.color }} />
                  </div>
                  <div className="text-[13px] font-semibold font-mono" style={{ color: scoreColor(r.score) }}>{r.score}</div>
                  <div className="text-[13px] font-mono mt-0.5" style={{ color: statusColor(r.status) }}>{r.status}</div>
                  <div className="text-[13px] text-fq-muted mt-1 truncate">{suite?.name}</div>
                  {r.summary && <div className="text-[13px] text-fq-muted mt-1 leading-tight truncate">{r.summary}</div>}
                </div>
              </div>
            );
          })}
        </div>

        {/* Findings */}
        {findings.length > 0 && (
          <Card>
            <div className="px-5 py-4">
              <div className="flex items-center gap-2.5 mb-4">
                <AlertTriangle size={15} className="text-fq-warn" />
                <span className="text-[13px] font-semibold text-fq-soft">Findings</span>
                <span className="text-xs font-mono text-fq-muted">{findings.length} total</span>
              </div>
              <div className="space-y-2">
                {[...criticals, ...warnings].map((f, i) => (
                  <div key={i} className="flex items-start gap-3 rounded px-3 py-2.5"
                    style={{
                      background: f.severity === 'CRITICAL' ? 'var(--fq-fail-bg)' : 'var(--fq-warn-bg)',
                      border: `1px solid ${f.severity === 'CRITICAL' ? 'var(--fq-fail-line)' : 'var(--fq-warn)'}`,
                    }}>
                    <span className="text-xs font-semibold font-mono px-1.5 py-0.5 rounded flex-shrink-0 mt-0.5"
                      style={{
                        background: f.severity === 'CRITICAL' ? 'var(--fq-fail-bg)' : 'var(--fq-warn-bg)',
                        color: f.severity === 'CRITICAL' ? 'var(--fq-fail)' : 'var(--fq-warn)',
                      }}>
                      {f.severity}
                    </span>
                    <span className="text-[13px] text-fq-muted">{f.message}</span>
                  </div>
                ))}
              </div>
            </div>
          </Card>
        )}

        {/* Detailed Suite Results */}
        <div className="space-y-3">
          {selectedSuites.map(id => {
            const suite = SUITES.find(s => s.id === id);
            const r     = results[id];
            const SIcon = suite?.icon || Activity;
            if (!r || !r.tests?.length) return null;
            return (
              <Card key={id}>
                <div className="px-5 py-4">
                  <div className="flex items-center gap-2.5 mb-3">
                    <div className="w-6 h-6 rounded flex items-center justify-center"
                      style={{ background: `color-mix(in srgb, ${suite?.color} 13%, transparent)` }}>
                      <SIcon size={13} style={{ color: suite?.color }} />
                    </div>
                    <span className="text-[13px] font-semibold text-fq-soft">{suite?.name}</span>
                    <span className="ml-auto text-[13px] font-mono font-semibold" style={{ color: scoreColor(r.score) }}>{r.score}/100</span>
                  </div>
                  <div className="space-y-1.5">
                    {r.tests.map((t, ti) => (
                      <div key={ti} className="flex items-center gap-3 rounded px-3 py-1.5"
                        style={{ background: 'var(--fq-panel)', border: '1px solid var(--fq-line)' }}>
                        <div className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: statusColor(t.status) }} />
                        <span className="text-[13px] text-fq-muted flex-1 truncate">{t.name}</span>
                        {t.latency > 0 && <span className="text-xs font-mono text-fq-muted">{t.latency}ms</span>}
                        <span className="text-xs font-mono font-semibold flex-shrink-0" style={{ color: statusColor(t.status) }}>{t.status}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      </div>
    );
  };

  // ─── History Tab ────────────────────────────────────────────────────────────
  const renderHistory = () => (
    <Card>
      <div className="px-5 py-4">
        <div className="flex items-center gap-2.5 mb-4">
          <History size={15} className="text-fq-muted" />
          <span className="text-[13px] font-semibold text-fq-soft">Gate Run History</span>
          <span className="text-xs font-mono text-fq-muted">last 20 runs</span>
        </div>
        {histLoading ? (
          <div className="flex items-center gap-2 py-4 text-fq-muted text-[13px] font-mono">
            <Loader size={13} style={{ animation: 'spin 1s linear infinite' }} /> Loading...
          </div>
        ) : history.length === 0 ? (
          <p className="text-[13px] font-mono text-fq-muted py-4">no gate runs yet — run your first gate above</p>
        ) : (
          <div className="space-y-2">
            {history.map(s => {
              const dec = s.gateDecision === 'DEPLOY READY' ? 'var(--fq-pass)'
                        : s.gateDecision === 'NEEDS ATTENTION' ? 'var(--fq-warn)' : 'var(--fq-fail)';
              return (
                <div key={s.sessionId} className="flex items-center gap-4 rounded px-4 py-3"
                  style={{ background: 'var(--fq-panel)', border: '1px solid var(--fq-line)' }}>
                  <div className="text-[13px] font-semibold font-mono w-10 flex-shrink-0" style={{ color: scoreColor(s.score) }}>
                    {s.score}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-[13px] font-mono text-fq-muted truncate">{s.profileName || s.baseUrl}</div>
                    <div className="text-xs font-mono text-fq-muted truncate">{s.baseUrl}</div>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <div className="w-1.5 h-1.5 rounded-full" style={{ background: dec }} />
                    <span className="text-[13px] font-mono font-semibold hidden sm:block" style={{ color: dec }}>{s.gateDecision}</span>
                  </div>
                  <div className="text-[13px] font-mono text-fq-muted flex-shrink-0">
                    {new Date(s.executedAt).toLocaleDateString()}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <style>{`@keyframes spin { from{transform:rotate(0deg)} to{transform:rotate(360deg)} }`}</style>
      </div>
    </Card>
  );

  // ─── Main Layout ────────────────────────────────────────────────────────────
  return (
    <Page
      bare
      title="Release"
      subtitle={`Production Gate · ${profile.baseUrl || 'no environment configured'}`}
      actions={<AreaTabs tabs={RELEASE_AREA_TABS} />}
    >
      {/* Page hero */}
      <div className="max-w-7xl mx-auto px-4 pt-5 pb-4">
        <div className="flex items-end justify-between mb-6">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <div className="w-1.5 h-1.5 rounded-full bg-fq-action animate-pulse" />
              <span className="text-xs font-mono text-fq-link tracking-widest uppercase">Production Simulation</span>
            </div>
            <h1 className="text-[13px] font-semibold text-fq-text">Production Gate</h1>
            <p className="text-[13px] text-fq-muted mt-1">Test your APIs exactly as they'd behave in production — before you deploy.</p>
          </div>

          {/* Phase indicator */}
          <div className="hidden sm:flex items-center gap-1">
            {[
              { id: 'config',  label: 'Config'  },
              { id: 'running', label: 'Running' },
              { id: 'report',  label: 'Report'  },
            ].map((p, i) => (
              <React.Fragment key={p.id}>
                {i > 0 && <div className="w-5 h-px" style={{ background: phase === p.id || (phase === 'report' && i < 2) ? 'var(--fq-action)' : 'var(--fq-raised)' , color: phase === p.id || (phase === 'report' && i < 2) ? 'var(--fq-on-action)' : 'var(--fq-muted)'}} />}
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[13px] font-mono transition-all"
                  style={{
                    background: phase === p.id ? 'var(--fq-info-bg)' : 'var(--fq-panel)',
                    border: `1px solid ${phase === p.id ? 'var(--fq-focus)' : 'var(--fq-line)'}`,
                    color: phase === p.id ? 'var(--fq-link)' : 'var(--fq-text)',
                  }}>
                  {phase === p.id && <div className="w-1 h-1 rounded-full bg-fq-action animate-pulse" />}
                  {p.label}
                </div>
              </React.Fragment>
            ))}
          </div>
        </div>

        {/* Tabs — only show when not running */}
        {phase !== 'running' && (
          <div className="flex gap-1 mb-5">
            {[
              { id: 'run', label: 'Run Gate', icon: Play },
              { id: 'history', label: 'History', icon: History },
            ].map(tab => {
              const TIcon = tab.icon;
              return (
                <button key={tab.id} onClick={() => setActiveTab(tab.id)}
                  className="flex items-center gap-2 px-4 py-2 rounded text-[13px] font-mono transition-all"
                  style={{
                    background: activeTab === tab.id ? 'var(--fq-info-bg)' : 'var(--fq-panel)',
                    border: `1px solid ${activeTab === tab.id ? 'var(--fq-focus)' : 'var(--fq-line)'}`,
                    color: activeTab === tab.id ? 'var(--fq-link)' : 'var(--fq-muted)',
                  }}>
                  <TIcon size={12} />
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Phase content */}
        {phase === 'running' && renderRunning()}
        {phase !== 'running' && activeTab === 'run' && (
          phase === 'config' ? renderConfig() : renderReport()
        )}
        {phase !== 'running' && activeTab === 'history' && renderHistory()}
      </div>

      {/* Footer */}
      <div className="max-w-7xl mx-auto px-4 py-4 mt-4">
        <div className="flex items-center justify-between pt-4" style={{ borderTop: '1px solid var(--fq-line)' }}>
          <p className="text-xs font-mono text-fq-muted">Flasqo Production Gate · by EvoluneEdgeTech</p>
          <p className="text-xs font-mono text-fq-muted">
            {profile.baseUrl ? `target: ${profile.baseUrl}` : 'no target configured'}
          </p>
        </div>
      </div>
    </Page>
  );
}
