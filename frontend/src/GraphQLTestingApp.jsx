import React, { useState, useEffect } from 'react';
import { FileText, Play, Download, AlertCircle, CheckCircle, XCircle, Zap, Code, Database, TrendingUp, ChevronDown, ChevronRight, Search, Plus, List, LogOut, RefreshCw, Github } from 'lucide-react';
import GitHubIntegration from './GitHubIntegration.jsx';
import { saveTestRun } from './testHistoryUtils.js';
import RecentRuns from './RecentRuns.jsx';
import { apiFetch } from './lib/api.js';
import { useToast } from './hooks/useToast.js';
import ModuleLayout from './components/ModuleLayout';
import ApiProfileBar from './components/ApiProfileBar.jsx';
import AreaTabs from './components/AreaTabs.jsx';
import { TEST_AREA_TABS } from './lib/areas.js';
import { redactAuth } from './lib/apiProfiles.js';

const FUCHSIA = 'var(--fq-link)';
const FUCHSIA_DIM = 'var(--fq-info-bg)';
const FUCHSIA_BORDER = 'var(--fq-focus)';

const GraphQLTestingApp = ({ user, onLogout }) => {
  const [step, setStep] = useState(1);
  const [graphqlEndpoint, setGraphqlEndpoint] = useState('');
  const [authConfig, setAuthConfig] = useState({ type: 'none' });
  const [schema, setSchema] = useState(null);
  const [loading, setLoading] = useState(false);
  const [generatedTests, setGeneratedTests] = useState([]);
  const [testResults, setTestResults] = useState(null);
  const [customQuery, setCustomQuery] = useState('');
  const [selectedTestTypes, setSelectedTestTypes] = useState({
    queries: true,
    mutations: true,
    nested: true,
    fragments: true,
    errors: true,
    performance: true
  });
  const { showToast, ToastEl } = useToast();

  // Natural Language Query Builder states
  const [nlDescription, setNlDescription] = useState('');
  const [nlGenerating, setNlGenerating] = useState(false);
  const [generatedQuery, setGeneratedQuery] = useState('');
  const [queryExplanation, setQueryExplanation] = useState('');
  const [expandedSections, setExpandedSections] = useState({ queries: true, mutations: true, types: false });
  const [schemaSearch, setSchemaSearch] = useState('');
  const [showGitHub, setShowGitHub] = useState(false);

  const addTestFromSchemaExplorer = (operation, opType) => {
    const resolveType = (t) => (typeof t === 'string' ? t : t?.name || 'String');
    const args = operation.args || [];
    const argsDef = args.map(a => `$${a.name}: ${resolveType(a.type)}`).join(', ');
    const argsCall = args.map(a => `${a.name}: $${a.name}`).join(', ');
    const callStr = argsCall ? `${operation.name}(${argsCall})` : operation.name;
    const varStr = argsDef ? `(${argsDef})` : '';

    const query = opType === 'mutation'
      ? `mutation${varStr} {\n  ${callStr} {\n    id\n  }\n}`
      : `query${varStr} {\n  ${callStr} {\n    id\n    name\n  }\n}`;

    const newTest = {
      type: opType,
      name: `Explorer: ${operation.name}`,
      query,
      description: `Added from schema explorer`
    };

    setGeneratedTests(prev => {
      const updated = [...prev, newTest];
      if (updated.length === 1) setStep(3);
      return updated;
    });
    showToast(`Added test for ${operation.name}`, 'success');
  };

  // Load saved state from localStorage on mount
  useEffect(() => {
    const savedState = localStorage.getItem('graphqlTestingState');
    if (savedState) {
      try {
        const state = JSON.parse(savedState);
        if (state.graphqlEndpoint) setGraphqlEndpoint(state.graphqlEndpoint);
        if (state.authConfig) setAuthConfig(state.authConfig);
        if (state.schema) setSchema(state.schema);
        if (state.generatedTests) setGeneratedTests(state.generatedTests);
        if (state.testResults) setTestResults(state.testResults);
        if (state.customQuery) setCustomQuery(state.customQuery);
        if (state.selectedTestTypes) setSelectedTestTypes(state.selectedTestTypes);
        if (state.step) setStep(state.step);
      } catch (e) {
        console.error('Failed to load saved GraphQL Testing state:', e);
      }
    }
  }, []);

  // Save state to localStorage whenever important data changes
  useEffect(() => {
    const stateToSave = {
      graphqlEndpoint,
      authConfig: redactAuth(authConfig),   // never keep the secret in localStorage
      schema,
      generatedTests,
      testResults,
      customQuery,
      selectedTestTypes,
      step,
      savedAt: new Date().toISOString()
    };
    localStorage.setItem('graphqlTestingState', JSON.stringify(stateToSave));
  }, [graphqlEndpoint, authConfig, schema, generatedTests, testResults, customQuery, selectedTestTypes, step]);

  // Step 1: Discover GraphQL Schema
  const discoverSchema = async () => {
    if (!graphqlEndpoint.trim()) {
      showToast('Please enter a GraphQL endpoint', 'error');
      return;
    }

    setLoading(true);
    try {
      const response = await apiFetch('/graphql/discover-schema', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: graphqlEndpoint,
          auth_config: authConfig
        })
      });

      const data = await response.json();

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          throw new Error('Session expired. Please refresh the page and log in again.');
        }
        throw new Error(data.detail || 'Failed to discover schema');
      }

      setSchema(data.schema);
      showToast('Schema discovered successfully!', 'success');
      setStep(2);
    } catch (error) {
      showToast(error.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  // Step 2: Generate AI-Powered Tests
  const generateTests = async () => {
    setLoading(true);
    try {
      const response = await apiFetch('/graphql/generate-tests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: graphqlEndpoint,
          schema: schema,
          auth_config: authConfig,
          test_types: selectedTestTypes,
          num_tests: 50
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || 'Failed to generate tests');
      }

      setGeneratedTests(data.tests);
      showToast(`Generated ${data.tests.length} AI-powered tests!`, 'success');
      setStep(3);
    } catch (error) {
      showToast(error.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  // Step 3: Run Tests
  const runTests = async () => {
    setLoading(true);
    try {
      const response = await apiFetch('/graphql/run-tests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: graphqlEndpoint,
          auth_config: authConfig,
          tests: generatedTests
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || 'Failed to run tests');
      }

      setTestResults(data);
      saveTestRun({
        module: 'graphql',
        apiUrl: graphqlEndpoint,
        totalTests: data.summary?.total ?? 0,
        passed: data.summary?.passed ?? 0,
        failed: data.summary?.failed ?? 0,
        overallStatus: (data.summary?.failed ?? 0) === 0 ? 'PASS' : 'FAIL'
      });
      showToast('Tests completed successfully!', 'success');
      setStep(4);
    } catch (error) {
      showToast(error.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  // Add custom query
  const addCustomQuery = () => {
    if (!customQuery.trim()) {
      showToast('Please enter a query', 'error');
      return;
    }

    const newTest = {
      type: 'custom',
      name: 'Custom Query',
      query: customQuery,
      description: 'User-defined custom query'
    };

    setGeneratedTests([...generatedTests, newTest]);
    setCustomQuery('');
    showToast('Custom query added!', 'success');
  };

  // Natural Language to GraphQL Query
  const generateQueryFromNL = async () => {
    if (!nlDescription.trim()) {
      showToast('Please describe what you want to query', 'error');
      return;
    }

    if (!schema) {
      showToast('Please discover schema first', 'error');
      return;
    }

    setNlGenerating(true);
    setGeneratedQuery('');
    setQueryExplanation('');

    try {
      const response = await apiFetch('/graphql/nl-to-query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          description: nlDescription,
          schema: schema
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || 'Failed to generate query');
      }

      setGeneratedQuery(data.query);
      setQueryExplanation(data.explanation);
      setCustomQuery(data.query); // Auto-fill the custom query field
      showToast('Query generated successfully!', 'success');

    } catch (error) {
      showToast(error.message, 'error');
    } finally {
      setNlGenerating(false);
    }
  };

  const resetSession = () => {
    setStep(1);
    setGraphqlEndpoint('');
    setSchema(null);
    setGeneratedTests([]);
    setTestResults(null);
    setCustomQuery('');
    setNlDescription('');
    setGeneratedQuery('');
    setQueryExplanation('');
    setSchemaSearch('');
    localStorage.removeItem('graphqlTestingState');
  };

  // Download report
  const downloadReport = async (format) => {
    try {
      const response = await apiFetch(`/graphql/download-report/${format}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: graphqlEndpoint,
          results: testResults
        })
      });

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `graphql-test-report-${Date.now()}.${format}`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      showToast('Report downloaded!', 'success');
    } catch (error) {
      showToast('Failed to download report', 'error');
    }
  };

  // ── Shared style tokens
  const card = {
    background: 'var(--fq-app)',
    border: '1px solid var(--fq-line)',
    borderRadius: 6,
    backdropFilter: 'none',
    padding: 28,
  };

  const inputStyle = {
    width: '100%',
    background: 'var(--fq-raised)',
    border: '1px solid var(--fq-line)',
    borderRadius: 6,
    padding: '11px 14px',
    color: 'var(--fq-text)',
    fontSize: 14,
    outline: 'none',
    boxSizing: 'border-box',
  };

  const labelStyle = {
    display: 'block',
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: '0.08em',
    textTransform: 'uppercase',
    color: 'var(--fq-muted)',
    marginBottom: 6,
  };

  const btnPrimary = {
    width: '100%',
    background: `var(--fq-action)`,
    border: 'none',
    borderRadius: 6,
    padding: '13px 20px',
    color: 'var(--fq-text)',
    fontWeight: 700,
    fontSize: 14,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  };

  const btnSecondary = {
    background: 'var(--fq-raised)',
    border: '1px solid var(--fq-line-strong)',
    borderRadius: 6,
    padding: '12px 20px',
    color: 'var(--fq-soft)',
    fontWeight: 600,
    fontSize: 14,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  };

  const testTypeMeta = {
    queries:     { label: 'Query Tests',       desc: 'Test all queries',            color: FUCHSIA },
    mutations:   { label: 'Mutation Tests',     desc: 'Test all mutations',          color: 'var(--fq-pass)' },
    nested:      { label: 'Nested Queries',     desc: 'Test deep relationships',     color: 'var(--fq-link)' },
    fragments:   { label: 'Fragment Tests',     desc: 'Test reusable fragments',     color: 'var(--fq-warn)' },
    errors:      { label: 'Error Handling',     desc: 'Test error scenarios',        color: 'var(--fq-fail)' },
    performance: { label: 'Performance Tests',  desc: 'N+1 detection & complexity',  color: 'var(--fq-shield)' },
  };

  const testTypeBadgeColor = { query: 'var(--fq-link)', mutation: 'var(--fq-pass)', performance: 'var(--fq-shield)', custom: 'var(--fq-warn)' };

  return (
    <ModuleLayout
      title="API Testing"
      subtitle="GraphQL · schema introspection · N+1 detection"
      user={user}
      onLogout={onLogout}
      headerControls={
        <>
        {step > 1 && (
          <button
            onClick={resetSession}
            style={{ ...btnSecondary, width: 'auto', padding: '7px 14px', fontSize: 12, gap: 6 }}
            className="gql-btn-secondary"
            title="Clear session and start over"
          >
            <RefreshCw size={13} /> New Test
          </button>
        )}
        </>
      }
      style={{
        fontFamily: 'var(--font-fq)',
        position: 'relative',
      }}
    >
      <style>{`
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        .gql-input:focus { border-color: ${FUCHSIA_BORDER} !important; box-shadow: 0 0 0 3px ${FUCHSIA_DIM}; }
        .gql-btn-primary:hover { opacity: 0.88; }
        .gql-btn-secondary:hover { background: var(--fq-selected) !important; color: var(--fq-text) !important; }
        .gql-card-hover:hover { border-color: var(--fq-line-strong) !important; }
        .gql-explorer-row:hover { background: var(--fq-raised); }
        .gql-explorer-row:hover .gql-add-btn { opacity: 1 !important; }
      `}</style>


      {ToastEl}

      {/* ── Page body */}
      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '14px 24px', position: 'relative', zIndex: 1 }}>

        <AreaTabs tabs={TEST_AREA_TABS} className="mb-4" />

        {/* ── Step Progress Indicator */}
        <div style={{ marginBottom: 14, display: 'flex', alignItems: 'center' }}>
          {[
            { num: 1, label: 'Configure', Icon: Code },
            { num: 2, label: 'Generate Tests', Icon: Zap },
            { num: 3, label: 'Run Tests', Icon: Play },
            { num: 4, label: 'Results', Icon: TrendingUp },
          ].map((s, idx) => (
            <React.Fragment key={s.num}>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                <div style={{
                  width: 44, height: 44, borderRadius: '50%',
                  background: step >= s.num
                    ? `var(--fq-action)`
                    : 'var(--fq-raised)',
                  border: step >= s.num
                    ? `2px solid ${FUCHSIA}`
                    : '2px solid var(--fq-line-strong)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  boxShadow: step >= s.num ? `none` : 'none',
                  transition: 'all 0.3s',
                }}>
                  <s.Icon size={18} color={step >= s.num ? 'var(--fq-text)' : 'var(--fq-muted)'} />
                </div>
                <span style={{
                  fontSize: 11, fontWeight: 600,
                  color: step >= s.num ? FUCHSIA : 'var(--fq-muted)',
                  letterSpacing: '0.04em',
                }}>
                  {s.label}
                </span>
              </div>
              {idx < 3 && (
                <div style={{
                  flex: 1, height: 2, margin: '0 10px', marginBottom: 24,
                  background: step > s.num
                    ? `var(--fq-action)${FUCHSIA})`
                    : 'var(--fq-raised)',
                  borderRadius: 2,
                  transition: 'background 0.3s',
                }} />
              )}
            </React.Fragment>
          ))}
        </div>

        {/* ────────────────────────────────────────
            STEP 1 — Configure
        ──────────────────────────────────────── */}
        {step === 1 && (
          <div style={{ maxWidth: 720, margin: '0 auto' }}>
            <div style={card}>
              {/* Card header */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 28 }}>
                <div style={{
                  width: 40, height: 40, borderRadius: 6,
                  background: FUCHSIA_DIM, border: `1px solid ${FUCHSIA_BORDER}`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  <Code size={18} color={FUCHSIA} />
                </div>
                <div>
                  <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--fq-text)' }}>Configure GraphQL Endpoint</div>
                  <div style={{ fontSize: 12, color: 'var(--fq-muted)' }}>Connect and discover your schema</div>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                {/* Endpoint */}
                <div>
                  <label style={labelStyle}>GraphQL Endpoint URL *</label>
                  <input
                    type="text"
                    value={graphqlEndpoint}
                    onChange={(e) => setGraphqlEndpoint(e.target.value)}
                    placeholder="https://api.example.com/graphql"
                    style={inputStyle}
                    className="gql-input"
                  />
                  <div style={{ fontSize: 12, color: 'var(--fq-muted)', marginTop: 6 }}>
                    We'll automatically discover the schema using introspection.
                  </div>
                </div>

                <ApiProfileBar
                  baseUrl={graphqlEndpoint}
                  auth={authConfig}
                  urlLabel="endpoint"
                  onUse={({ baseUrl, auth }) => { if (baseUrl) setGraphqlEndpoint(baseUrl); setAuthConfig(auth); }}
                  onClear={() => setAuthConfig({ type: 'none' })}
                />

                {/* Auth type */}
                <div>
                  <label style={labelStyle}>Authentication</label>
                  <select
                    value={authConfig.type}
                    onChange={(e) => setAuthConfig({ ...authConfig, type: e.target.value })}
                    style={{ ...inputStyle, appearance: 'none' }}
                    className="gql-input"
                  >
                    <option value="none">No Authentication</option>
                    <option value="bearer">Bearer Token</option>
                    <option value="api_key">API Key</option>
                    <option value="basic">Basic Auth</option>
                    {authConfig.type === 'profile' && (
                      <option value="profile">Saved API — {authConfig.profile_name}</option>
                    )}
                  </select>
                </div>

                {/* Bearer */}
                {authConfig.type === 'bearer' && (
                  <div>
                    <label style={labelStyle}>Bearer Token</label>
                    <input
                      type="password"
                      value={authConfig.token || ''}
                      onChange={(e) => setAuthConfig({ ...authConfig, token: e.target.value })}
                      placeholder="Your bearer token"
                      style={inputStyle}
                      className="gql-input"
                    />
                  </div>
                )}

                {/* API Key */}
                {authConfig.type === 'api_key' && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div>
                      <label style={labelStyle}>Header Name</label>
                      <input
                        type="text"
                        value={authConfig.key_name || ''}
                        onChange={(e) => setAuthConfig({ ...authConfig, key_name: e.target.value })}
                        placeholder="X-API-Key"
                        style={inputStyle}
                        className="gql-input"
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>API Key</label>
                      <input
                        type="password"
                        value={authConfig.api_key || ''}
                        onChange={(e) => setAuthConfig({ ...authConfig, api_key: e.target.value })}
                        placeholder="Your API key"
                        style={inputStyle}
                        className="gql-input"
                      />
                    </div>
                  </div>
                )}

                {/* Basic */}
                {authConfig.type === 'basic' && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div>
                      <label style={labelStyle}>Username</label>
                      <input
                        type="text"
                        value={authConfig.username || ''}
                        onChange={(e) => setAuthConfig({ ...authConfig, username: e.target.value })}
                        placeholder="Username"
                        style={inputStyle}
                        className="gql-input"
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Password</label>
                      <input
                        type="password"
                        value={authConfig.password || ''}
                        onChange={(e) => setAuthConfig({ ...authConfig, password: e.target.value })}
                        placeholder="Password"
                        style={inputStyle}
                        className="gql-input"
                      />
                    </div>
                  </div>
                )}

                {/* Discover button */}
                <button
                  onClick={discoverSchema}
                  disabled={loading}
                  style={{ ...btnPrimary, opacity: loading ? 0.6 : 1, cursor: loading ? 'not-allowed' : 'pointer' }}
                  className="gql-btn-primary"
                >
                  {loading ? (
                    <>
                      <div style={{ width: 18, height: 18, border: '2px solid var(--fq-line-strong)', borderTopColor: 'var(--fq-line-strong)', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
                      Discovering Schema...
                    </>
                  ) : (
                    <>
                      <Database size={17} />
                      Discover Schema
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ────────────────────────────────────────
            STEP 2 — Generate Tests
        ──────────────────────────────────────── */}
        {step === 2 && schema && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
            <div style={card}>
              {/* Card header */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 28 }}>
                <div style={{
                  width: 40, height: 40, borderRadius: 6,
                  background: FUCHSIA_DIM, border: `1px solid ${FUCHSIA_BORDER}`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  <Zap size={18} color={FUCHSIA} />
                </div>
                <div>
                  <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--fq-text)' }}>AI-Powered Test Generation</div>
                  <div style={{ fontSize: 12, color: 'var(--fq-muted)' }}>Explore schema and configure test types</div>
                </div>
              </div>

              {/* Schema info strip */}
              <div style={{
                display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14,
                marginBottom: 28,
              }}>
                {[
                  { val: schema.queries?.length || 0, label: 'Queries', color: FUCHSIA },
                  { val: schema.mutations?.length || 0, label: 'Mutations', color: 'var(--fq-pass)' },
                  { val: schema.types?.length || 0, label: 'Types', color: 'var(--fq-link)' },
                ].map(({ val, label, color }) => (
                  <div key={label} style={{
                    background: 'var(--fq-panel)',
                    border: '1px solid var(--fq-line)',
                    borderRadius: 6, padding: '16px 18px',
                    textAlign: 'center',
                  }}>
                    <div style={{ fontSize: 28, fontWeight: 800, color, marginBottom: 4 }}>{val}</div>
                    <div style={{ fontSize: 12, color: 'var(--fq-muted)' }}>{label}</div>
                  </div>
                ))}
              </div>

              {/* Schema Explorer */}
              <div style={{ marginBottom: 28 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <List size={15} color={FUCHSIA} />
                    <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--fq-text)' }}>Schema Explorer</span>
                  </div>
                  <div style={{ position: 'relative' }}>
                    <Search size={13} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--fq-muted)' }} />
                    <input
                      type="text"
                      value={schemaSearch}
                      onChange={(e) => setSchemaSearch(e.target.value)}
                      placeholder="Search operations..."
                      style={{ ...inputStyle, width: 200, paddingLeft: 32, fontSize: 12, padding: '8px 12px 8px 32px' }}
                      className="gql-input"
                    />
                  </div>
                </div>
                <div style={{ fontSize: 11, color: 'var(--fq-muted)', marginBottom: 12 }}>
                  Browse discovered operations. Hover any row and click <span style={{ color: FUCHSIA }}>+</span> to cherry-pick individual tests, or use <strong style={{ color: 'var(--fq-soft)' }}>Generate AI Tests</strong> for full coverage.
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {/* Queries */}
                  {schema.queries?.length > 0 && (
                    <div style={{ border: `1px solid ${FUCHSIA_BORDER}`, borderRadius: 6, overflow: 'hidden' }}>
                      <button
                        onClick={() => setExpandedSections(s => ({ ...s, queries: !s.queries }))}
                        style={{
                          width: '100%', display: 'flex', alignItems: 'center', gap: 8,
                          padding: '10px 14px', background: 'var(--fq-info-bg)',
                          border: 'none', cursor: 'pointer',
                        }}
                      >
                        {expandedSections.queries
                          ? <ChevronDown size={14} color={FUCHSIA} />
                          : <ChevronRight size={14} color={FUCHSIA} />}
                        <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', color: FUCHSIA }}>QUERIES</span>
                        <span style={{
                          padding: '1px 8px', borderRadius: 99, fontSize: 10, fontWeight: 700,
                          background: FUCHSIA_DIM, color: FUCHSIA, border: `1px solid ${FUCHSIA_BORDER}`,
                        }}>{schema.queries.length}</span>
                      </button>
                      {expandedSections.queries && (
                        <div style={{ maxHeight: 240, overflowY: 'auto', borderTop: `1px solid ${FUCHSIA_BORDER}` }}>
                          {schema.queries
                            .filter(q => !schemaSearch || q.name?.toLowerCase().includes(schemaSearch.toLowerCase()))
                            .map((q, idx) => (
                              <div key={idx} className="gql-explorer-row" style={{
                                display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between',
                                padding: '10px 14px',
                                borderBottom: '1px solid var(--fq-line)',
                              }}>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                                    <span style={{ fontFamily: 'var(--font-fq-mono)', fontSize: 13, fontWeight: 600, color: 'var(--fq-text)' }}>{q.name}</span>
                                    {q.type && (
                                      <span style={{ fontFamily: 'var(--font-fq-mono)', fontSize: 11, color: FUCHSIA }}>
                                        → {typeof q.type === 'string' ? q.type : q.type?.name || 'Object'}
                                      </span>
                                    )}
                                  </div>
                                  {q.args?.length > 0 && (
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                                      {q.args.map((arg, i) => (
                                        <span key={i} style={{
                                          fontSize: 10, padding: '2px 6px', borderRadius: 4,
                                          background: 'var(--fq-raised)', color: 'var(--fq-soft)',
                                          fontFamily: 'var(--font-fq-mono)',
                                        }}>
                                          {arg.name}: {typeof arg.type === 'string' ? arg.type : arg.type?.name || 'String'}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                                <button
                                  onClick={() => addTestFromSchemaExplorer(q, 'query')}
                                  className="gql-add-btn"
                                  style={{
                                    marginLeft: 10, padding: 6, borderRadius: 6,
                                    background: FUCHSIA_DIM, border: `1px solid ${FUCHSIA_BORDER}`,
                                    color: FUCHSIA, cursor: 'pointer', opacity: 0,
                                    display: 'flex', alignItems: 'center', transition: 'opacity 0.15s',
                                  }}
                                >
                                  <Plus size={13} />
                                </button>
                              </div>
                            ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Mutations */}
                  {schema.mutations?.length > 0 && (
                    <div style={{ border: '1px solid var(--fq-pass)', borderRadius: 6, overflow: 'hidden' }}>
                      <button
                        onClick={() => setExpandedSections(s => ({ ...s, mutations: !s.mutations }))}
                        style={{
                          width: '100%', display: 'flex', alignItems: 'center', gap: 8,
                          padding: '10px 14px', background: 'var(--fq-pass-bg)',
                          border: 'none', cursor: 'pointer',
                        }}
                      >
                        {expandedSections.mutations
                          ? <ChevronDown size={14} color="var(--fq-pass)" />
                          : <ChevronRight size={14} color="var(--fq-pass)" />}
                        <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', color: 'var(--fq-pass)' }}>MUTATIONS</span>
                        <span style={{
                          padding: '1px 8px', borderRadius: 99, fontSize: 10, fontWeight: 700,
                          background: 'var(--fq-pass-bg)', color: 'var(--fq-pass)', border: '1px solid var(--fq-pass)',
                        }}>{schema.mutations.length}</span>
                      </button>
                      {expandedSections.mutations && (
                        <div style={{ maxHeight: 240, overflowY: 'auto', borderTop: '1px solid var(--fq-pass)' }}>
                          {schema.mutations
                            .filter(m => !schemaSearch || m.name?.toLowerCase().includes(schemaSearch.toLowerCase()))
                            .map((m, idx) => (
                              <div key={idx} className="gql-explorer-row" style={{
                                display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between',
                                padding: '10px 14px',
                                borderBottom: '1px solid var(--fq-line)',
                              }}>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                                    <span style={{ fontFamily: 'var(--font-fq-mono)', fontSize: 13, fontWeight: 600, color: 'var(--fq-text)' }}>{m.name}</span>
                                    {m.type && (
                                      <span style={{ fontFamily: 'var(--font-fq-mono)', fontSize: 11, color: 'var(--fq-pass)' }}>
                                        → {typeof m.type === 'string' ? m.type : m.type?.name || 'Object'}
                                      </span>
                                    )}
                                  </div>
                                  {m.args?.length > 0 && (
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                                      {m.args.map((arg, i) => (
                                        <span key={i} style={{
                                          fontSize: 10, padding: '2px 6px', borderRadius: 4,
                                          background: 'var(--fq-raised)', color: 'var(--fq-soft)',
                                          fontFamily: 'var(--font-fq-mono)',
                                        }}>
                                          {arg.name}: {typeof arg.type === 'string' ? arg.type : arg.type?.name || 'String'}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                                <button
                                  onClick={() => addTestFromSchemaExplorer(m, 'mutation')}
                                  className="gql-add-btn"
                                  style={{
                                    marginLeft: 10, padding: 6, borderRadius: 6,
                                    background: 'var(--fq-pass-bg)', border: '1px solid var(--fq-pass)',
                                    color: 'var(--fq-pass)', cursor: 'pointer', opacity: 0,
                                    display: 'flex', alignItems: 'center', transition: 'opacity 0.15s',
                                  }}
                                >
                                  <Plus size={13} />
                                </button>
                              </div>
                            ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Types */}
                  {schema.types?.length > 0 && (
                    <div style={{ border: '1px solid var(--fq-focus)', borderRadius: 6, overflow: 'hidden' }}>
                      <button
                        onClick={() => setExpandedSections(s => ({ ...s, types: !s.types }))}
                        style={{
                          width: '100%', display: 'flex', alignItems: 'center', gap: 8,
                          padding: '10px 14px', background: 'var(--fq-info-bg)',
                          border: 'none', cursor: 'pointer',
                        }}
                      >
                        {expandedSections.types
                          ? <ChevronDown size={14} color="var(--fq-link)" />
                          : <ChevronRight size={14} color="var(--fq-link)" />}
                        <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', color: 'var(--fq-link)' }}>TYPES</span>
                        <span style={{
                          padding: '1px 8px', borderRadius: 99, fontSize: 10, fontWeight: 700,
                          background: 'var(--fq-info-bg)', color: 'var(--fq-link)', border: '1px solid var(--fq-focus)',
                        }}>{schema.types.length}</span>
                      </button>
                      {expandedSections.types && (
                        <div style={{ maxHeight: 240, overflowY: 'auto', borderTop: '1px solid var(--fq-focus)' }}>
                          {schema.types
                            .filter(t => !schemaSearch || t.name?.toLowerCase().includes(schemaSearch.toLowerCase()))
                            .map((t, idx) => (
                              <div key={idx} style={{ padding: '10px 14px', borderBottom: '1px solid var(--fq-line)' }}>
                                <div style={{ fontFamily: 'var(--font-fq-mono)', fontSize: 13, fontWeight: 600, color: 'var(--fq-text)', marginBottom: 4 }}>{t.name}</div>
                                {t.fields?.length > 0 && (
                                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                                    {t.fields.map((field, i) => (
                                      <span key={i} style={{
                                        fontSize: 10, padding: '2px 6px', borderRadius: 4,
                                        background: 'var(--fq-raised)', color: 'var(--fq-soft)',
                                        fontFamily: 'var(--font-fq-mono)',
                                      }}>
                                        {field.name}: {typeof field.type === 'string' ? field.type : field.type?.name || 'String'}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {generatedTests.length > 0 && (
                  <div style={{
                    marginTop: 14, display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    background: FUCHSIA_DIM, border: `1px solid ${FUCHSIA_BORDER}`,
                    borderRadius: 6, padding: '10px 16px',
                  }}>
                    <span style={{ fontSize: 13, color: FUCHSIA }}>
                      {generatedTests.length} test{generatedTests.length !== 1 ? 's' : ''} cherry-picked
                    </span>
                    <button
                      onClick={() => setStep(3)}
                      style={{
                        padding: '5px 12px', borderRadius: 6, fontSize: 12, fontWeight: 600,
                        background: 'var(--fq-action)',
                        border: 'none', color: 'var(--fq-on-action)', cursor: 'pointer',
                      }}
                    >
                      Review Selected →
                    </button>
                  </div>
                )}
              </div>

              {/* Test Type Selection */}
              <div style={{ marginBottom: 28 }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--fq-text)', marginBottom: 14 }}>Select Test Types</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  {Object.entries(testTypeMeta).map(([key, meta]) => (
                    <label key={key} style={{
                      display: 'flex', alignItems: 'center', gap: 12,
                      padding: '12px 16px', borderRadius: 6,
                      background: selectedTestTypes[key] ? 'var(--fq-selected)' : 'var(--fq-panel)',
                      border: `1px solid ${selectedTestTypes[key] ? `color-mix(in srgb, ${meta.color} 25%, transparent)` : 'var(--fq-line)'}`,
                      cursor: 'pointer',
                      transition: 'all 0.2s',
                    }}>
                      <input
                        type="checkbox"
                        checked={selectedTestTypes[key]}
                        onChange={(e) => setSelectedTestTypes({ ...selectedTestTypes, [key]: e.target.checked })}
                        style={{ width: 15, height: 15, accentColor: meta.color }}
                      />
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--fq-text)' }}>{meta.label}</div>
                        <div style={{ fontSize: 11, color: 'var(--fq-muted)' }}>{meta.desc}</div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {/* Actions */}
              <div style={{ display: 'flex', gap: 12 }}>
                <button
                  onClick={() => setStep(1)}
                  style={{ ...btnSecondary, flex: 1 }}
                  className="gql-btn-secondary"
                >
                  Back
                </button>
                <button
                  onClick={generateTests}
                  disabled={loading}
                  style={{ ...btnPrimary, flex: 1, opacity: loading ? 0.6 : 1, cursor: loading ? 'not-allowed' : 'pointer' }}
                  className="gql-btn-primary"
                >
                  {loading ? (
                    <>
                      <div style={{ width: 17, height: 17, border: '2px solid var(--fq-line-strong)', borderTopColor: 'var(--fq-line-strong)', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
                      Generating Tests...
                    </>
                  ) : (
                    <>
                      <Zap size={16} />
                      Generate AI Tests
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ────────────────────────────────────────
            STEP 3 — Review & Run Tests
        ──────────────────────────────────────── */}
        {step === 3 && generatedTests.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {/* Summary + NL builder + custom */}
            <div style={card}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 28 }}>
                <div style={{
                  width: 40, height: 40, borderRadius: 6,
                  background: FUCHSIA_DIM, border: `1px solid ${FUCHSIA_BORDER}`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  <Play size={18} color={FUCHSIA} />
                </div>
                <div>
                  <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--fq-text)' }}>Review & Run Tests</div>
                  <div style={{ fontSize: 12, color: 'var(--fq-muted)' }}>Inspect, add custom queries, then execute</div>
                </div>
              </div>

              {/* 4-stat grid */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 12, marginBottom: 24 }}>
                {[
                  { val: generatedTests.length, label: 'Total Tests', color: 'var(--fq-text)' },
                  { val: generatedTests.filter(t => t.type === 'query').length, label: 'Query Tests', color: 'var(--fq-link)' },
                  { val: generatedTests.filter(t => t.type === 'mutation').length, label: 'Mutation Tests', color: 'var(--fq-pass)' },
                  { val: generatedTests.filter(t => t.type === 'performance').length, label: 'Performance', color: FUCHSIA },
                ].map(({ val, label, color }) => (
                  <div key={label} style={{
                    background: 'var(--fq-panel)',
                    border: '1px solid var(--fq-line)',
                    borderRadius: 6, padding: '14px 16px', textAlign: 'center',
                  }}>
                    <div style={{ fontSize: 26, fontWeight: 800, color, marginBottom: 4 }}>{val}</div>
                    <div style={{ fontSize: 11, color: 'var(--fq-muted)' }}>{label}</div>
                  </div>
                ))}
              </div>

              {/* AI Query Builder */}
              <div style={{
                background: 'var(--fq-info-bg)',
                border: `1px solid ${FUCHSIA_BORDER}`,
                borderRadius: 6, padding: 20, marginBottom: 20,
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <Zap size={16} color={FUCHSIA} />
                  <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--fq-text)' }}>AI Query Builder</span>
                  <span style={{
                    padding: '2px 8px', borderRadius: 99, fontSize: 10, fontWeight: 700,
                    background: 'var(--fq-action)', color: 'var(--fq-on-action)',
                  }}>NEW</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--fq-muted)', marginBottom: 14 }}>
                  Describe what you want to query in plain English — AI generates the GraphQL for you.
                </div>

                <div style={{ marginBottom: 12 }}>
                  <label style={labelStyle}>Describe your query</label>
                  <input
                    type="text"
                    value={nlDescription}
                    onChange={(e) => setNlDescription(e.target.value)}
                    placeholder="e.g., Get all countries with their languages and currencies"
                    style={inputStyle}
                    className="gql-input"
                    onKeyPress={(e) => { if (e.key === 'Enter') generateQueryFromNL(); }}
                  />
                </div>

                <button
                  onClick={generateQueryFromNL}
                  disabled={nlGenerating}
                  style={{
                    ...btnPrimary,
                    background: 'var(--fq-action)',
                    opacity: nlGenerating ? 0.6 : 1,
                    cursor: nlGenerating ? 'not-allowed' : 'pointer',
                  }}
                  className="gql-btn-primary"
                >
                  {nlGenerating ? (
                    <>
                      <div style={{ width: 17, height: 17, border: '2px solid var(--fq-line-strong)', borderTopColor: 'var(--fq-line-strong)', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
                      Generating Query with AI...
                    </>
                  ) : (
                    <>
                      <Zap size={16} />
                      Generate GraphQL Query
                    </>
                  )}
                </button>

                {generatedQuery && (
                  <div style={{
                    marginTop: 14, padding: 14,
                    background: 'var(--fq-pass-bg)', border: '1px solid var(--fq-pass)',
                    borderRadius: 6,
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                      <CheckCircle size={15} color="var(--fq-pass)" />
                      <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--fq-pass)' }}>Query Generated!</span>
                    </div>
                    {queryExplanation && (
                      <p style={{ fontSize: 12, color: 'var(--fq-soft)', marginBottom: 10, fontStyle: 'italic' }}>{queryExplanation}</p>
                    )}
                    <pre style={{
                      fontFamily: 'var(--font-fq-mono)', fontSize: 12, color: 'var(--fq-text)',
                      background: 'var(--fq-app)', padding: 12, borderRadius: 8,
                      overflowX: 'auto', whiteSpace: 'pre-wrap', margin: 0,
                    }}>
                      {generatedQuery}
                    </pre>
                    <div style={{ fontSize: 11, color: 'var(--fq-muted)', marginTop: 8 }}>
                      Query auto-filled below. Edit before adding to tests.
                    </div>
                  </div>
                )}
              </div>

              {/* Custom query */}
              <div style={{
                background: 'var(--fq-panel)',
                border: '1px solid var(--fq-line)',
                borderRadius: 6, padding: 20, marginBottom: 20,
              }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--fq-text)', marginBottom: 6 }}>Add Custom Query</div>
                <div style={{ fontSize: 12, color: 'var(--fq-muted)', marginBottom: 12 }}>
                  Manually write or edit the AI-generated query below:
                </div>
                <textarea
                  value={customQuery}
                  onChange={(e) => setCustomQuery(e.target.value)}
                  placeholder="query { users { id name email } }"
                  style={{ ...inputStyle, height: 110, fontFamily: 'var(--font-fq-mono)', fontSize: 12, resize: 'vertical' }}
                  className="gql-input"
                />
                <button
                  onClick={addCustomQuery}
                  style={{
                    ...btnSecondary,
                    marginTop: 12, width: 'auto', padding: '9px 18px',
                    border: `1px solid ${FUCHSIA_BORDER}`, color: FUCHSIA,
                    fontSize: 13,
                  }}
                  className="gql-btn-secondary"
                >
                  Add Custom Query
                </button>
              </div>

              {/* Actions */}
              <div style={{ display: 'flex', gap: 12 }}>
                <button onClick={() => setStep(2)} style={{ ...btnSecondary, flex: 1 }} className="gql-btn-secondary">
                  Back
                </button>
                <button
                  onClick={runTests}
                  disabled={loading}
                  style={{ ...btnPrimary, flex: 1, opacity: loading ? 0.6 : 1, cursor: loading ? 'not-allowed' : 'pointer' }}
                  className="gql-btn-primary"
                >
                  {loading ? (
                    <>
                      <div style={{ width: 17, height: 17, border: '2px solid var(--fq-line-strong)', borderTopColor: 'var(--fq-line-strong)', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
                      Running Tests...
                    </>
                  ) : (
                    <>
                      <Play size={16} />
                      Run All Tests ({generatedTests.length})
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Test Preview */}
            <div style={card}>
              <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--fq-text)', marginBottom: 16 }}>Test Preview (First 5)</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {generatedTests.slice(0, 5).map((test, idx) => (
                  <div key={idx} style={{
                    background: 'var(--fq-panel)',
                    border: '1px solid var(--fq-line)',
                    borderRadius: 6, padding: '12px 16px',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                      <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--fq-text)' }}>{test.name}</span>
                      <span style={{
                        padding: '3px 10px', borderRadius: 99, fontSize: 10, fontWeight: 700,
                        background: `color-mix(in srgb, ${testTypeBadgeColor[test.type] || 'var(--fq-selected)'} 13%, transparent)`,
                        color: testTypeBadgeColor[test.type] || 'var(--fq-muted)',
                        border: `1px solid color-mix(in srgb, ${testTypeBadgeColor[test.type] || 'var(--fq-line-strong)'} 27%, transparent)`,
                        textTransform: 'uppercase', letterSpacing: '0.05em',
                      }}>
                        {test.type}
                      </span>
                    </div>
                    <pre style={{
                      fontFamily: 'var(--font-fq-mono)', fontSize: 11, color: 'var(--fq-soft)',
                      overflowX: 'auto', whiteSpace: 'pre-wrap', margin: 0,
                    }}>
                      {test.query?.substring(0, 100)}...
                    </pre>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ────────────────────────────────────────
            STEP 4 — Results
        ──────────────────────────────────────── */}
        {step === 4 && testResults && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {/* Summary card */}
            <div style={card}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 28 }}>
                <div style={{
                  width: 40, height: 40, borderRadius: 6,
                  background: FUCHSIA_DIM, border: `1px solid ${FUCHSIA_BORDER}`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  <TrendingUp size={18} color={FUCHSIA} />
                </div>
                <div>
                  <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--fq-text)' }}>Test Results</div>
                  <div style={{ fontSize: 12, color: 'var(--fq-muted)' }}>GraphQL test suite execution complete</div>
                </div>
              </div>

              {/* 4 stat cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 14, marginBottom: 24 }}>
                <div style={{
                  background: 'var(--fq-pass-bg)', border: '1px solid var(--fq-pass)',
                  borderRadius: 6, padding: 20,
                }}>
                  <CheckCircle size={22} color="var(--fq-pass)" style={{ marginBottom: 8 }} />
                  <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--fq-pass)' }}>{testResults.summary?.passed || 0}</div>
                  <div style={{ fontSize: 12, color: 'var(--fq-muted)' }}>Passed</div>
                </div>
                <div style={{
                  background: 'var(--fq-fail-bg)', border: '1px solid var(--fq-fail-line)',
                  borderRadius: 6, padding: 20,
                }}>
                  <XCircle size={22} color="var(--fq-fail)" style={{ marginBottom: 8 }} />
                  <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--fq-fail)' }}>{testResults.summary?.failed || 0}</div>
                  <div style={{ fontSize: 12, color: 'var(--fq-muted)' }}>Failed</div>
                </div>
                <div style={{
                  background: 'var(--fq-info-bg)', border: '1px solid var(--fq-focus)',
                  borderRadius: 6, padding: 20,
                }}>
                  <Zap size={22} color="var(--fq-link)" style={{ marginBottom: 8 }} />
                  <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--fq-link)' }}>{testResults.summary?.avg_response_time || 0}ms</div>
                  <div style={{ fontSize: 12, color: 'var(--fq-muted)' }}>Avg Response</div>
                </div>
                <div style={{
                  background: FUCHSIA_DIM, border: `1px solid ${FUCHSIA_BORDER}`,
                  borderRadius: 6, padding: 20,
                }}>
                  <AlertCircle size={22} color={FUCHSIA} style={{ marginBottom: 8 }} />
                  <div style={{ fontSize: 28, fontWeight: 800, color: FUCHSIA }}>{testResults.summary?.n_plus_one_detected || 0}</div>
                  <div style={{ fontSize: 12, color: 'var(--fq-muted)' }}>N+1 Detected</div>
                </div>
              </div>

              {/* AI Insights */}
              {testResults.ai_insights && (
                <div style={{
                  background: 'var(--fq-info-bg)',
                  border: `1px solid ${FUCHSIA_BORDER}`,
                  borderRadius: 6, padding: 20, marginBottom: 20,
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                    <Zap size={15} color={FUCHSIA} />
                    <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--fq-text)' }}>AI-Powered Insights</span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {testResults.ai_insights.recommendations?.map((rec, idx) => (
                      <div key={idx} style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                        <CheckCircle size={14} color="var(--fq-pass)" style={{ marginTop: 2, flexShrink: 0 }} />
                        <p style={{ fontSize: 13, color: 'var(--fq-text)', margin: 0, lineHeight: 1.5 }}>{rec}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Download + New Test */}
              <div style={{ display: 'flex', gap: 12 }}>
                <button
                  onClick={() => downloadReport('json')}
                  style={{ ...btnSecondary, flex: 1, border: '1px solid var(--fq-focus)', color: 'var(--fq-link)' }}
                  className="gql-btn-secondary"
                >
                  <Download size={15} /> Download JSON
                </button>
                <button
                  onClick={() => downloadReport('pdf')}
                  style={{ ...btnSecondary, flex: 1, border: `1px solid ${FUCHSIA_BORDER}`, color: FUCHSIA }}
                  className="gql-btn-secondary"
                >
                  <FileText size={15} /> Download PDF
                </button>
                <button
                  onClick={() => setShowGitHub(true)}
                  style={{ ...btnSecondary, flex: 1, border: '1px solid var(--fq-line-strong)' }}
                  className="gql-btn-secondary"
                >
                  <Github size={15} /> Save to GitHub
                </button>
                <button
                  onClick={() => { setStep(1); setGeneratedTests([]); setTestResults(null); setSchema(null); }}
                  style={{ ...btnSecondary, flex: 1 }}
                  className="gql-btn-secondary"
                >
                  New Test
                </button>
              </div>
            </div>

            {/* Recent Runs */}
            <div style={{ ...card, padding: 20 }}>
              <RecentRuns module="graphql" />
            </div>

            {/* Detailed results */}
            <div style={card}>
              <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--fq-text)', marginBottom: 16 }}>Detailed Test Results</div>

              {/* Terminal header dots */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 14 }}>
                <div style={{ width: 10, height: 10, borderRadius: '50%', background: 'var(--fq-fail)' }} />
                <div style={{ width: 10, height: 10, borderRadius: '50%', background: 'var(--fq-warn)' }} />
                <div style={{ width: 10, height: 10, borderRadius: '50%', background: 'var(--fq-pass)' }} />
              </div>

              <div style={{ maxHeight: 420, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
                {testResults.results?.map((result, idx) => (
                  <div
                    key={idx}
                    style={{
                      padding: '12px 16px',
                      borderRadius: 6,
                      borderLeft: `3px solid ${result.status === 'PASS' ? 'var(--fq-pass)' : 'var(--fq-fail-line)'}`,
                      background: result.status === 'PASS'
                        ? 'var(--fq-pass-bg)'
                        : 'var(--fq-fail-bg)',
                      border: `1px solid ${result.status === 'PASS' ? 'var(--fq-pass)' : 'var(--fq-fail-line)'}`,
                      borderLeftWidth: 3,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: result.error || result.n_plus_one_warning ? 8 : 0 }}>
                      <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--fq-text)' }}>{result.test_name}</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span style={{ fontSize: 12, color: 'var(--fq-muted)', fontFamily: 'var(--font-fq-mono)' }}>{result.response_time}ms</span>
                        {result.status === 'PASS'
                          ? <CheckCircle size={16} color="var(--fq-pass)" />
                          : <XCircle size={16} color="var(--fq-fail)" />
                        }
                      </div>
                    </div>
                    {result.error && (
                      <p style={{ fontSize: 12, color: 'var(--fq-fail)', margin: '4px 0 0' }}>{result.error}</p>
                    )}
                    {result.n_plus_one_warning && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
                        <AlertCircle size={13} color="var(--fq-warn)" />
                        <span style={{ fontSize: 12, color: 'var(--fq-warn)' }}>N+1 Query Detected</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {showGitHub && testResults && (
        <GitHubIntegration
          user={user}
          testResults={testResults}
          apiUrl={graphqlEndpoint || 'GraphQL Test'}
          onClose={() => setShowGitHub(false)}
        />
      )}
    </ModuleLayout>
  );
};

export default GraphQLTestingApp;
