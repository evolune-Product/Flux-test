import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  Globe,
  Shield,
  Zap,
  ArrowLeft,
  Play,
  Download,
  CheckCircle,
  XCircle,
  AlertTriangle,
  Loader2,
  ExternalLink,
  Lock,
  Unlock,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  FileText,
  Bug,
  Activity,
  User,
  LogOut,
  Info,
  Copy,
  Check
} from 'lucide-react';

import { saveTestRun } from './testHistoryUtils.js';
import RecentRuns from './RecentRuns.jsx';

import { API_BASE_URL } from './lib/api.js';
import Page from './shell/Page.jsx';
import ApiProfileBar from './components/ApiProfileBar.jsx';
import AreaTabs from './components/AreaTabs.jsx';
import { SCAN_AREA_TABS } from './lib/areas.js';

function AutoDiscoveryApp() {
  const navigate = useNavigate();

  // State
  // ?url=… (from the command bar) starts the page on that API.
  const [targetUrl, setTargetUrl] = useState(() => new URLSearchParams(window.location.search).get('url') || '');
  const [discoveryState, setDiscoveryState] = useState('idle'); // idle, discovering, complete, error
  const [liveProgress, setLiveProgress] = useState([]);
  const [discoveredEndpoints, setDiscoveredEndpoints] = useState([]);
  const [securityScore, setSecurityScore] = useState(null);
  const [generatedTests, setGeneratedTests] = useState([]);
  const [error, setError] = useState(null);
  const [metadata, setMetadata] = useState(null);

  // Auth config state
  const [authType, setAuthType] = useState('none');
  const [savedApi, setSavedApi] = useState(null);     // reference to a saved API when authType is 'profile'
  const [authToken, setAuthToken] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [apiKeyHeader, setApiKeyHeader] = useState('X-API-Key');
  const [basicUsername, setBasicUsername] = useState('');
  const [basicPassword, setBasicPassword] = useState('');

  // Test running state
  const [runningTests, setRunningTests] = useState(false);
  const [testResults, setTestResults] = useState(null);

  // UI state
  const [showAuthConfig, setShowAuthConfig] = useState(false);
  const [expandedSections, setExpandedSections] = useState({
    endpoints: true,
    security: true,
    tests: true
  });
  const [selectedTests, setSelectedTests] = useState(new Set());
  const [copiedEndpoint, setCopiedEndpoint] = useState(null);

  const abortControllerRef = useRef(null);

  // Load saved state from localStorage on mount
  useEffect(() => {
    const savedState = localStorage.getItem('autoDiscoveryState');
    if (savedState) {
      try {
        const state = JSON.parse(savedState);
        if (state.targetUrl) setTargetUrl(state.targetUrl);
        if (state.discoveredEndpoints) setDiscoveredEndpoints(state.discoveredEndpoints);
        if (state.securityScore) setSecurityScore(state.securityScore);
        if (state.generatedTests) setGeneratedTests(state.generatedTests);
        if (state.metadata) setMetadata(state.metadata);
        if (state.testResults) setTestResults(state.testResults);
        if (state.discoveryState && state.discoveryState !== 'discovering') {
          setDiscoveryState(state.discoveryState);
        }
        // Restore auth config
        if (state.authType) setAuthType(state.authType);
        if (state.savedApi) setSavedApi(state.savedApi);
        if (state.authToken) setAuthToken(state.authToken);
        if (state.apiKey) setApiKey(state.apiKey);
        if (state.apiKeyHeader) setApiKeyHeader(state.apiKeyHeader);
        // Auto-select all tests if we have them
        if (state.generatedTests?.length > 0) {
          setSelectedTests(new Set(state.generatedTests.map(t => t.id)));
        }
      } catch (e) {
        console.error('Failed to load saved Auto-Discovery state:', e);
      }
    }
  }, []);

  // Save state to localStorage whenever important data changes
  useEffect(() => {
    if (discoveryState === 'discovering') return; // Don't save during discovery

    const stateToSave = {
      targetUrl,
      discoveredEndpoints,
      securityScore,
      generatedTests,
      metadata,
      testResults,
      discoveryState,
      authType,
      savedApi,                // a reference only; it holds no credential
      apiKeyHeader,            // the token and key themselves are never kept in localStorage
      savedAt: new Date().toISOString()
    };
    localStorage.setItem('autoDiscoveryState', JSON.stringify(stateToSave));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deps kept as they were so the save timing is unchanged; a savedApi change alone does not trigger a save
  }, [targetUrl, discoveredEndpoints, securityScore, generatedTests, metadata, testResults, discoveryState, authType, authToken, apiKey, apiKeyHeader]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  // Build auth config object
  const buildAuthConfig = () => {
    if (authType === 'none') return null;
    if (authType === 'profile') {
      return savedApi ? { type: 'profile', profile_id: savedApi.profile_id } : null;
    }

    const config = { type: authType };

    if (authType === 'bearer') {
      config.token = authToken;
    } else if (authType === 'api_key') {
      config.api_key = apiKey;
      config.api_key_header = apiKeyHeader;
    } else if (authType === 'basic') {
      config.username = basicUsername;
      config.password = basicPassword;
    }

    return config;
  };

  // Start discovery using SSE streaming for real-time progress updates
  const startDiscovery = async () => {
    if (!targetUrl.trim()) {
      setError('Please enter a URL');
      return;
    }

    setDiscoveryState('discovering');
    setLiveProgress([]);
    setDiscoveredEndpoints([]);
    setSecurityScore(null);
    setGeneratedTests([]);
    setError(null);
    setTestResults(null);
    setSelectedTests(new Set());

    abortControllerRef.current = new AbortController();
    const collectedEndpoints = [];

    try {
      const response = await fetch(`${API_BASE_URL}/discovery/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({
          target_url: targetUrl,
          discovery_methods: ['all'],
          auth_config: buildAuthConfig(),
          test_types: ['smoke', 'security', 'functional']
        }),
        signal: abortControllerRef.current.signal
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.detail || 'Discovery failed');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let completed = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          try {
            const event = JSON.parse(line.slice(6));
            switch (event.type) {
              case 'endpoint':
                collectedEndpoints.push(event.endpoint);
                setDiscoveredEndpoints([...collectedEndpoints]);
                break;
              case 'security':
                setSecurityScore(event.score);
                break;
              case 'tests':
                setGeneratedTests(event.tests || []);
                setSelectedTests(new Set((event.tests || []).map(t => t.id)));
                break;
              case 'progress':
                setLiveProgress(prev => {
                  const filtered = prev.filter(p => p.step !== event.step);
                  return [...filtered, { step: event.step, status: event.status, message: event.message, detail: event.detail }];
                });
                break;
              case 'complete':
                completed = true;
                setMetadata({
                  methods_used: ['openapi', 'crawler', 'wellknown'],
                  endpoint_sources: {
                    openapi: collectedEndpoints.filter(e => e.source === 'openapi').length,
                    crawler: collectedEndpoints.filter(e => e.source === 'crawler').length,
                    wellknown: collectedEndpoints.filter(e => e.source === 'wellknown').length,
                  },
                  test_categories: {}
                });
                setDiscoveryState('complete');
                break;
              default:
                break;
            }
          } catch {
            // Ignore SSE parse errors
          }
        }
      }

      if (!completed) {
        setDiscoveryState('complete');
      }

    } catch (err) {
      if (err.name === 'AbortError') return;
      setError(err.message);
      setDiscoveryState('error');
    }
  };

  // Run selected tests
  const runTests = async () => {
    const testsToRun = generatedTests.filter(t => selectedTests.has(t.id));

    if (testsToRun.length === 0) {
      setError('Please select at least one test to run');
      return;
    }

    setRunningTests(true);
    setTestResults(null);

    try {
      const response = await fetch(`${API_BASE_URL}/discovery/run-quick`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({
          tests: testsToRun,
          target_url: targetUrl,
          auth_config: buildAuthConfig(),
          timeout: 30
        })
      });

      if (!response.ok) {
        throw new Error('Test execution failed');
      }

      const data = await response.json();
      setTestResults(data);
      saveTestRun({
        module: 'auto-discovery',
        apiUrl: targetUrl,
        totalTests: data.total ?? 0,
        passed: data.passed ?? 0,
        failed: data.failed ?? 0,
        overallStatus: (data.failed ?? 0) === 0 ? 'PASS' : 'FAIL'
      });

    } catch (err) {
      setError(err.message);
    } finally {
      setRunningTests(false);
    }
  };

  // Export results as JSON
  const exportResults = () => {
    const exportData = {
      target_url: targetUrl,
      discovered_at: new Date().toISOString(),
      endpoints: discoveredEndpoints,
      security_score: securityScore,
      generated_tests: generatedTests,
      test_results: testResults,
      metadata: metadata
    };

    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `discovery-${new URL(targetUrl).hostname}-${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Copy endpoint to clipboard
  const copyEndpoint = (endpoint) => {
    navigator.clipboard.writeText(`${targetUrl}${endpoint.path}`);
    setCopiedEndpoint(endpoint.id);
    setTimeout(() => setCopiedEndpoint(null), 2000);
  };

  // Navigate to Functional Testing with discovered data
  const openInFunctionalTesting = () => {
    const discoveryData = {
      targetUrl,
      endpoints: discoveredEndpoints,
      securityScore,
      generatedTests: generatedTests.filter(t => t.category === 'functional' || t.category === 'security'),
      timestamp: new Date().toISOString()
    };
    localStorage.setItem('discoveryData', JSON.stringify(discoveryData));
    navigate('/functional');
  };

  // Navigate to Smoke Testing with discovered data
  const openInSmokeTesting = () => {
    // Convert discovered endpoints to smoke test format
    const smokeEndpoints = discoveredEndpoints.map((ep, index) => ({
      id: Date.now() + index,
      name: ep.description || `${ep.method} ${ep.path}`,
      url: `${targetUrl}${ep.path}`,
      method: ep.method,
      maxTime: 2000,
      critical: ep.confidence > 0.7,
      expectedStatus: ep.auth_required ? 401 : 200
    }));

    const discoveryData = {
      targetUrl,
      endpoints: smokeEndpoints,
      securityScore,
      timestamp: new Date().toISOString()
    };
    localStorage.setItem('discoveryData', JSON.stringify(discoveryData));
    // Carry the authentication over in memory (router state), so the health
    // checks are sent with the same credentials discovery used.
    const carried = authType === 'profile' ? savedApi : buildAuthConfig();
    navigate('/smoke', { state: { auth: carried || { type: 'none' } } });
  };

  // Toggle section
  const toggleSection = (section) => {
    setExpandedSections(prev => ({
      ...prev,
      [section]: !prev[section]
    }));
  };

  // Toggle test selection
  const toggleTestSelection = (testId) => {
    setSelectedTests(prev => {
      const next = new Set(prev);
      if (next.has(testId)) {
        next.delete(testId);
      } else {
        next.add(testId);
      }
      return next;
    });
  };

  // Select all/none tests
  const toggleAllTests = () => {
    if (selectedTests.size === generatedTests.length) {
      setSelectedTests(new Set());
    } else {
      setSelectedTests(new Set(generatedTests.map(t => t.id)));
    }
  };

  // Get method color
  const getMethodColor = (method) => {
    const colors = {
      GET: 'bg-fq-pass-bg text-fq-pass border-fq-pass',
      POST: 'bg-fq-info-bg text-fq-link border-fq-focus',
      PUT: 'bg-fq-warn-bg text-fq-warn border-fq-warn',
      PATCH: 'bg-fq-warn-bg text-fq-warn border-fq-warn',
      DELETE: 'bg-fq-fail-bg text-fq-fail border-fq-fail-line',
    };
    return colors[method] || 'bg-fq-selected text-fq-muted border-fq-line-strong';
  };

  // Get category color
  const getCategoryColor = (category) => {
    const colors = {
      smoke: 'bg-fq-pass-bg text-fq-pass',
      security: 'bg-fq-fail-bg text-fq-fail',
      functional: 'bg-fq-info-bg text-fq-link'
    };
    return colors[category] || 'bg-fq-selected text-fq-muted';
  };

  // Get severity color
  const getSeverityColor = (severity) => {
    const colors = {
      critical: 'text-fq-fail',
      high: 'text-fq-warn',
      medium: 'text-fq-warn',
      low: 'text-fq-link',
      info: 'text-fq-muted'
    };
    return colors[severity] || 'text-fq-muted';
  };

  // Get grade color
  const getGradeColor = (grade) => {
    const colors = {
      A: 'text-fq-pass',
      B: 'text-fq-soft',
      C: 'text-fq-warn',
      D: 'text-fq-warn',
      F: 'text-fq-fail'
    };
    return colors[grade] || 'text-fq-muted';
  };

  // Security score gauge component
  const SecurityGauge = ({ score, grade }) => {
    const rotation = (score / 100) * 180 - 90;

    return (
      <div className="relative w-48 h-24 mx-auto">
        {/* Background arc */}
        <div className="absolute inset-0 overflow-hidden">
          <div className="w-48 h-48 rounded-full border-8 border-fq-line" style={{ clipPath: 'polygon(0 0, 100% 0, 100% 50%, 0 50%)' }} />
        </div>

        {/* Colored sections */}
        <div className="absolute inset-0 overflow-hidden">
          <div
            className="w-48 h-48 rounded-full"
            style={{
              background: `var(--fq-fail-bg)`,
              clipPath: 'polygon(0 0, 100% 0, 100% 50%, 0 50%)'
            }}
          />
        </div>

        {/* Needle */}
        <div
          className="absolute bottom-0 left-1/2 w-1 h-20 bg-fq-panel origin-bottom transition-transform duration-1000"
          style={{ transform: `translateX(-50%) rotate(${rotation}deg)` }}
        />

        {/* Center circle */}
        <div className="absolute bottom-0 left-1/2 transform -translate-x-1/2 translate-y-1/2 w-8 h-8 bg-fq-raised rounded-full border-2 border-fq-line-strong flex items-center justify-center">
          <span className={`text-[13px] font-semibold ${getGradeColor(grade)}`}>{grade}</span>
        </div>

        {/* Score display */}
        <div className="absolute -bottom-8 left-1/2 transform -translate-x-1/2 text-center">
          <span className="text-[13px] font-semibold text-fq-text">{score}</span>
          <span className="text-fq-muted text-[13px]">/100</span>
        </div>
      </div>
    );
  };

  return (
    <Page
      bare
      title="Scan"
      subtitle="Discover · find the endpoints of an API"
      actions={<AreaTabs tabs={SCAN_AREA_TABS} />}
    >
      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-4 py-5">
        {/* URL Input Section */}
        <div className="bg-fq-raised rounded-md border border-fq-line p-4 mb-5">
          <div className="flex items-center gap-3 mb-4">
            <Globe className="text-fq-pass" size={24} />
            <h2 className="text-[15px] font-semibold text-fq-text">Target API</h2>
          </div>

          <div className="flex flex-col lg:flex-row gap-4">
            <div className="flex-1">
              <div className="relative">
                <input
                  type="text"
                  value={targetUrl}
                  onChange={(e) => setTargetUrl(e.target.value)}
                  placeholder="https://api.example.com or https://api.example.com/swagger.json"
                  className="w-full px-4 py-3 bg-fq-raised border border-fq-line-strong rounded text-fq-text placeholder:text-fq-disabled focus:outline-none focus:border-transparent"
                  disabled={discoveryState === 'discovering'}
                />
                {targetUrl && (
                  <div className="absolute right-3 top-1/2 -translate-y-1/2">
                    {targetUrl.includes('swagger') || targetUrl.includes('openapi') ? (
                      <span className="px-2 py-1 bg-fq-info-bg text-fq-link text-xs rounded-full">OpenAPI Spec</span>
                    ) : (
                      <span className="px-2 py-1 bg-fq-pass-bg text-fq-pass text-xs rounded-full">Base URL</span>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => setShowAuthConfig(!showAuthConfig)}
                className={`px-4 py-3 rounded border transition-all flex items-center gap-2 ${
                  authType !== 'none'
                    ? 'bg-fq-pass-bg border-fq-pass text-fq-pass'
                    : 'bg-fq-raised border-fq-line-strong text-fq-muted hover:border-fq-line-strong'
                }`}
              >
                {authType !== 'none' ? <Lock size={20} /> : <Unlock size={20} />}
                <span className="hidden sm:inline">Auth</span>
                {showAuthConfig ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </button>

              <button
                onClick={startDiscovery}
                disabled={discoveryState === 'discovering' || !targetUrl.trim()}
                className="px-4 py-3 bg-fq-app text-fq-text rounded font-semibold transition-all flex items-center gap-2 shadow-lg hover:"
              >
                {discoveryState === 'discovering' ? (
                  <>
                    <Loader2 size={20} className="animate-spin" />
                    <span>Discovering...</span>
                  </>
                ) : (
                  <>
                    <Search size={20} />
                    <span>Discover</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <ApiProfileBar
            className="mt-4"
            baseUrl={targetUrl}
            auth={authType === 'profile' && savedApi ? savedApi : (buildAuthConfig() || { type: 'none' })}
            urlLabel="target URL"
            onUse={({ baseUrl, auth }) => { if (baseUrl) setTargetUrl(baseUrl); setAuthType('profile'); setSavedApi(auth); }}
            onClear={() => { setAuthType('none'); setSavedApi(null); }}
          />

          {/* Auth Configuration */}
          {showAuthConfig && authType !== 'profile' && (
            <div className="mt-4 p-4 bg-fq-raised rounded border border-fq-line">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div>
                  <label className="block text-[13px] text-fq-muted mb-2">Auth Type</label>
                  <select
                    value={authType}
                    onChange={(e) => setAuthType(e.target.value)}
                    className="w-full px-3 py-2 bg-fq-selected border border-fq-line-strong rounded text-fq-text focus:outline-none"
                  >
                    <option value="none">None</option>
                    <option value="bearer">Bearer Token</option>
                    <option value="api_key">API Key</option>
                    <option value="basic">Basic Auth</option>
                  </select>
                </div>

                {authType === 'bearer' && (
                  <div className="md:col-span-3">
                    <label className="block text-[13px] text-fq-muted mb-2">Bearer Token</label>
                    <input
                      type="password"
                      value={authToken}
                      onChange={(e) => setAuthToken(e.target.value)}
                      placeholder="Enter your bearer token"
                      className="w-full px-3 py-2 bg-fq-selected border border-fq-line-strong rounded text-fq-text placeholder:text-fq-disabled focus:outline-none"
                    />
                  </div>
                )}

                {authType === 'api_key' && (
                  <>
                    <div>
                      <label className="block text-[13px] text-fq-muted mb-2">Header Name</label>
                      <input
                        type="text"
                        value={apiKeyHeader}
                        onChange={(e) => setApiKeyHeader(e.target.value)}
                        placeholder="X-API-Key"
                        className="w-full px-3 py-2 bg-fq-selected border border-fq-line-strong rounded text-fq-text placeholder:text-fq-disabled focus:outline-none"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-[13px] text-fq-muted mb-2">API Key</label>
                      <input
                        type="password"
                        value={apiKey}
                        onChange={(e) => setApiKey(e.target.value)}
                        placeholder="Enter your API key"
                        className="w-full px-3 py-2 bg-fq-selected border border-fq-line-strong rounded text-fq-text placeholder:text-fq-disabled focus:outline-none"
                      />
                    </div>
                  </>
                )}

                {authType === 'basic' && (
                  <>
                    <div>
                      <label className="block text-[13px] text-fq-muted mb-2">Username</label>
                      <input
                        type="text"
                        value={basicUsername}
                        onChange={(e) => setBasicUsername(e.target.value)}
                        placeholder="Username"
                        className="w-full px-3 py-2 bg-fq-selected border border-fq-line-strong rounded text-fq-text placeholder:text-fq-disabled focus:outline-none"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-[13px] text-fq-muted mb-2">Password</label>
                      <input
                        type="password"
                        value={basicPassword}
                        onChange={(e) => setBasicPassword(e.target.value)}
                        placeholder="Password"
                        className="w-full px-3 py-2 bg-fq-selected border border-fq-line-strong rounded text-fq-text placeholder:text-fq-disabled focus:outline-none"
                      />
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Error Display */}
          {error && (
            <div className="mt-4 p-4 bg-fq-fail-bg border border-fq-fail-line rounded flex items-center gap-3">
              <AlertTriangle className="text-fq-fail flex-shrink-0" size={20} />
              <span className="text-fq-fail">{error}</span>
              <button
                onClick={() => setError(null)}
                className="ml-auto text-fq-fail hover:text-fq-fail"
              >
                <XCircle size={20} />
              </button>
            </div>
          )}
        </div>

        {/* Progress Section */}
        {discoveryState === 'discovering' && (
          <div className="bg-fq-raised rounded-md border border-fq-line p-4 mb-8">
            <div className="flex items-center gap-3 mb-4">
              <Loader2 className="text-fq-pass animate-spin" size={24} />
              <h2 className="text-[15px] font-semibold text-fq-text">Discovering API...</h2>
            </div>

            <div className="space-y-3">
              {['openapi', 'crawler', 'wellknown', 'security', 'tests'].map((step) => {
                const progress = liveProgress.find(p => p.step === step);
                const status = progress?.status || 'pending';

                return (
                  <div key={step} className="flex items-center gap-3">
                    {status === 'complete' && <CheckCircle className="text-fq-pass" size={20} />}
                    {status === 'running' && <Loader2 className="text-fq-pass animate-spin" size={20} />}
                    {status === 'pending' && <div className="w-5 h-5 rounded-full border-2 border-fq-line-strong" />}
                    {status === 'error' && <XCircle className="text-fq-fail" size={20} />}

                    <span className={`text-[13px] ${status === 'complete' ? 'text-fq-pass' : status === 'running' ? 'text-fq-pass' : status === 'error' ? 'text-fq-fail' : 'text-fq-muted'}`}>
                      {step === 'openapi' && 'Checking for OpenAPI/Swagger spec...'}
                      {step === 'crawler' && 'Scanning common API paths...'}
                      {step === 'wellknown' && 'Checking well-known endpoints...'}
                      {step === 'security' && 'Analyzing security headers...'}
                      {step === 'tests' && 'Generating test cases...'}
                    </span>

                    {progress?.detail && (
                      <span className="text-xs text-fq-muted">({progress.detail})</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Zero endpoints found state */}
        {discoveryState === 'complete' && discoveredEndpoints.length === 0 && (
          <div className="bg-fq-raised rounded-md border border-fq-warn p-4 mb-8 text-center">
            <AlertTriangle className="text-fq-warn mx-auto mb-4" size={48} />
            <h2 className="text-[15px] font-semibold text-fq-text mb-2">No Endpoints Discovered</h2>
            <p className="text-fq-muted mb-6 max-w-lg mx-auto">
              No OpenAPI spec was found and the path crawler returned no active endpoints.
              This usually means one of the following:
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-left max-w-2xl mx-auto mb-8">
              <div className="bg-fq-raised rounded p-4 border border-fq-line">
                <p className="text-fq-warn font-semibold text-[13px] mb-1">No OpenAPI spec exposed</p>
                <p className="text-fq-muted text-xs">The API doesn't publish a <code className="text-fq-pass">/openapi.json</code> or <code className="text-fq-pass">/swagger.json</code> endpoint.</p>
              </div>
              <div className="bg-fq-raised rounded p-4 border border-fq-line">
                <p className="text-fq-warn font-semibold text-[13px] mb-1">Wrong URL type</p>
                <p className="text-fq-muted text-xs">Entered a spec file URL (Gist, raw) instead of the API base URL, or vice versa.</p>
              </div>
              <div className="bg-fq-raised rounded p-4 border border-fq-line">
                <p className="text-fq-warn font-semibold text-[13px] mb-1">Paths blocked</p>
                <p className="text-fq-muted text-xs">The server returns 404 for all probe paths or rate-limited the discovery requests.</p>
              </div>
            </div>
            <div className="text-[13px] text-fq-muted mb-4">Try these working examples:</div>
            <div className="flex flex-wrap gap-2 justify-center mb-6">
              {[
                'https://petstore3.swagger.io/api/v3',
                'https://dummyjson.com',
                'https://jsonplaceholder.typicode.com',
              ].map(url => (
                <button
                  key={url}
                  onClick={() => setTargetUrl(url)}
                  className="px-3 py-1.5 bg-fq-pass-bg hover:bg-fq-pass-bg text-fq-pass text-xs rounded border border-fq-pass transition-all font-mono"
                >
                  {url}
                </button>
              ))}
            </div>
            <p className="text-fq-muted text-xs">
              To use a raw spec file URL (GitHub Gist, pastebin), paste the direct URL ending in <code className="text-fq-pass">.json</code> or <code className="text-fq-pass">.yaml</code>
            </p>
          </div>
        )}

        {/* Results Section */}
        {discoveryState === 'complete' && discoveredEndpoints.length > 0 && (
          <>
            {/* Summary Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
              <div className="bg-fq-raised rounded-md border border-fq-line p-4">
                <div className="flex items-center gap-3 mb-2">
                  <div className="w-10 h-10 bg-fq-info-bg rounded flex items-center justify-center">
                    <Globe className="text-fq-link" size={20} />
                  </div>
                  <span className="text-fq-muted">Endpoints Found</span>
                </div>
                <div className="text-4xl font-semibold text-fq-text">{discoveredEndpoints.length}</div>
                {metadata && (
                  <div className="mt-2 text-xs text-fq-muted">
                    OpenAPI: {metadata.endpoint_sources?.openapi || 0} |
                    Crawler: {metadata.endpoint_sources?.crawler || 0} |
                    Well-known: {metadata.endpoint_sources?.wellknown || 0}
                  </div>
                )}
              </div>

              <div className="bg-fq-raised rounded-md border border-fq-line p-4">
                <div className="flex items-center gap-3 mb-2">
                  <div className="w-10 h-10 bg-fq-pass-bg rounded flex items-center justify-center">
                    <Shield className="text-fq-pass" size={20} />
                  </div>
                  <span className="text-fq-muted">Security Score</span>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className={`text-4xl font-semibold ${getGradeColor(securityScore?.grade)}`}>
                    {securityScore?.score || 0}
                  </span>
                  <span className="text-fq-muted">/100</span>
                  <span className={`text-[13px] font-semibold ml-2 ${getGradeColor(securityScore?.grade)}`}>
                    ({securityScore?.grade || 'N/A'})
                  </span>
                </div>
                <div className="mt-2 text-xs text-fq-muted">
                  {securityScore?.findings?.length || 0} findings
                </div>
              </div>

              <div className="bg-fq-raised rounded-md border border-fq-line p-4">
                <div className="flex items-center gap-3 mb-2">
                  <div className="w-10 h-10 bg-fq-info-bg rounded flex items-center justify-center">
                    <FileText className="text-fq-shield" size={20} />
                  </div>
                  <span className="text-fq-muted">Tests Generated</span>
                </div>
                <div className="text-4xl font-semibold text-fq-text">{generatedTests.length}</div>
                {metadata && (
                  <div className="mt-2 text-xs text-fq-muted">
                    Smoke: {metadata.test_categories?.smoke || 0} |
                    Security: {metadata.test_categories?.security || 0} |
                    Functional: {metadata.test_categories?.functional || 0}
                  </div>
                )}
              </div>
            </div>

            {/* Discovered Endpoints */}
            <div className="bg-fq-raised rounded-md border border-fq-line mb-8 overflow-hidden">
              <button
                onClick={() => toggleSection('endpoints')}
                className="w-full p-4 flex items-center justify-between hover:bg-fq-raised transition-colors"
              >
                <div className="flex items-center gap-3">
                  <Globe className="text-fq-link" size={24} />
                  <h2 className="text-[15px] font-semibold text-fq-text">Discovered Endpoints</h2>
                  <span className="px-2 py-1 bg-fq-info-bg text-fq-link text-[13px] rounded-full">
                    {discoveredEndpoints.length}
                  </span>
                </div>
                {expandedSections.endpoints ? <ChevronUp className="text-fq-muted" /> : <ChevronDown className="text-fq-muted" />}
              </button>

              {expandedSections.endpoints && (
                <div className="px-4 pb-6">
                  <div className="space-y-3 max-h-96 overflow-y-auto">
                    {discoveredEndpoints.map((endpoint) => (
                      <div
                        key={endpoint.id}
                        className="flex items-center gap-4 p-4 bg-fq-raised rounded border border-fq-line hover:border-fq-line-strong transition-all"
                      >
                        <span className={`px-3 py-1 text-xs font-semibold rounded border ${getMethodColor(endpoint.method)}`}>
                          {endpoint.method}
                        </span>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <code className="text-fq-text font-mono text-[13px] truncate">{endpoint.path}</code>
                            {endpoint.auth_required && (
                              <Lock className="text-fq-warn flex-shrink-0" size={14} />
                            )}
                          </div>
                          {endpoint.description && (
                            <p className="text-xs text-fq-muted mt-1 truncate">{endpoint.description}</p>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="px-2 py-1 bg-fq-selected text-fq-muted text-xs rounded">
                            {endpoint.source}
                          </span>
                          <span className="text-xs text-fq-muted">
                            {Math.round(endpoint.confidence * 100)}%
                          </span>
                          <button
                            onClick={() => copyEndpoint(endpoint)}
                            className="p-2 hover:bg-fq-raised rounded transition-colors"
                          >
                            {copiedEndpoint === endpoint.id ? (
                              <Check className="text-fq-pass" size={16} />
                            ) : (
                              <Copy className="text-fq-muted" size={16} />
                            )}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Security Analysis */}
            <div className="bg-fq-raised rounded-md border border-fq-line mb-8 overflow-hidden">
              <button
                onClick={() => toggleSection('security')}
                className="w-full p-4 flex items-center justify-between hover:bg-fq-raised transition-colors"
              >
                <div className="flex items-center gap-3">
                  <Shield className="text-fq-pass" size={24} />
                  <h2 className="text-[15px] font-semibold text-fq-text">Security Analysis</h2>
                  <span className={`px-2 py-1 bg-opacity-20 text-[13px] rounded-full ${getGradeColor(securityScore?.grade)} bg-current`}>
                    Grade {securityScore?.grade}
                  </span>
                </div>
                {expandedSections.security ? <ChevronUp className="text-fq-muted" /> : <ChevronDown className="text-fq-muted" />}
              </button>

              {expandedSections.security && securityScore && (
                <div className="px-4 pb-6">
                  <div className="flex flex-col md:flex-row gap-8">
                    {/* Gauge */}
                    <div className="flex-shrink-0 pt-4">
                      <SecurityGauge score={securityScore.score} grade={securityScore.grade} />
                      <div className="text-center mt-12 text-[13px] text-fq-muted">
                        {securityScore.checks_passed}/{securityScore.checks_total} checks passed
                      </div>
                    </div>

                    {/* Findings */}
                    <div className="flex-1 space-y-3 max-h-80 overflow-y-auto">
                      {securityScore.findings.length === 0 ? (
                        <div className="text-center py-4 text-fq-muted">
                          <CheckCircle className="mx-auto mb-2" size={40} />
                          <p>No security issues found!</p>
                        </div>
                      ) : (
                        securityScore.findings.map((finding, index) => (
                          <div
                            key={index}
                            className="p-4 bg-fq-raised rounded border border-fq-line"
                          >
                            <div className="flex items-start gap-3">
                              <AlertTriangle className={`flex-shrink-0 ${getSeverityColor(finding.severity)}`} size={20} />
                              <div className="flex-1">
                                <div className="flex items-center gap-2 mb-1">
                                  <span className={`font-semibold ${getSeverityColor(finding.severity)}`}>
                                    {finding.title}
                                  </span>
                                  <span className="px-2 py-0.5 bg-fq-selected text-fq-muted text-xs rounded capitalize">
                                    {finding.severity}
                                  </span>
                                </div>
                                <p className="text-[13px] text-fq-muted">{finding.description}</p>
                                {finding.recommendation && (
                                  <p className="text-xs text-fq-pass mt-2">
                                    Recommendation: {finding.recommendation}
                                  </p>
                                )}
                              </div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Generated Tests */}
            <div className="bg-fq-raised rounded-md border border-fq-line mb-8 overflow-hidden">
              <button
                onClick={() => toggleSection('tests')}
                className="w-full p-4 flex items-center justify-between hover:bg-fq-raised transition-colors"
              >
                <div className="flex items-center gap-3">
                  <FileText className="text-fq-shield" size={24} />
                  <h2 className="text-[15px] font-semibold text-fq-text">Generated Tests</h2>
                  <span className="px-2 py-1 bg-fq-info-bg text-fq-shield text-[13px] rounded-full">
                    {generatedTests.length}
                  </span>
                </div>
                {expandedSections.tests ? <ChevronUp className="text-fq-muted" /> : <ChevronDown className="text-fq-muted" />}
              </button>

              {expandedSections.tests && (
                <div className="px-4 pb-6">
                  {/* Test Actions */}
                  <div className="flex items-center gap-4 mb-4">
                    <button
                      onClick={toggleAllTests}
                      className="px-4 py-2 bg-fq-selected hover:bg-fq-selected text-fq-text rounded transition-colors text-[13px]"
                    >
                      {selectedTests.size === generatedTests.length ? 'Deselect All' : 'Select All'}
                    </button>

                    <span className="text-[13px] text-fq-muted">
                      {selectedTests.size} of {generatedTests.length} selected
                    </span>

                    <div className="flex-1" />

                    <button
                      onClick={runTests}
                      disabled={runningTests || selectedTests.size === 0}
                      className="px-4 py-2 bg-fq-app text-fq-text rounded transition-all flex items-center gap-2"
                    >
                      {runningTests ? (
                        <>
                          <Loader2 size={16} className="animate-spin" />
                          Running...
                        </>
                      ) : (
                        <>
                          <Play size={16} />
                          Run Selected
                        </>
                      )}
                    </button>

                    <button
                      onClick={exportResults}
                      className="px-4 py-2 bg-fq-selected hover:bg-fq-selected text-fq-text rounded transition-colors flex items-center gap-2"
                    >
                      <Download size={16} />
                      Export
                    </button>
                  </div>

                  {/* Test Results Summary */}
                  {testResults && (
                    <div className="mb-4 p-4 bg-fq-raised rounded border border-fq-line">
                      <div className="flex items-center gap-6">
                        <div className="flex items-center gap-2">
                          <Activity className="text-fq-link" size={20} />
                          <span className="text-fq-muted">Total:</span>
                          <span className="text-fq-text font-semibold">{testResults.total}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <CheckCircle className="text-fq-pass" size={20} />
                          <span className="text-fq-muted">Passed:</span>
                          <span className="text-fq-pass font-semibold">{testResults.passed}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <XCircle className="text-fq-fail" size={20} />
                          <span className="text-fq-muted">Failed:</span>
                          <span className="text-fq-fail font-semibold">{testResults.failed}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Zap className="text-fq-warn" size={20} />
                          <span className="text-fq-muted">Duration:</span>
                          <span className="text-fq-text font-semibold">{testResults.duration_ms}ms</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Test List */}
                  <div className="space-y-2 max-h-96 overflow-y-auto">
                    {generatedTests.map((test) => {
                      const result = testResults?.results?.find(r => r.test_id === test.id);

                      return (
                        <div
                          key={test.id}
                          className={`flex items-center gap-4 p-4 rounded border transition-all cursor-pointer ${
                            selectedTests.has(test.id)
                              ? 'bg-fq-pass-bg border-fq-pass'
                              : 'bg-fq-raised border-fq-line hover:border-fq-line-strong'
                          }`}
                          onClick={() => toggleTestSelection(test.id)}
                        >
                          <input
                            type="checkbox"
                            checked={selectedTests.has(test.id)}
                            onChange={() => toggleTestSelection(test.id)}
                            className="w-4 h-4 rounded border-fq-line-strong bg-fq-selected text-fq-pass"
                            onClick={(e) => e.stopPropagation()}
                          />

                          <span className={`px-2 py-1 text-xs rounded ${getCategoryColor(test.category)}`}>
                            {test.category}
                          </span>

                          <span className={`px-2 py-0.5 text-xs font-semibold rounded border ${getMethodColor(test.method)}`}>
                            {test.method}
                          </span>

                          <div className="flex-1 min-w-0">
                            <p className="text-[13px] text-fq-text truncate">{test.name}</p>
                            <p className="text-xs text-fq-muted truncate">{test.endpoint}</p>
                          </div>

                          {result && (
                            <div className="flex items-center gap-2">
                              {result.passed ? (
                                <CheckCircle className="text-fq-pass" size={20} />
                              ) : (
                                <XCircle className="text-fq-fail" size={20} />
                              )}
                              <span className="text-xs text-fq-muted">
                                {result.status_code || 'Error'} / {result.response_time_ms}ms
                              </span>
                            </div>
                          )}

                          {test.severity && (
                            <span className={`px-2 py-0.5 text-xs rounded capitalize ${getSeverityColor(test.severity)} bg-current bg-opacity-20`}>
                              {test.severity}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Recent Runs History */}
            <div className="bg-fq-raised border border-fq-line rounded-md p-4 mb-6">
              <RecentRuns module="auto-discovery" />
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap gap-4 justify-center">
              <button
                onClick={() => {
                  setDiscoveryState('idle');
                  setTargetUrl('');
                  setDiscoveredEndpoints([]);
                  setSecurityScore(null);
                  setGeneratedTests([]);
                  setTestResults(null);
                }}
                className="px-4 py-3 bg-fq-selected hover:bg-fq-selected text-fq-text rounded transition-all flex items-center gap-2"
              >
                <RefreshCw size={20} />
                New Discovery
              </button>

              <button
                onClick={openInFunctionalTesting}
                className="px-4 py-3 bg-fq-action hover:bg-fq-action-hover text-fq-on-action rounded transition-all flex items-center gap-2"
              >
                <ExternalLink size={20} />
                Open in Functional Testing
              </button>

              <button
                onClick={openInSmokeTesting}
                className="px-4 py-3 bg-fq-pass hover:bg-fq-pass text-fq-app rounded transition-all flex items-center gap-2"
              >
                <Zap size={20} />
                Run health checks
              </button>
            </div>
          </>
        )}

        {/* Empty State */}
        {discoveryState === 'idle' && (
          <div className="text-center py-4">
            <div className="w-24 h-24 bg-fq-pass-bg rounded-full flex items-center justify-center mx-auto mb-6">
              <Search className="text-fq-pass" size={48} />
            </div>
            <h2 className="text-[13px] font-semibold text-fq-text mb-3">Ready to Discover</h2>
            <p className="text-fq-muted max-w-lg mx-auto mb-5">
              Enter a URL above to automatically discover API endpoints, analyze security headers,
              and generate comprehensive test cases - all with zero configuration.
            </p>
            <div className="flex flex-wrap justify-center gap-4 text-[13px]">
              <div className="flex items-center gap-2 px-4 py-2 bg-fq-raised rounded">
                <CheckCircle className="text-fq-pass" size={16} />
                <span className="text-fq-soft">OpenAPI/Swagger Detection</span>
              </div>
              <div className="flex items-center gap-2 px-4 py-2 bg-fq-raised rounded">
                <CheckCircle className="text-fq-pass" size={16} />
                <span className="text-fq-soft">50+ Common Paths</span>
              </div>
              <div className="flex items-center gap-2 px-4 py-2 bg-fq-raised rounded">
                <CheckCircle className="text-fq-pass" size={16} />
                <span className="text-fq-soft">Security Scoring</span>
              </div>
              <div className="flex items-center gap-2 px-4 py-2 bg-fq-raised rounded">
                <CheckCircle className="text-fq-pass" size={16} />
                <span className="text-fq-soft">Auto Test Generation</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="max-w-7xl mx-auto px-4 py-4 mt-4 border-t border-fq-line">
        <div className="text-center text-fq-muted text-[13px]">
          <p className="font-semibold">Flasqo</p>
          <p className="text-xs text-fq-muted">by EvoluneEdgeTech</p>
          <p className="mt-2">Professional API Testing Platform - Auto-Discovery Module</p>
        </div>
      </div>
    </Page>
  );
}

export default AutoDiscoveryApp;
