import React, { useState, useEffect, useRef } from 'react';
import {
  CheckCircle, XCircle, Zap, Clock, Activity, AlertTriangle,
  Home, ArrowLeft, Github, Play, Loader, Plus, Trash2, Edit3,
  Server, Database, Globe, Shield
} from 'lucide-react';
import GitHubIntegration from './GitHubIntegration.jsx';
import { saveTestRun } from './testHistoryUtils.js';
import RecentRuns from './RecentRuns.jsx';
import { apiFetch } from './lib/api.js';
import ModuleLayout from './components/ModuleLayout';
import ApiProfileBar from './components/ApiProfileBar.jsx';
import AreaTabs from './components/AreaTabs.jsx';
import { SCAN_AREA_TABS } from './lib/areas.js';
import { useLocation } from 'react-router-dom';

const SmokeTestingApp = ({ user, onLogout }) => {

  // ─── State (unchanged) ────────────────────────────────────────────────────
  const [endpoints, setEndpoints] = useState([
    { id: 1, name: 'Health Check', url: '', method: 'GET', maxTime: 2000, critical: true },
    { id: 2, name: 'API Status',   url: '', method: 'GET', maxTime: 2000, critical: true }
  ]);
  // Authentication for every check: a saved API, or the credentials carried
  // over from Discover (held in memory only — never written to localStorage).
  const location = useLocation();
  const [auth, setAuth] = useState(() => location.state?.auth || { type: 'none' });
  const [isRunning,        setIsRunning]        = useState(false);
  const [progress,         setProgress]         = useState(0);
  const [results,          setResults]          = useState(null);
  const [logs,             setLogs]             = useState([]);
  const [showGitHub,       setShowGitHub]       = useState(false);
  const [activeTab,        setActiveTab]        = useState('results');
  const [selectedIds,      setSelectedIds]      = useState(new Set());
  const [editingEndpoint,  setEditingEndpoint]  = useState(null);
  const [endpointForm,     setEndpointForm]     = useState({
    name: '', url: '', method: 'GET', maxTime: 2000,
    critical: true, headers: '', expectedStatus: 200
  });
  const [nlTestInput,  setNlTestInput]  = useState('');
  const [nlGenerating, setNlGenerating] = useState(false);

  const logsEndRef = useRef(null);

  // ─── Effects (unchanged) ──────────────────────────────────────────────────
  // Runs once per visit. The guard matters: the hand-off from Discover is
  // consumed (removed) on first read, so a second run of this effect would fall
  // through to the saved state and overwrite the endpoints just handed over.
  const loadedOnce = useRef(false);
  useEffect(() => {
    if (loadedOnce.current) return;
    loadedOnce.current = true;
    const discoveryDataStr = localStorage.getItem('discoveryData');
    if (discoveryDataStr) {
      try {
        const discoveryData = JSON.parse(discoveryDataStr);
        if (discoveryData.endpoints?.length > 0) {
          setEndpoints(discoveryData.endpoints);
          setSelectedIds(new Set(discoveryData.endpoints.map(ep => ep.id)));
          addLog(`Loaded ${discoveryData.endpoints.length} endpoints from Discover`, 'success');
          localStorage.removeItem('discoveryData');
          return;
        }
      } catch (e) { console.error(e); }
    }
    const savedState = localStorage.getItem('smokeTestingState');
    if (savedState) {
      try {
        const state = JSON.parse(savedState);
        if (state.endpoints?.length > 0) {
          setEndpoints(state.endpoints);
          setSelectedIds(new Set(state.endpoints.map(ep => ep.id)));
        }
        if (state.results) setResults(state.results);
      } catch (e) { console.error(e); }
    }
  }, []);

  useEffect(() => {
    localStorage.setItem('smokeTestingState', JSON.stringify({ endpoints, results, savedAt: new Date().toISOString() }));
  }, [endpoints, results]);

  useEffect(() => { logsEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [logs]);

  // ─── Logic (unchanged) ────────────────────────────────────────────────────
  const handleGenerateFromNL = async () => {
    if (!nlTestInput.trim()) return;
    setNlGenerating(true);
    try {
      const response = await apiFetch('/generate-test-from-nl', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description: nlTestInput, base_url: 'http://api.example.com' })
      });
      if (!response.ok) throw new Error('Failed to generate');
      const data = await response.json();
      setEndpointForm({ name: data.description, url: data.endpoint || '', method: data.method || 'GET',
        maxTime: 2000, critical: true, headers: '', expectedStatus: data.expected_status || 200 });
      setNlTestInput('');
      addLog('Test generated from AI — review and save', 'success');
    } catch (error) { addLog(`Error: ${error.message}`, 'error'); }
    finally { setNlGenerating(false); }
  };

  const addLog = (message, type = 'info') => {
    const timestamp = new Date().toLocaleTimeString('en-US', { hour12: false });
    setLogs(prev => [...prev, { timestamp, message, type }]);
  };

  const handleSaveEndpoint = () => {
    if (!endpointForm.name.trim() || !endpointForm.url.trim()) {
      addLog('Endpoint name and URL are required', 'error'); return;
    }
    if (editingEndpoint !== null) {
      setEndpoints(endpoints.map(ep => ep.id === editingEndpoint ? { ...endpointForm, id: editingEndpoint } : ep));
      addLog(`Updated: ${endpointForm.name}`, 'success');
    } else {
      const newId = Date.now();
      setEndpoints([...endpoints, { ...endpointForm, id: newId }]);
      setSelectedIds(prev => new Set([...prev, newId]));
      addLog(`Added: ${endpointForm.name}`, 'success');
    }
    setEndpointForm({ name: '', url: '', method: 'GET', maxTime: 2000, critical: true, headers: '', expectedStatus: 200 });
    setEditingEndpoint(null);
  };

  const handleEditEndpoint = (endpoint) => { setEndpointForm(endpoint); setEditingEndpoint(endpoint.id); };
  const handleDeleteEndpoint = (id) => {
    setEndpoints(endpoints.filter(ep => ep.id !== id));
    setSelectedIds(prev => { const next = new Set(prev); next.delete(id); return next; });
    addLog('Endpoint removed', 'info');
  };

  const runSmokeTests = async () => {
    const validEndpoints = endpoints.filter(ep => ep.url.trim() !== '' && selectedIds.has(ep.id));
    if (validEndpoints.length === 0) { addLog('No endpoints selected. Check at least one endpoint to run.', 'error'); return; }
    setIsRunning(true); setProgress(0); setResults(null); setLogs([]);
    addLog(`Starting Smoke Tests — ${validEndpoints.length} endpoints`, 'info');
    const startTime = performance.now();
    const testResults = [];
    let passedCount = 0, failedCount = 0, criticalFailures = 0;
    try {
      // The server makes the requests, so CORS on the target does not matter and
      // saved-API credentials (which never reach the browser) can be used.
      setProgress(15);
      const response = await apiFetch('/smoke/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoints: validEndpoints, auth_config: auth }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error((data && typeof data.detail === 'string' && data.detail) || `The checks could not be run (HTTP ${response.status}).`);
      }
      data.tests.forEach((result) => {
        testResults.push(result);
        if (result.passed) { passedCount++; addLog(`${result.name}: ${result.message}`, 'success'); }
        else { failedCount++; if (result.critical) criticalFailures++; addLog(`${result.name}: ${result.message}`, 'error'); }
      });
      const totalTime = data.totalTime || ((performance.now() - startTime) / 1000).toFixed(2);
      const avgResponseTime = (testResults.reduce((sum, r) => sum + parseFloat(r.responseTime), 0) / testResults.length).toFixed(2);
      const maxResponseTime = Math.max(...testResults.map(r => parseFloat(r.responseTime))).toFixed(2);
      const passRate = ((passedCount / testResults.length) * 100).toFixed(2);
      const overallStatus = criticalFailures === 0 && failedCount === 0 ? 'PASS' : criticalFailures > 0 ? 'CRITICAL_FAIL' : 'FAIL';
      const finalResults = { totalTests: testResults.length, passed: passedCount, failed: failedCount,
        criticalFailures, passRate, totalTime, avgResponseTime, maxResponseTime, tests: testResults, overallStatus,
        timestamp: new Date().toISOString() };
      setResults(finalResults);
      saveTestRun({ module: 'smoke', apiUrl: endpoints[0]?.url || 'multiple endpoints',
        totalTests: finalResults.totalTests, passed: finalResults.passed, failed: finalResults.failed,
        durationMs: Math.round(parseFloat(totalTime) * 1000), overallStatus: overallStatus === 'PASS' ? 'PASS' : 'FAIL' });
      if (overallStatus === 'PASS') addLog(`All smoke tests passed! (${totalTime}s)`, 'success');
      else if (overallStatus === 'CRITICAL_FAIL') addLog(`CRITICAL FAILURE: ${criticalFailures} critical endpoint(s) failed`, 'error');
      else addLog(`Some tests failed but no critical failures (${totalTime}s)`, 'warning');
      setActiveTab('results');
    } catch (error) { addLog(`Test execution error: ${error.message}`, 'error'); }
    setIsRunning(false); setProgress(100);
  };

  const loadPreset = (preset) => {
    if (preset === 'api') {
      setEndpoints([
        { id: 1, name: 'Health Check', url: 'https://jsonplaceholder.typicode.com/', method: 'GET', maxTime: 2000, critical: true, headers: '', expectedStatus: 200 },
        { id: 2, name: 'Users API', url: 'https://jsonplaceholder.typicode.com/users/1', method: 'GET', maxTime: 2000, critical: true, headers: '', expectedStatus: 200 },
        { id: 3, name: 'Posts API', url: 'https://jsonplaceholder.typicode.com/posts/1', method: 'GET', maxTime: 2000, critical: false, headers: '', expectedStatus: 200 }
      ]);
      addLog('Loaded REST API preset', 'info');
    } else if (preset === 'microservices') {
      setEndpoints([
        { id: 1, name: 'Gateway Health',         url: '', method: 'GET', maxTime: 1000, critical: true,  headers: '', expectedStatus: 200 },
        { id: 2, name: 'Auth Service',            url: '', method: 'GET', maxTime: 1500, critical: true,  headers: '', expectedStatus: 200 },
        { id: 3, name: 'User Service',            url: '', method: 'GET', maxTime: 1500, critical: true,  headers: '', expectedStatus: 200 },
        { id: 4, name: 'Payment Service',         url: '', method: 'GET', maxTime: 2000, critical: true,  headers: '', expectedStatus: 200 },
        { id: 5, name: 'Notification Service',    url: '', method: 'GET', maxTime: 2000, critical: false, headers: '', expectedStatus: 200 }
      ]);
      addLog('Loaded microservices preset (add your URLs)', 'info');
    }
  };

  // ─── Helpers ──────────────────────────────────────────────────────────────
  const validCount = endpoints.filter(ep => ep.url.trim() !== '').length;
  const selectedValidCount = endpoints.filter(ep => ep.url.trim() !== '' && selectedIds.has(ep.id)).length;
  const allSelected = validCount > 0 && endpoints.filter(ep => ep.url.trim() !== '').every(ep => selectedIds.has(ep.id));
  const toggleSelectAll = () => {
    const validEps = endpoints.filter(ep => ep.url.trim() !== '');
    if (allSelected) setSelectedIds(prev => { const next = new Set(prev); validEps.forEach(ep => next.delete(ep.id)); return next; });
    else setSelectedIds(prev => new Set([...prev, ...validEps.map(ep => ep.id)]));
  };
  const toggleSelect = (id) => setSelectedIds(prev => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next; });
  const overallColor = results
    ? results.overallStatus === 'PASS' ? 'var(--fq-pass)' : results.overallStatus === 'CRITICAL_FAIL' ? 'var(--fq-fail)' : 'var(--fq-warn)'
    : null;

  const logColor = (type) => {
    if (type === 'error')   return 'var(--fq-fail)';
    if (type === 'warning') return 'var(--fq-warn)';
    if (type === 'success') return 'var(--fq-pass)';
    return 'var(--fq-muted)';
  };

  const methodColor = (m) => {
    const map = { GET: 'var(--fq-pass)', POST: 'var(--fq-link)', PUT: 'var(--fq-warn)', DELETE: 'var(--fq-fail)', PATCH: 'var(--fq-shield)', HEAD: 'var(--fq-link)' };
    return map[m] || 'var(--fq-muted)';
  };

  // ─── Shared card style ─────────────────────────────────────────────────────
  const card = {
    background: 'var(--fq-app)',
    border: '1px solid var(--fq-line)',
    borderRadius: 6,
    overflow: 'hidden',
  };

  const inputStyle = {
    background: 'var(--fq-raised)',
    border: '1px solid var(--fq-line)',
    borderRadius: 8,
    color: 'var(--fq-text)',
    padding: '9px 12px',
    fontSize: 14,
    width: '100%',
    outline: 'none',
    fontFamily: 'var(--font-fq-mono)',
  };

  const labelStyle = { display: 'block', fontSize: 13, fontWeight: 500, color: 'var(--fq-text)', marginBottom: 6 };

  // ─── Render ────────────────────────────────────────────────────────────────
  return (
    <ModuleLayout
      title="Scan"
      headerControls={<AreaTabs tabs={SCAN_AREA_TABS} />}
      subtitle={validCount > 0 ? `${validCount} endpoint${validCount > 1 ? 's' : ''} configured` : 'no endpoints configured'}
      user={user}
      onLogout={onLogout}
    >
      {/* ── Page Content ── */}
      <div className="max-w-7xl mx-auto px-4 pt-5 pb-6">

        {/* Hero row */}
        <div className="mb-6">
          <div className="flex items-center gap-2 mb-1.5">
            <div className="w-1.5 h-1.5 rounded-full bg-fq-pass animate-pulse" />
            <span className="text-xs font-mono text-fq-pass tracking-widest uppercase">Health Check Suite</span>
          </div>
          <div className="flex items-end justify-between flex-wrap gap-3">
            <div>
              <h1 className="text-[13px] font-semibold text-fq-text">Health checks</h1>
              <p className="text-[13px] text-fq-muted mt-0.5">Quick go/no-go health checks for critical API endpoints before every deploy.</p>
            </div>
            {/* Quick stat badges */}
            <div className="flex items-center gap-2 flex-wrap">
              {[
                { label: 'Fast Execution', sub: '< 30s',      color: 'var(--fq-pass)' },
                { label: 'Critical Checks', sub: 'must-pass',  color: 'var(--fq-link)' },
                { label: 'Deploy Gate',     sub: 'pass/fail',  color: 'var(--fq-shield)' },
              ].map(b => (
                <div key={b.label} className="rounded px-3 py-1.5 text-center"
                  style={{ background: 'var(--fq-panel)', border: '1px solid var(--fq-line)' }}>
                  <div className="text-xs font-semibold font-mono" style={{ color: b.color }}>{b.sub}</div>
                  <div className="text-[11px] text-fq-muted mt-0.5">{b.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* ── Main grid ── */}
        <div className="grid grid-cols-1 lg:grid-cols-[1fr,400px] gap-5">

          {/* ─── LEFT: Config ─── */}
          <div className="space-y-4">

            {/* Presets */}
            <div style={card}>
              <div className="px-5 py-3.5 flex items-center gap-2.5" style={{ borderBottom: '1px solid var(--fq-line)' }}>
                <Globe size={15} className="text-fq-pass" />
                <span className="text-[13px] font-semibold text-fq-soft">Quick Presets</span>
              </div>
              <div className="p-4 grid grid-cols-2 gap-2.5">
                <button onClick={() => loadPreset('api')}
                  className="flex items-center gap-2 px-4 py-2.5 rounded text-[13px] font-mono transition-all hover:text-fq-pass"
                  style={{ background: 'var(--fq-pass-bg)', border: '1px solid var(--fq-pass)', color: 'var(--fq-pass)' }}>
                  <Server size={14} /> REST API
                </button>
                <button onClick={() => loadPreset('microservices')}
                  className="flex items-center gap-2 px-4 py-2.5 rounded text-[13px] font-mono transition-all hover:text-fq-link"
                  style={{ background: 'var(--fq-info-bg)', border: '1px solid var(--fq-focus)', color: 'var(--fq-link)' }}>
                  <Database size={14} /> Microservices
                </button>
              </div>
            </div>

            {/* AI Generate */}
            <div style={card}>
              <div className="px-5 py-3.5 flex items-center gap-2.5" style={{ borderBottom: '1px solid var(--fq-line)' }}>
                <span className="text-[13px]">✦</span>
                <span className="text-[13px] font-semibold text-fq-soft">AI Generate from Description</span>
                <span className="text-xs font-mono px-2 py-0.5 rounded-full ml-auto"
                  style={{ background: 'var(--fq-info-bg)', color: 'var(--fq-shield)', border: '1px solid var(--fq-line-strong)' }}>
                  AI
                </span>
              </div>
              <div className="p-4 flex gap-2">
                <input type="text" value={nlTestInput} onChange={e => setNlTestInput(e.target.value)}
                  onKeyPress={e => e.key === 'Enter' && handleGenerateFromNL()}
                  placeholder='"Check if auth endpoint returns 200"'
                  disabled={nlGenerating}
                  style={{ ...inputStyle, flex: 1 }}
                />
                <button onClick={handleGenerateFromNL} disabled={nlGenerating || !nlTestInput.trim()}
                  className="flex items-center gap-1.5 px-3 py-2 rounded text-[13px] font-mono transition-all flex-shrink-0"
                  style={{ background: 'var(--fq-info-bg)', border: '1px solid var(--fq-line-strong)', color: 'var(--fq-shield)', opacity: (!nlTestInput.trim() || nlGenerating) ? 0.4 : 1 }}>
                  {nlGenerating ? <Loader size={12} style={{ animation: 'spin 1s linear infinite' }} /> : '✦'}
                  {nlGenerating ? 'Generating…' : 'Generate'}
                </button>
              </div>
            </div>

            <ApiProfileBar
              baseUrl={endpoints.find((ep) => (ep.url || '').trim())?.url || ''}
              auth={auth}
              urlLabel="first endpoint"
              onUse={({ baseUrl, auth: saved }) => {
                setAuth(saved);
                if (baseUrl && !endpoints.some((ep) => (ep.url || '').trim())) {
                  setEndpoints((prev) => prev.map((ep, i) => (i === 0 ? { ...ep, url: baseUrl } : ep)));
                }
              }}
              onClear={() => setAuth({ type: 'none' })}
            />
            {auth.type !== 'none' && auth.type !== 'profile' && (
              <p className="text-xs text-fq-muted -mt-1">
                Checks are sent with the {auth.type === 'api_key' ? 'API key' : auth.type} credentials carried over from Discover.
                They are kept for this visit only; save the API above to reuse them.
              </p>
            )}

            {/* Endpoint Form */}
            <div style={card}>
              <div className="px-5 py-3.5 flex items-center justify-between" style={{ borderBottom: '1px solid var(--fq-line)' }}>
                <div className="flex items-center gap-2.5">
                  <Plus size={15} className="text-fq-pass" />
                  <span className="text-[13px] font-semibold text-fq-soft">
                    {editingEndpoint !== null ? 'Edit Endpoint' : 'Add Endpoint'}
                  </span>
                </div>
                {editingEndpoint !== null && (
                  <button onClick={() => { setEditingEndpoint(null); setEndpointForm({ name:'',url:'',method:'GET',maxTime:2000,critical:true,headers:'',expectedStatus:200 }); }}
                    className="text-xs font-mono text-fq-muted hover:text-fq-soft transition-colors">cancel</button>
                )}
              </div>
              <div className="p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label style={labelStyle}>Endpoint Name *</label>
                    <input value={endpointForm.name} onChange={e => setEndpointForm({...endpointForm, name: e.target.value})}
                      placeholder="e.g., Health Check" style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>URL *</label>
                    <input value={endpointForm.url} onChange={e => setEndpointForm({...endpointForm, url: e.target.value})}
                      placeholder="https://api.example.com/health" style={inputStyle} />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label style={labelStyle}>Method</label>
                    <select value={endpointForm.method} onChange={e => setEndpointForm({...endpointForm, method: e.target.value})}
                      style={{ ...inputStyle, cursor: 'pointer', background: 'var(--fq-app)' }}>
                      {['GET','POST','PUT','DELETE','HEAD'].map(m => (
                        <option key={m} style={{ background: 'var(--fq-app)', color: 'var(--fq-text)' }}>{m}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={labelStyle}>Expected Status</label>
                    <input type="number" value={endpointForm.expectedStatus}
                      onChange={e => setEndpointForm({...endpointForm, expectedStatus: parseInt(e.target.value)})} style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>Max Time (ms)</label>
                    <input type="number" value={endpointForm.maxTime}
                      onChange={e => setEndpointForm({...endpointForm, maxTime: parseInt(e.target.value)})} style={inputStyle} />
                  </div>
                </div>
                <div>
                  <label style={labelStyle}>Custom Headers (JSON)</label>
                  <textarea value={endpointForm.headers} onChange={e => setEndpointForm({...endpointForm, headers: e.target.value})}
                    placeholder='{"Authorization": "Bearer token"}' rows={2}
                    style={{ ...inputStyle, resize: 'none', fontFamily: 'var(--font-fq-mono)' }} />
                </div>
                <div className="flex items-center gap-2.5">
                  <div
                    onClick={() => setEndpointForm({...endpointForm, critical: !endpointForm.critical})}
                    className="w-4 h-4 rounded cursor-pointer flex items-center justify-center flex-shrink-0"
                    style={{ background: endpointForm.critical ? 'var(--fq-fail-bg)' : 'var(--fq-raised)', border: `1px solid ${endpointForm.critical ? 'var(--fq-fail-line)' : 'var(--fq-line-strong)'}` }}>
                    {endpointForm.critical && <div className="w-2 h-2 rounded-sm bg-fq-fail" />}
                  </div>
                  <span className="text-[13px] text-fq-soft">Critical endpoint — failure blocks deployment</span>
                </div>
                <button onClick={handleSaveEndpoint}
                  className="w-full py-2.5 rounded text-[13px] font-semibold text-fq-on-action flex items-center justify-center gap-2"
                  style={{ background: 'var(--fq-action)', boxShadow: 'none' }}>
                  {editingEndpoint !== null ? 'Update Endpoint' : 'Save Endpoint'}
                </button>
              </div>
            </div>

            {/* Endpoint List + Run */}
            <div style={card}>
              <div className="px-5 py-3.5 flex items-center justify-between" style={{ borderBottom: '1px solid var(--fq-line)' }}>
                <div className="flex items-center gap-2.5">
                  <Activity size={15} className="text-fq-pass" />
                  <span className="text-[13px] font-semibold text-fq-soft">Endpoints</span>
                  <span className="text-xs font-mono px-1.5 py-0.5 rounded"
                    style={{ background: 'var(--fq-pass-bg)', color: 'var(--fq-pass)', border: '1px solid var(--fq-pass)' }}>
                    {validCount} ready
                  </span>
                </div>
                {validCount > 0 && (
                  <button onClick={toggleSelectAll} className="flex items-center gap-1.5 text-xs font-mono text-fq-muted hover:text-fq-soft transition-colors">
                    <div className="w-4 h-4 rounded flex items-center justify-center flex-shrink-0"
                      style={{ background: allSelected ? 'var(--fq-pass-bg)' : 'var(--fq-raised)', border: `1px solid ${allSelected ? 'var(--fq-pass)' : 'var(--fq-line-strong)'}` }}>
                      {allSelected && <div className="w-2 h-2 rounded-sm bg-fq-pass" />}
                    </div>
                    {allSelected ? 'Deselect all' : `Select all`}
                  </button>
                )}
              </div>
              <div className="p-4 space-y-2 max-h-72 overflow-y-auto">
                {endpoints.map(ep => (
                  <div key={ep.id} className="flex items-start gap-3 rounded px-3 py-2.5"
                    style={{ background: selectedIds.has(ep.id) ? 'var(--fq-pass-bg)' : 'var(--fq-panel)', border: `1px solid ${selectedIds.has(ep.id) ? 'var(--fq-pass)' : 'var(--fq-line)'}`, transition: 'background 0.15s, border-color 0.15s' }}>
                    <div className="flex flex-col items-center gap-2 pt-0.5">
                      <div onClick={() => ep.url.trim() && toggleSelect(ep.id)}
                        className="w-4 h-4 rounded flex items-center justify-center flex-shrink-0"
                        style={{ background: selectedIds.has(ep.id) ? 'var(--fq-pass-bg)' : 'var(--fq-raised)', border: `1px solid ${selectedIds.has(ep.id) ? 'var(--fq-pass)' : 'var(--fq-line-strong)'}`, cursor: ep.url.trim() ? 'pointer' : 'not-allowed', opacity: ep.url.trim() ? 1 : 0.4 }}>
                        {selectedIds.has(ep.id) && <div className="w-2 h-2 rounded-sm bg-fq-pass" />}
                      </div>
                      <span className="text-xs font-semibold font-mono px-1.5 py-0.5 rounded"
                        style={{ background: `color-mix(in srgb, ${methodColor(ep.method)} 13%, transparent)`, color: methodColor(ep.method) }}>
                        {ep.method}
                      </span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[13px] font-semibold text-fq-soft truncate">{ep.name}</span>
                        {ep.critical && (
                          <span className="text-[11px] font-mono px-1.5 py-0.5 rounded flex-shrink-0"
                            style={{ background: 'var(--fq-fail-bg)', color: 'var(--fq-fail)', border: '1px solid var(--fq-fail-line)' }}>
                            CRITICAL
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-mono text-fq-muted truncate mt-0.5">
                        {ep.url || <span style={{ color: 'var(--fq-warn)' }}>No URL set</span>}
                      </div>
                      <div className="text-[11px] font-mono text-fq-muted mt-0.5">
                        max {ep.maxTime}ms · expect {ep.expectedStatus}
                      </div>
                    </div>
                    <div className="flex gap-1 flex-shrink-0">
                      <button onClick={() => handleEditEndpoint(ep)}
                        className="p-1.5 rounded text-fq-muted hover:text-fq-soft transition-colors"
                        style={{ border: '1px solid var(--fq-line)' }}>
                        <Edit3 size={11} />
                      </button>
                      <button onClick={() => handleDeleteEndpoint(ep.id)}
                        className="p-1.5 rounded text-fq-muted hover:text-fq-fail transition-colors"
                        style={{ border: '1px solid var(--fq-line)' }}>
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Progress bar */}
              {isRunning && (
                <div className="px-4 pb-2">
                  <div className="h-1 rounded-full overflow-hidden" style={{ background: 'var(--fq-raised)' }}>
                    <div className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${progress}%`, background: 'var(--fq-action)' }} />
                  </div>
                  <div className="text-xs font-mono text-fq-muted text-right mt-1">{progress.toFixed(0)}%</div>
                </div>
              )}

              <div className="px-4 pb-4">
                <button onClick={runSmokeTests}
                  disabled={isRunning || selectedValidCount === 0}
                  className="w-full py-2.5 rounded text-[13px] font-semibold text-fq-text flex items-center justify-center gap-2 transition-all"
                  style={{
                    background: (isRunning || selectedValidCount === 0) ? 'var(--fq-raised)' : 'var(--fq-action)', color: (isRunning || selectedValidCount === 0) ? 'var(--fq-muted)' : 'var(--fq-on-action)',
                    opacity: (isRunning || selectedValidCount === 0) ? 0.5 : 1,
                    boxShadow: (isRunning || selectedValidCount === 0) ? 'none' : 'none',
                  }}>
                  {isRunning
                    ? <><Loader size={15} style={{ animation: 'spin 1s linear infinite' }} /> Running Tests…</>
                    : <><Play size={15} /> Run {selectedValidCount} of {validCount} health check{selectedValidCount !== 1 ? 's' : ''}</>
                  }
                </button>
              </div>
            </div>
          </div>

          {/* ─── RIGHT: Results / Logs / History ─── */}
          <div className="lg:sticky lg:top-20 self-start">
            <div style={card}>
              {/* Tab bar */}
              <div className="flex items-center gap-0 px-4 pt-3" style={{ borderBottom: '1px solid var(--fq-line)' }}>
                {[
                  { id: 'results', label: 'Results' },
                  { id: 'logs',    label: `Logs ${logs.length > 0 ? `(${logs.length})` : ''}` },
                  { id: 'history', label: 'History' },
                ].map(tab => (
                  <button key={tab.id} onClick={() => setActiveTab(tab.id)}
                    className="px-4 py-2 text-[13px] font-mono transition-all"
                    style={{
                      color: activeTab === tab.id ? 'var(--fq-pass)' : 'var(--fq-muted)',
                      borderBottom: activeTab === tab.id ? '2px solid var(--fq-pass)' : '2px solid transparent',
                      marginBottom: -1,
                    }}>
                    {tab.label}
                  </button>
                ))}
                {results && (
                  <button onClick={() => setShowGitHub(true)}
                    className="ml-auto flex items-center gap-1.5 px-3 py-1.5 rounded text-[13px] font-mono mb-2 transition-all hover:text-fq-soft"
                    style={{ background: 'var(--fq-raised)', border: '1px solid var(--fq-line)', color: 'var(--fq-text)' }}>
                    <Github size={13} /> GitHub
                  </button>
                )}
              </div>

              {/* ── Results Tab ── */}
              {activeTab === 'results' && (
                <div className="p-4 space-y-4">
                  {!results ? (
                    <div className="flex flex-col items-center justify-center py-16 gap-3">
                      <div className="w-12 h-12 rounded flex items-center justify-center"
                        style={{ background: 'var(--fq-pass-bg)', border: '1px solid var(--fq-pass)' }}>
                        <Zap size={22} style={{ color: 'var(--fq-pass)' }} />
                      </div>
                      <p className="text-[13px] font-mono text-fq-muted">configure endpoints and run tests</p>
                    </div>
                  ) : (
                    <>
                      {/* Gate decision */}
                      <div className="rounded px-5 py-4 flex items-center gap-4"
                        style={{ background: `color-mix(in srgb, ${overallColor} 5%, transparent)`, border: `1px solid color-mix(in srgb, ${overallColor} 19%, transparent)` }}>
                        <div>
                          {results.overallStatus === 'PASS'
                            ? <CheckCircle size={28} style={{ color: overallColor }} />
                            : results.overallStatus === 'CRITICAL_FAIL'
                            ? <XCircle size={28} style={{ color: overallColor }} />
                            : <AlertTriangle size={28} style={{ color: overallColor }} />
                          }
                        </div>
                        <div>
                          <div className="text-[13px] font-semibold" style={{ color: overallColor }}>
                            {results.overallStatus === 'PASS' ? 'All Tests Passed'
                              : results.overallStatus === 'CRITICAL_FAIL' ? 'Critical Failure'
                              : 'Some Tests Failed'}
                          </div>
                          <div className="text-xs font-mono text-fq-muted mt-0.5">
                            {results.overallStatus === 'PASS' ? 'System is healthy — deploy ready'
                              : results.overallStatus === 'CRITICAL_FAIL' ? 'Critical endpoints failed — block deploy'
                              : 'Non-critical failures — review before deploy'}
                          </div>
                        </div>
                        <div className="ml-auto text-right">
                          <div className="text-[13px] font-semibold font-mono" style={{ color: overallColor }}>{results.passRate}%</div>
                          <div className="text-xs font-mono text-fq-muted">pass rate</div>
                        </div>
                      </div>

                      {/* Stat grid */}
                      <div className="grid grid-cols-2 gap-2.5">
                        {[
                          { label: 'Passed',       value: results.passed,          color: 'var(--fq-pass)' },
                          { label: 'Failed',        value: results.failed,          color: 'var(--fq-fail)' },
                          { label: 'Total Time',    value: `${results.totalTime}s`, color: 'var(--fq-link)' },
                          { label: 'Avg Response',  value: `${results.avgResponseTime}ms`, color: 'var(--fq-shield)' },
                        ].map(s => (
                          <div key={s.label} className="rounded px-3 py-3"
                            style={{ background: 'var(--fq-panel)', border: '1px solid var(--fq-line)' }}>
                            <div className="text-[13px] font-semibold font-mono" style={{ color: s.color }}>{s.value}</div>
                            <div className="text-xs text-fq-muted mt-0.5">{s.label}</div>
                          </div>
                        ))}
                      </div>

                      {/* Individual tests */}
                      <div className="space-y-2 max-h-80 overflow-y-auto">
                        {results.tests.map((test, i) => (
                          <div key={i} className="rounded px-3 py-2.5"
                            style={{
                              background: test.passed ? 'var(--fq-pass-bg)' : test.critical ? 'var(--fq-fail-bg)' : 'var(--fq-warn-bg)',
                              border: `1px solid ${test.passed ? 'var(--fq-pass)' : test.critical ? 'var(--fq-fail-line)' : 'var(--fq-warn)'}`,
                            }}>
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <div className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                                  style={{ background: test.passed ? 'var(--fq-pass)' : test.critical ? 'var(--fq-fail)' : 'var(--fq-warn)' }} />
                                <span className="text-[13px] font-semibold text-fq-soft truncate">{test.name}</span>
                                {test.critical && !test.passed && (
                                  <span className="text-xs font-mono flex-shrink-0 px-1.5 rounded"
                                    style={{ background: 'var(--fq-fail-bg)', color: 'var(--fq-fail)' }}>CRIT</span>
                                )}
                              </div>
                              <span className="text-xs font-mono flex-shrink-0" style={{ color: test.passed ? 'var(--fq-pass)' : 'var(--fq-fail)' }}>
                                {test.responseTime}ms
                              </span>
                            </div>
                            <div className="text-xs font-mono text-fq-muted mt-1 truncate">
                              <span style={{ color: methodColor(test.method) }}>{test.method}</span> {test.url}
                            </div>
                            <div className="text-xs font-mono mt-0.5" style={{ color: test.passed ? 'var(--fq-pass)' : 'var(--fq-fail)' }}>
                              {test.message}
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* ── Logs Tab (terminal) ── */}
              {activeTab === 'logs' && (
                <div className="font-mono text-[13px]" style={{ background: 'var(--fq-app)' }}>
                  <div className="flex items-center gap-1.5 px-4 py-2.5 border-b"
                    style={{ borderColor: 'var(--fq-line)', background: 'var(--fq-app)' }}>
                    <div className="w-2 h-2 rounded-full bg-[#ff5f57]" />
                    <div className="w-2 h-2 rounded-full bg-[#febc2e]" />
                    <div className="w-2 h-2 rounded-full bg-[#28c840]" />
                    <span className="ml-2 text-xs tracking-wider text-fq-muted">smoke / test-log</span>
                  </div>
                  <div className="p-4 overflow-y-auto space-y-0.5" style={{ maxHeight: 480 }}>
                    {logs.length === 0 ? (
                      <div className="text-fq-muted py-12 text-center">$ awaiting test run...</div>
                    ) : (
                      logs.map((log, i) => (
                        <div key={i} className="leading-relaxed">
                          <span style={{ color: 'var(--fq-muted)' }}>[{log.timestamp}]</span>
                          {' '}
                          <span style={{ color: logColor(log.type) }}>{log.message}</span>
                        </div>
                      ))
                    )}
                    <div ref={logsEndRef} />
                    {isRunning && (
                      <div className="flex items-center gap-1 mt-1">
                        <span style={{ color: 'var(--fq-pass)' }}>$</span>
                        <span className="inline-block w-1.5 h-3 ml-0.5 animate-pulse" style={{ background: 'var(--fq-app)' }} />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ── History Tab ── */}
              {activeTab === 'history' && (
                <div className="p-4">
                  <RecentRuns module="smoke" />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* GitHub modal */}
      {showGitHub && results && (
        <GitHubIntegration user={user}
          testResults={{
            summary: { total: results.totalTests, passed: results.passed, failed: results.failed, pass_rate: parseFloat(results.passRate) },
            results: [{ test: `Smoke Test Suite - ${results.overallStatus}`, status: results.overallStatus === 'PASS' ? 'PASS' : 'FAIL',
              details: `${results.totalTests} endpoints | Pass: ${results.passRate}% | Avg: ${results.avgResponseTime}ms | Time: ${results.totalTime}s`,
              timestamp: results.timestamp,
              smokeMetrics: { ...results } }]
          }}
          apiUrl="Smoke Tests"
          onClose={() => setShowGitHub(false)}
        />
      )}

      <style>{`
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
      `}</style>
    </ModuleLayout>
  );
};

export default SmokeTestingApp;
