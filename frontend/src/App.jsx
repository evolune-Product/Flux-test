import React, { useState, useEffect } from 'react';
import { ChevronRight, Check, Settings, Lock, Zap, Play, Download, RefreshCw, FileJson, FileText, Loader, Edit, Trash2, Plus, X, User, Github, Activity, AlertTriangle, CheckCircle, XCircle } from 'lucide-react';
import GitHubIntegration from './GitHubIntegration.jsx';
import AIAnalysisPanel from './AIAnalysisPanel.jsx';
import { saveTestRun } from './testHistoryUtils.js';
import RecentRuns from './RecentRuns.jsx';
import { apiFetch } from './lib/api.js';
import { Badge } from './ui';
import Page from './shell/Page.jsx';
import ApiProfileBar from './components/ApiProfileBar.jsx';
import AreaTabs from './components/AreaTabs.jsx';
import { TEST_AREA_TABS } from './lib/areas.js';

// TestResultItem Component with AI Analysis Support
const TestResultItem = ({ result }) => {
  const [analyzing, setAnalyzing] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState(result.ai_analysis || null);
  const [showAnalysis, setShowAnalysis] = useState(false);

  // Check if this failure was auto-analyzed (critical failure)
  const autoAnalyzed = result.ai_analysis !== undefined;

  const handleAnalyzeFailure = async () => {
    setAnalyzing(true);
    try {
      const response = await apiFetch('/analyze-failure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          test_name: result.test,
          test_type: 'functional',
          endpoint: result.endpoint || 'Unknown',
          method: result.method || 'GET',
          expected_status: result.expected_status || 200,
          actual_status: result.actual_status || 0,
          error_message: result.details,
          request_data: result.request_data || {},
          actual_response: result.response_data || {},
          response_time: result.response_data?.time || 0
        })
      });

      if (response.ok) {
        const data = await response.json();
        setAiAnalysis(data.analysis);
        setShowAnalysis(true);
      } else {
        console.error('AI analysis failed:', await response.text());
      }
    } catch (error) {
      console.error('AI analysis error:', error);
    } finally {
      setAnalyzing(false);
    }
  };

  const upper = String(result.status || '').toUpperCase();
  const tone = ['PASS', 'PASSED', 'SUCCESS'].includes(upper) ? 'pass'
    : ['FAIL', 'FAILED', 'ERROR'].includes(upper) ? 'fail'
    : ['SKIP', 'SKIPPED', 'WARNING'].includes(upper) ? 'warn' : 'neutral';
  const frame = { pass: 'bg-fq-pass-bg border-fq-pass', fail: 'bg-fq-fail-bg border-fq-fail-line', warn: 'bg-fq-warn-bg border-fq-warn', neutral: 'bg-fq-selected border-fq-line-strong' }[tone];
  return (
    <div className={`p-3 rounded border-l-2 ${frame}`}>
      <div className="flex items-center gap-2">
        <Badge tone={tone}>{result.status}</Badge>
        <span className="text-[13px] text-fq-text font-medium">{result.test}</span>
      </div>
      <div className="text-xs text-fq-muted mt-1">{result.details}</div>
      <div className="text-xs text-fq-muted mt-0.5">🕐 {result.timestamp}</div>
      {result.status === 'FAIL' && (
        <AIAnalysisPanel
          analysis={showAnalysis || autoAnalyzed ? aiAnalysis : null}
          onAnalyze={!autoAnalyzed && !showAnalysis ? handleAnalyzeFailure : null}
          analyzing={analyzing}
          autoAnalyzed={autoAnalyzed}
        />
      )}
    </div>
  );
};

function App({ user }) {
  const [showGitHub, setShowGitHub] = useState(false);
  const [currentStep, setCurrentStep] = useState(1);
  // The workbench's "Generate tests" arrives with the request it had open
  // (router state); ?url=… (from the command bar) starts the page on that API.
  const [prefill] = useState(() => window.history.state?.usr?.prefill || {});
  const [apiUrl, setApiUrl] = useState(() =>
    prefill.apiUrl || new URLSearchParams(window.location.search).get('url') || 'https://jsonplaceholder.typicode.com/posts');
  const [httpMethod, setHttpMethod] = useState(prefill.httpMethod || 'GET');
  const [sampleData, setSampleData] = useState(prefill.sampleData || '{\n  "title": "Test Post",\n  "body": "This is a test",\n  "userId": 1\n}');
  // Named so it cannot shadow the browser's setTimeout (it used to, which made
  // the delayed step changes below reset this value instead of waiting).
  const [timeout, setRequestTimeout] = useState(10);
  const [authConfig, setAuthConfig] = useState({ type: 'none' });
  // "Save as CI suite" on the results step
  const [suiteName, setSuiteName] = useState('');
  const [suiteStatus, setSuiteStatus] = useState({ state: 'idle', message: '' });
  const [authType, setAuthType] = useState('none');
  const [testCases, setTestCases] = useState([]);
  const [testResults, setTestResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [numTests, setNumTests] = useState(30);
  // Fuzz testing used to be a separate module that was this page with one
  // category and no authentication. It is now a category here; the old /fuzz
  // link lands on this page with only that category selected.
  const [testTypes, setTestTypes] = useState(() => {
    const fuzzOnly = new URLSearchParams(window.location.search).get('focus') === 'fuzz';
    return {
      happy_path: !fuzzOnly,
      edge_cases: !fuzzOnly,
      negative_tests: !fuzzOnly,
      security_tests: !fuzzOnly,
      fuzz_tests: fuzzOnly,
    };
  });
  
  // Custom test editor states
  const [customTests, setCustomTests] = useState([]);
  const [showCustomEditor, setShowCustomEditor] = useState(false);
  const [editingTest, setEditingTest] = useState(null);
  const [customTestForm, setCustomTestForm] = useState({
    method: 'GET',
    endpoint: '',
    description: '',
    data: '',
    params: '',
    expected_status: 200,
    category: 'custom'
  });
  const [nlTestInput, setNlTestInput] = useState('');
  const [nlGenerating, setNlGenerating] = useState(false);
  
  // Test preview states
  const [showTestPreview, setShowTestPreview] = useState(false);
  const [resultsTab, setResultsTab] = useState('results'); // 'results' | 'history'
  const [generatedTests, setGeneratedTests] = useState([]);
  const [previewFilter, setPreviewFilter] = useState('all');
  const [selectedTests, setSelectedTests] = useState([]);

  const steps = [
    { num: 1, icon: '🎯', title: 'Configure API', desc: 'Set up endpoint' },
    { num: 2, icon: '🔒', title: 'Authentication', desc: 'Optional security' },
    { num: 3, icon: '⚙️', title: 'Generate Tests', desc: 'AI-powered' },
    { num: 4, icon: '▶️', title: 'Run Tests', desc: 'Execute & view' },
    { num: 5, icon: '📊', title: 'Results', desc: 'Download reports' }
  ];

  // Highest step the user is allowed to navigate to, based on what they've actually completed.
  // Step 1 → need a URL. Step 2 (auth) is optional so URL unlocks step 3 too.
  // Step 4 → need confirmed test cases. Step 5 → need test results.
  const maxAllowedStep = testResults !== null ? 5
    : testCases.length > 0                    ? 4
    : apiUrl.trim().length > 0                ? 3
    : 1;

  // Warn user before leaving if there's unsaved data
  useEffect(() => {
    const handleBeforeUnload = (e) => {
      // Only warn if there are generated tests or results
      if (generatedTests.length > 0 || testResults) {
        e.preventDefault();
        e.returnValue = 'You have unsaved test data. Are you sure you want to leave?';
        return e.returnValue;
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [generatedTests, testResults]);

  // Load saved state from localStorage on mount
  useEffect(() => {
    // First check for discovery data (from Auto-Discovery navigation)
    const discoveryDataStr = localStorage.getItem('discoveryData');
    if (discoveryDataStr) {
      try {
        const discoveryData = JSON.parse(discoveryDataStr);
        if (discoveryData.targetUrl) {
          setApiUrl(discoveryData.targetUrl);
          setStatusMessage(`Loaded API URL from Auto-Discovery: ${discoveryData.targetUrl}`);
          // Clear the discovery data after loading
          localStorage.removeItem('discoveryData');
          return; // Don't load saved state if we got discovery data
        }
      } catch (e) {
        console.error('Failed to parse discovery data:', e);
      }
    }

    // Clear any saved state on page load - data should not persist after refresh
    localStorage.removeItem('functionalTestingState');
  }, []);

  // Auto-save disabled - data clears on refresh (user is warned via beforeunload)

  // Reset preview when any configuration changes
  const handleConfigChange = (configType, value) => {
    // Clear preview when configuration changes
    if (showTestPreview) {
      setShowTestPreview(false);
      setGeneratedTests([]);
      setSelectedTests([]);
      setStatusMessage('');
    }
    
    // Update the specific configuration
    if (configType === 'numTests') {
      setNumTests(value);
    } else if (configType === 'testTypes') {
      setTestTypes(value);
    }
  };

  // Reset preview when navigating backwards
  const handleStepChange = (stepNumber) => {
    // Block forward navigation beyond what the user has actually completed
    if (stepNumber > maxAllowedStep) return;

    // Clear test preview if going back to step 1 or 2
    if (stepNumber < 3) {
      setShowTestPreview(false);
      setGeneratedTests([]);
      setSelectedTests([]);
      setStatusMessage('');
    }

    // Clear test results if going back before step 5
    if (stepNumber < 5) {
      setTestResults(null);
    }

    setCurrentStep(stepNumber);
  };

  const handleGenerateTests = async () => {
    // Reset previous preview before generating new tests
    setShowTestPreview(false);
    setGeneratedTests([]);
    setSelectedTests([]);
    
    setLoading(true);
    setStatusMessage('Generating test cases...');
    
    try {
      const sampleJson = JSON.parse(sampleData);
      const selectedTypes = Object.keys(testTypes).filter(key => testTypes[key]);
      const hasAuth = authConfig.type !== 'none';

      const response = await apiFetch('/generate-tests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_url: apiUrl,
          http_method: httpMethod,
          sample_data: sampleJson,
          num_tests: numTests,
          test_types: selectedTypes,
          has_auth: hasAuth
        })
      });

      if (!response.ok) {
        throw new Error(`Server error: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();
      
      if (data.test_cases) {
        setGeneratedTests(data.test_cases);
        setSelectedTests(data.test_cases.map((_, idx) => idx)); // Select all by default
        setShowTestPreview(true);
        setStatusMessage(`✅ Generated ${data.test_cases.length} AI tests! Review them below.`);
      } else {
        setStatusMessage('❌ Failed to generate tests');
      }
    } catch (error) {
      setStatusMessage(`❌ Error: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleLoadLibrary = async (bundle = 'essentials') => {
    // Third test-source approach: built-in offline library (no API cost)
    setShowTestPreview(false);
    setGeneratedTests([]);
    setSelectedTests([]);
    setLoading(true);
    setStatusMessage('Loading built-in test library...');
    try {
      let sampleJson = {};
      try { sampleJson = JSON.parse(sampleData); } catch { sampleJson = {}; }
      const response = await apiFetch('/library/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },

        body: JSON.stringify({ api_url: apiUrl, sample_data: sampleJson, bundle }),
      });
      if (!response.ok) throw new Error(`Server error: ${response.status}`);
      const data = await response.json();
      if (data.test_cases) {
        setGeneratedTests(data.test_cases);
        setSelectedTests(data.test_cases.map((_, idx) => idx));
        setShowTestPreview(true);
        setStatusMessage(`✅ Loaded ${data.test_cases.length} built-in tests — no API cost. Review below.`);
      } else {
        setStatusMessage('❌ Failed to load library');
      }
    } catch (error) {
      setStatusMessage(`❌ Error: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleProceedWithTests = () => {
    // Combine selected AI tests with custom tests
    const selectedAITests = generatedTests.filter((_, idx) => selectedTests.includes(idx));
    const allTests = [...selectedAITests, ...customTests];
    setTestCases(allTests);
    setStatusMessage(`✅ Proceeding with ${selectedAITests.length} AI + ${customTests.length} custom = ${allTests.length} total tests!`);
    setTimeout(() => {
      setCurrentStep(4);
    }, 1500);
  };

  const handleToggleTest = (index) => {
    if (selectedTests.includes(index)) {
      setSelectedTests(selectedTests.filter(i => i !== index));
    } else {
      setSelectedTests([...selectedTests, index]);
    }
  };

  const handleSelectAll = () => {
    const filtered = getFilteredTests();
    const allIndices = filtered.map(t => t.originalIndex);
    setSelectedTests([...new Set([...selectedTests, ...allIndices])]);
  };

  const handleDeselectAll = () => {
    const filtered = getFilteredTests();
    const filteredIndices = filtered.map(t => t.originalIndex);
    setSelectedTests(selectedTests.filter(i => !filteredIndices.includes(i)));
  };

  const getFilteredTests = () => {
    return generatedTests
      .map((test, idx) => ({ ...test, originalIndex: idx }))
      .filter(test => {
        if (previewFilter === 'all') return true;
        return test.category === previewFilter;
      });
  };

  const getCategoryStats = () => {
    const knownCategories = ['happy_path', 'edge_case', 'negative_test', 'security_test', 'fuzz_test', 'other'];
    const stats = {
      all: generatedTests.length,
      happy_path: 0,
      edge_case: 0,
      negative_test: 0,
      security_test: 0,
      fuzz_test: 0,
      other: 0
    };

    generatedTests.forEach(test => {
      const cat = test.category || 'other';
      if (knownCategories.includes(cat)) {
        stats[cat] = stats[cat] + 1;
      } else {
        stats.other = stats.other + 1;
      }
    });

    return stats;
  };

  const handleGenerateFromNL = async () => {
    if (!nlTestInput.trim()) {
      alert('Please describe your test in plain English');
      return;
    }

    setNlGenerating(true);
    try {
      const response = await apiFetch('/generate-test-from-nl', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },

        body: JSON.stringify({
          description: nlTestInput,
          base_url: apiUrl
        })
      });

      if (!response.ok) {
        throw new Error(`Failed to generate test: ${response.statusText}`);
      }

      const data = await response.json();

      // Auto-fill the form with AI-generated test
      setCustomTestForm({
        method: data.method || 'GET',
        endpoint: data.endpoint || '',
        description: data.description || nlTestInput,
        data: data.data ? JSON.stringify(data.data, null, 2) : '',
        params: data.params ? JSON.stringify(data.params, null, 2) : '',
        expected_status: data.expected_status || 200,
        category: 'custom'
      });

      setNlTestInput('');
      setStatusMessage('✅ Test generated! Review and click "Add Test" to save it.');
    } catch (error) {
      alert(`Error generating test: ${error.message}`);
    } finally {
      setNlGenerating(false);
    }
  };

  const handleAddCustomTest = () => {
    try {
      const newTest = {
        method: customTestForm.method,
        endpoint: customTestForm.endpoint,
        description: customTestForm.description || `Custom ${customTestForm.method} test`,
        data: customTestForm.data ? JSON.parse(customTestForm.data) : null,
        params: customTestForm.params ? JSON.parse(customTestForm.params) : null,
        expected_status: parseInt(customTestForm.expected_status),
        category: 'custom',
        validate_body: false
      };

      if (editingTest !== null) {
        const updatedTests = [...customTests];
        updatedTests[editingTest] = newTest;
        setCustomTests(updatedTests);
        setEditingTest(null);
      } else {
        setCustomTests([...customTests, newTest]);
      }

      setCustomTestForm({
        method: 'GET',
        endpoint: '',
        description: '',
        data: '',
        params: '',
        expected_status: 200,
        category: 'custom'
      });
      setShowCustomEditor(false);
    } catch (error) {
      alert(`Error adding test: ${error.message}`);
    }
  };

  const handleEditCustomTest = (index) => {
    const test = customTests[index];
    setCustomTestForm({
      method: test.method,
      endpoint: test.endpoint,
      description: test.description,
      data: test.data ? JSON.stringify(test.data, null, 2) : '',
      params: test.params ? JSON.stringify(test.params, null, 2) : '',
      expected_status: test.expected_status,
      category: 'custom'
    });
    setEditingTest(index);
    setShowCustomEditor(true);
  };

  const handleDeleteCustomTest = (index) => {
    if (window.confirm('Are you sure you want to delete this test?')) {
      const updatedTests = customTests.filter((_, i) => i !== index);
      setCustomTests(updatedTests);
    }
  };

  const handleRunTests = async () => {
    setLoading(true);
    setStatusMessage('Running tests...');

    try {
      const response = await apiFetch('/run-tests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          base_url: apiUrl,
          http_method: httpMethod,
          auth_config: authConfig,
          timeout: timeout,
          test_cases: testCases
        })
      });

      if (!response.ok) {
        throw new Error(`Server error: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();
      
      if (data.results) {
        setTestResults(data);
        setStatusMessage('✅ Tests completed!');
        // Save run to history (fire-and-forget)
        const passedCount = data.results.filter(r => r.status === 'PASS').length;
        // A fuzz-only run keeps its own label in history.
        const chosenTypes = Object.keys(testTypes).filter((key) => testTypes[key]);
        saveTestRun({
          module: chosenTypes.length === 1 && chosenTypes[0] === 'fuzz_tests' ? 'fuzz' : 'functional',
          apiUrl: apiUrl,
          totalTests: data.results.length,
          passed: passedCount,
          failed: data.results.length - passedCount,
          overallStatus: passedCount === data.results.length ? 'PASS' : 'FAIL'
        });
        setTimeout(() => {
          setCurrentStep(5);
        }, 1500);
      }
    } catch (error) {
      setStatusMessage(`❌ Error: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };
  // Save the current tests as a suite that the CI/CD module can trigger.
  const handleSaveSuite = async () => {
    const name = suiteName.trim();
    if (!name || !testCases.length) return;
    setSuiteStatus({ state: 'saving', message: '' });
    let sample = {};
    try {
      const parsed = JSON.parse(sampleData || '{}');
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) sample = parsed;
    } catch {
      /* sample data is optional context; an unparsable one is stored empty */
    }
    try {
      const response = await apiFetch('/test-suites/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          suite_name: name,
          description: `Saved from Functional testing (${testCases.length} tests)`,
          api_url: apiUrl,
          sample_data: sample,
          auth_config: authConfig,
          test_cases: testCases,
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error((data && typeof data.detail === 'string' && data.detail) || 'The suite could not be saved.');
      }
      setSuiteStatus({ state: 'saved', message: `Saved "${name}". It is now available under CI/CD Trigger.` });
      setSuiteName('');
    } catch (err) {
      setSuiteStatus({ state: 'error', message: err.message });
    }
  };

  const handleDownloadReport = async (format) => {
    try {
      const response = await apiFetch(`/download-report/${format}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },

        body: JSON.stringify({
          test_results: testResults,
          api_url: apiUrl,
          auth_enabled: authConfig.type !== 'none'
        })
      });

      if (!response.ok) {
        throw new Error(`Server error: ${response.status}`);
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `api_test_report.${format}`;
      a.click();
    } catch (error) {
      alert(`Error downloading report: ${error.message}`);
    }

  };

  return (
    <Page
      bare
      title="API Testing"
      actions={
        <>
        {/* Step stepper */}
        <div className="hidden md:flex flex-1 items-center justify-center gap-1">
          {steps.map((step, idx) => {
            const isActive   = currentStep === step.num;
            const isComplete = step.num < currentStep && step.num <= maxAllowedStep;
            const isLocked   = step.num > maxAllowedStep;
            return (
              <React.Fragment key={step.num}>
                <button
                  onClick={() => handleStepChange(step.num)}
                  disabled={isLocked}
                  title={step.desc}
                  className={`flex items-center gap-2 px-2 py-2 rounded-full text-[13px] font-medium transition-all ${
                    isLocked   ? 'text-fq-muted cursor-not-allowed' :
                    isActive   ? 'bg-fq-action text-fq-on-action shadow-md' :
                    isComplete ? 'text-fq-pass hover:bg-fq-pass-bg' :
                                 'text-fq-muted hover:text-fq-text hover:bg-fq-raised'
                  }`}
                >
                  <span className={`w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 ${
                    isLocked   ? 'bg-fq-raised text-fq-muted' :
                    isActive   ? 'bg-fq-selected text-fq-text' :
                    isComplete ? 'bg-fq-pass-bg text-fq-pass' :
                                 'bg-fq-raised text-fq-soft'
                  }`}>
                    {isComplete ? <Check size={12} /> : isLocked ? <Lock size={11} /> : <span className="text-xs font-semibold">{step.num}</span>}
                  </span>
                  <span className="hidden xl:inline whitespace-nowrap">{step.title}</span>
                </button>
                {idx < steps.length - 1 && (
                  <div className={`w-4 h-px flex-shrink-0 transition-all ${step.num < maxAllowedStep ? 'bg-fq-info-bg' : 'bg-fq-raised'}`} />
                )}
              </React.Fragment>
            );
          })}
        </div>
        </>
      }
      className="text-fq-text"
    >
      {/* ── Main Content ───────────────────────────────────────── */}
      <main className="max-w-full px-4 py-3 space-y-4">
          <AreaTabs tabs={TEST_AREA_TABS} />

          {/* Step 1: Configure API */}
          {currentStep === 1 && (
            <div className="space-y-3">
              <div>
                <h1 className="text-[13px] font-semibold text-fq-text">Configure Your API</h1>
                <p className="text-[13px] text-fq-muted">Enter your API endpoint details to get started</p>
              </div>

              <ApiProfileBar
                baseUrl={apiUrl}
                auth={authConfig}
                urlLabel="endpoint"
                onUse={({ baseUrl, auth }) => { if (baseUrl) setApiUrl(baseUrl); setAuthType('profile'); setAuthConfig(auth); }}
                onClear={() => { setAuthType('none'); setAuthConfig({ type: 'none' }); }}
              />

              <div className="bg-fq-raised border border-fq-line rounded-md p-4 space-y-4">
                {/* Method + URL */}
                <div>
                  <label className="block text-[13px] font-semibold text-fq-muted uppercase tracking-wide mb-2">API Endpoint</label>
                  <div className="flex gap-2 mb-3 flex-wrap">
                    {['GET','POST','PUT','PATCH','DELETE','OPTIONS'].map(m => {
                      const colors = {
                        GET:     'bg-fq-pass-bg  border-fq-pass  text-fq-text',
                        POST:    'bg-fq-info-bg   border-fq-focus   text-fq-text',
                        PUT:     'bg-fq-warn-bg border-fq-warn text-fq-text',
                        PATCH:   'bg-fq-warn-bg border-fq-warn text-fq-text',
                        DELETE:  'bg-fq-fail-bg    border-fq-fail-line    text-fq-text',
                        OPTIONS: 'bg-fq-info-bg border-fq-focus text-fq-text',
                      };
                      const inactive = 'bg-fq-raised border-fq-line-strong text-fq-muted hover:bg-fq-raised hover:text-fq-text';
                      return (
                        <button
                          key={m}
                          onClick={() => setHttpMethod(m)}
                          className={`px-4 py-1.5 rounded text-[13px] font-semibold border transition-all ${httpMethod === m ? colors[m] : inactive}`}
                        >
                          {m}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`flex-shrink-0 px-2.5 py-1.5 rounded text-xs font-semibold border ${
                      {GET:'bg-fq-pass-bg border-fq-pass',POST:'bg-fq-info-bg border-fq-focus',PUT:'bg-fq-warn-bg border-fq-warn',PATCH:'bg-fq-warn-bg border-fq-warn',DELETE:'bg-fq-fail-bg border-fq-fail-line',OPTIONS:'bg-fq-info-bg border-fq-focus'}[httpMethod]
                    } text-fq-text`}>
                      {httpMethod}
                    </span>
                    <input
                      type="text"
                      value={apiUrl}
                      onChange={(e) => setApiUrl(e.target.value)}
                      className="flex-1 px-3 py-2.5 bg-fq-panel border border-fq-line text-fq-text placeholder:text-fq-disabled rounded focus:outline-none focus:border-fq-focus transition-colors text-[13px]"
                      placeholder="https://api.example.com/v1/resources"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  {/* Sample Data — wider column */}
                  <div className="lg:col-span-2 flex flex-col">
                    <label className="block text-[13px] font-semibold text-fq-muted uppercase tracking-wide mb-1.5">Sample Request Body (JSON)</label>
                    <textarea
                      value={sampleData}
                      onChange={(e) => setSampleData(e.target.value)}
                      className="w-full px-3 py-2.5 bg-fq-panel border border-fq-line text-fq-text placeholder:text-fq-disabled rounded focus:outline-none focus:border-fq-focus transition-colors font-mono text-[13px] resize-none"
                      rows={6}
                    />
                    <div className="flex justify-end mt-3">
                      <button
                        onClick={() => apiUrl && handleStepChange(2)}
                        disabled={!apiUrl}
                        className="px-4 py-3 bg-fq-app text-fq-text rounded text-[13px] font-semibold hover:shadow-lg hover: transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        Next: Authentication →
                      </button>
                    </div>
                  </div>
                  {/* Config */}
                  <div className="space-y-3">
                    <div>
                      <label className="block text-[13px] font-semibold text-fq-muted uppercase tracking-wide mb-1.5">
                        Request Timeout — <span className="text-fq-shield font-semibold">{timeout}s</span>
                      </label>
                      <input
                        type="range" min="5" max="60" step="5"
                        value={timeout}
                        onChange={(e) => setRequestTimeout(Number(e.target.value))}
                        className="w-full accent-[var(--fq-action)]"
                      />
                      <div className="flex justify-between text-xs text-fq-muted mt-1"><span>5s</span><span>60s</span></div>
                    </div>
                    <div className="bg-fq-info-bg border border-fq-focus rounded p-3 space-y-1.5">
                      <p className="text-xs font-semibold text-fq-link uppercase tracking-wide">Quick Tips</p>
                      <p className="text-[13px] text-fq-muted">Enter your API's base URL with HTTP method</p>
                      <p className="text-[13px] text-fq-muted">Provide sample JSON to guide test generation</p>
                      <p className="text-[13px] text-fq-muted">Increase timeout for slow external APIs</p>
                    </div>
                    <div className="bg-fq-panel border border-fq-line rounded p-3 space-y-2">
                      <p className="text-xs font-semibold text-fq-muted uppercase tracking-wide">Current Config</p>
                      <div className="flex items-center justify-between text-[13px]">
                        <span className="text-fq-muted">Method</span>
                        <span className={`font-semibold px-2 py-0.5 rounded text-xs ${
                          {GET:'bg-fq-pass-bg text-fq-pass',POST:'bg-fq-info-bg text-fq-link',PUT:'bg-fq-warn-bg text-fq-warn',PATCH:'bg-fq-warn-bg text-fq-warn',DELETE:'bg-fq-fail-bg text-fq-fail',OPTIONS:'bg-fq-info-bg text-fq-shield'}[httpMethod]
                        }`}>{httpMethod}</span>
                      </div>
                      <div className="flex items-center justify-between text-[13px]">
                        <span className="text-fq-muted">Timeout</span>
                        <span className="text-fq-shield font-semibold">{timeout}s</span>
                      </div>
                      <div className="text-[13px] text-fq-muted truncate" title={apiUrl}>
                        {apiUrl ? <span className="text-fq-soft">{apiUrl.replace(/^https?:\/\//, '').substring(0, 28)}{apiUrl.length > 35 ? '…' : ''}</span> : <span className="italic">no URL yet</span>}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

            </div>
          )}

          {/* Step 2: Authentication */}
          {currentStep === 2 && (
            <div className="space-y-3">
              <div>
                <h1 className="text-[13px] font-semibold text-fq-text">Authentication Setup</h1>
                <p className="text-[13px] text-fq-muted">Configure authentication if your API requires it</p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {/* Left: auth config — takes 2 cols */}
                <div className="lg:col-span-2 bg-fq-raised border border-fq-line rounded-md p-4 flex flex-col gap-5">
                  <div>
                    <label className="block text-[13px] font-semibold text-fq-muted uppercase tracking-wide mb-2">Authentication Type</label>
                    <select
                      value={authType}
                      onChange={(e) => { setAuthType(e.target.value); setAuthConfig({ type: e.target.value }); }}
                      className="w-full px-4 py-4 bg-fq-panel border border-fq-line text-fq-text rounded focus:outline-none focus:border-fq-focus transition-colors text-[13px]"
                    >
                      <option value="none"    className="bg-fq-raised">No Authentication</option>
                      <option value="bearer"  className="bg-fq-raised">Bearer Token (JWT)</option>
                      <option value="api_key" className="bg-fq-raised">API Key</option>
                      <option value="basic"   className="bg-fq-raised">Basic Auth</option>
                      {authType === 'profile' && (
                        <option value="profile" className="bg-fq-raised">Saved API — {authConfig.profile_name}</option>
                      )}
                    </select>
                  </div>

                  {authType === 'profile' && (
                    <div className="flex-1 bg-fq-panel border border-fq-pass rounded p-4 flex flex-col justify-center gap-2">
                      <p className="text-[13px] text-fq-soft font-medium">Using the saved API “{authConfig.profile_name}”</p>
                      <p className="text-[13px] text-fq-muted">
                        Its credentials are encrypted on the server and added to each request there. They are not kept
                        in this browser. Pick another type above to enter credentials manually instead.
                      </p>
                    </div>
                  )}

                  {authType === 'none' && (
                    <div className="flex-1 bg-fq-panel border border-fq-line rounded p-4 flex flex-col justify-center gap-4">
                      <p className="text-[13px] text-fq-soft font-medium">No credentials required</p>
                      <p className="text-[13px] text-fq-muted">Tests will run without any authentication headers. This works for public APIs and open endpoints that don't require a token or key.</p>
                      <div className="grid grid-cols-3 gap-3 mt-2">
                        <div className="bg-fq-raised rounded p-3 text-center">
                          <div className="text-xs font-semibold text-fq-muted uppercase tracking-wide mb-1">Status</div>
                          <div className="text-[13px] font-semibold text-fq-pass">Ready</div>
                        </div>
                        <div className="bg-fq-raised rounded p-3 text-center">
                          <div className="text-xs font-semibold text-fq-muted uppercase tracking-wide mb-1">Headers</div>
                          <div className="text-[13px] font-semibold text-fq-soft">None added</div>
                        </div>
                        <div className="bg-fq-raised rounded p-3 text-center">
                          <div className="text-xs font-semibold text-fq-muted uppercase tracking-wide mb-1">Timeout</div>
                          <div className="text-[13px] font-semibold text-fq-shield">{timeout}s</div>
                        </div>
                      </div>
                    </div>
                  )}

                  {authType === 'bearer' && (
                    <div className="flex-1 bg-fq-panel border border-fq-line rounded p-4 flex flex-col gap-4">
                      <div>
                        <label className="block text-[13px] font-semibold text-fq-muted uppercase tracking-wide mb-2">Bearer Token</label>
                        <input
                          type="password"
                          onChange={(e) => setAuthConfig({ type: 'bearer', token: e.target.value })}
                          className="w-full px-4 py-4 bg-fq-panel border border-fq-line text-fq-text placeholder:text-fq-disabled rounded focus:outline-none transition-colors text-[13px]"
                          placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                        />
                        <p className="text-[13px] text-fq-muted mt-2">Sent as <code className="text-fq-muted">Authorization: Bearer &lt;token&gt;</code></p>
                      </div>
                    </div>
                  )}

                  {authType === 'api_key' && (
                    <div className="flex-1 bg-fq-panel border border-fq-line rounded p-4 flex flex-col gap-4">
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-[13px] font-semibold text-fq-muted uppercase tracking-wide mb-2">Header Name</label>
                          <input
                            type="text"
                            defaultValue="X-API-Key"
                            onChange={(e) => setAuthConfig(prev => ({ ...prev, key_name: e.target.value }))}
                            className="w-full px-4 py-4 bg-fq-panel border border-fq-line text-fq-text placeholder:text-fq-disabled rounded focus:outline-none text-[13px]"
                          />
                        </div>
                        <div>
                          <label className="block text-[13px] font-semibold text-fq-muted uppercase tracking-wide mb-2">API Key Value</label>
                          <input
                            type="password"
                            onChange={(e) => setAuthConfig(prev => ({ ...prev, api_key: e.target.value }))}
                            className="w-full px-4 py-4 bg-fq-panel border border-fq-line text-fq-text placeholder:text-fq-disabled rounded focus:outline-none text-[13px]"
                            placeholder="your-api-key"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {authType === 'basic' && (
                    <div className="flex-1 bg-fq-panel border border-fq-line rounded p-4 flex flex-col gap-4">
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-[13px] font-semibold text-fq-muted uppercase tracking-wide mb-2">Username</label>
                          <input
                            type="text"
                            onChange={(e) => setAuthConfig(prev => ({ ...prev, username: e.target.value }))}
                            className="w-full px-4 py-4 bg-fq-panel border border-fq-line text-fq-text placeholder:text-fq-disabled rounded focus:outline-none text-[13px]"
                            placeholder="username"
                          />
                        </div>
                        <div>
                          <label className="block text-[13px] font-semibold text-fq-muted uppercase tracking-wide mb-2">Password</label>
                          <input
                            type="password"
                            onChange={(e) => setAuthConfig(prev => ({ ...prev, password: e.target.value }))}
                            className="w-full px-4 py-4 bg-fq-panel border border-fq-line text-fq-text placeholder:text-fq-disabled rounded focus:outline-none text-[13px]"
                            placeholder="••••••••"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Right: info panel */}
                <div className="flex flex-col gap-4">
                  <div className="bg-fq-raised border border-fq-line rounded-md p-4 space-y-4">
                    <p className="text-[13px] font-semibold text-fq-muted uppercase tracking-wide">API Summary</p>
                    <div className="space-y-3 text-[13px]">
                      <div className="flex justify-between items-center">
                        <span className="text-fq-muted">Endpoint</span>
                        <span className="text-fq-soft truncate ml-2 max-w-[140px]" title={apiUrl}>{apiUrl.replace(/^https?:\/\//, '').substring(0, 22)}{apiUrl.length > 28 ? '…' : ''}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-fq-muted">Method</span>
                        <span className={`font-semibold px-2 py-0.5 rounded text-xs ${
                          {GET:'bg-fq-pass-bg text-fq-pass',POST:'bg-fq-info-bg text-fq-link',PUT:'bg-fq-warn-bg text-fq-warn',PATCH:'bg-fq-warn-bg text-fq-warn',DELETE:'bg-fq-fail-bg text-fq-fail',OPTIONS:'bg-fq-info-bg text-fq-shield'}[httpMethod]
                        }`}>{httpMethod}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-fq-muted">Timeout</span>
                        <span className="text-fq-shield font-semibold">{timeout}s</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-fq-muted">Auth</span>
                        <span className={`font-semibold ${authType === 'none' ? 'text-fq-muted' : 'text-fq-pass'}`}>
                          {authType === 'none' ? 'None' : authType === 'profile' ? 'Saved API' : authType === 'bearer' ? 'Bearer JWT' : authType === 'api_key' ? 'API Key' : 'Basic'}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="bg-fq-info-bg border border-fq-focus rounded-md p-4 space-y-3">
                    <p className="text-[13px] font-semibold text-fq-link uppercase tracking-wide">Auth Guide</p>
                    <p className="text-[13px] text-fq-muted"><span className="text-fq-soft font-medium">Bearer</span> — JWTs, OAuth tokens</p>
                    <p className="text-[13px] text-fq-muted"><span className="text-fq-soft font-medium">API Key</span> — custom header (e.g. X-API-Key)</p>
                    <p className="text-[13px] text-fq-muted"><span className="text-fq-soft font-medium">Basic</span> — username + password</p>
                    <p className="text-[13px] text-fq-muted"><span className="text-fq-soft font-medium">None</span> — public APIs</p>
                  </div>
                </div>
              </div>

              <div className="flex justify-between">
                <button
                  onClick={() => handleStepChange(1)}
                  className="px-4 py-3 bg-fq-raised hover:bg-fq-raised text-fq-soft border border-fq-line rounded text-[13px] font-semibold transition-all"
                >
                  ← Back
                </button>
                <button
                  onClick={() => handleStepChange(3)}
                  className="px-4 py-3 bg-fq-app text-fq-text rounded text-[13px] font-semibold hover:shadow-lg hover: transition-all"
                >
                  Next: Generate Tests →
                </button>
              </div>
            </div>
          )}

          {/* Step 3: Generate Tests with Custom Editor */}
          {currentStep === 3 && (
            <div className="space-y-3">
              <div>
                <h1 className="text-[13px] font-semibold text-fq-text">Build Your Test Suite</h1>
                <p className="text-[13px] text-fq-muted">Three ways to add tests — combine any of them:</p>
                <div className="flex flex-wrap gap-2 mt-3">
                  <span className="px-2.5 py-1 rounded bg-fq-pass-bg border border-fq-pass text-[13px] text-fq-pass">✍️ Manual — add custom tests below</span>
                  <span className="px-2.5 py-1 rounded bg-fq-info-bg border border-fq-focus text-[13px] text-fq-shield">🤖 AI — generate from your endpoint</span>
                  <span className="px-2.5 py-1 rounded bg-fq-pass-bg border border-fq-pass text-[13px] text-fq-pass">📚 Library — built-in, no API cost</span>
                </div>
              </div>

              {/* Built-in library — one-click bundles (no API cost) */}
              <div className="bg-fq-pass-bg border border-fq-pass rounded-md p-4">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h3 className="text-[13px] font-semibold text-fq-pass">📚 Built-in Test Library</h3>
                    <p className="text-[13px] text-fq-muted mt-0.5">Hundreds of ready-made functional + OWASP security tests. Runs offline, costs nothing.</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: 'essentials', label: 'Essentials', desc: 'CRUD + validation + methods' },
                    { id: 'security', label: 'Security (OWASP)', desc: 'SQLi, XSS, injection, auth' },
                    { id: 'full_owasp', label: 'Full Security+', desc: 'security + content types' },
                    { id: 'everything', label: 'Everything', desc: 'all packs (100+)' },
                  ].map(b => (
                    <button key={b.id} onClick={() => handleLoadLibrary(b.id)} disabled={loading}
                      className="px-3 py-2 bg-fq-pass-bg hover:bg-fq-pass-bg border border-fq-pass text-fq-pass rounded text-[13px] font-semibold disabled:opacity-40 transition-colors text-left">
                      <div>{b.label}</div>
                      <div className="text-[10px] text-fq-pass font-normal">{b.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {/* Test config — 2 cols */}
                <div className="lg:col-span-2 bg-fq-raised border border-fq-line rounded-md p-4 space-y-4">
                  <div>
                    <label className="block text-[13px] font-semibold text-fq-muted uppercase tracking-wide mb-1.5">
                      AI Test Count — <span className="text-fq-shield font-semibold">{numTests}</span>
                    </label>
                    <input
                      type="range" min="10" max="100" step="10"
                      value={numTests}
                      onChange={(e) => handleConfigChange('numTests', Number(e.target.value))}
                      className="w-full accent-[var(--fq-action)]"
                    />
                    <div className="flex justify-between text-xs text-fq-muted mt-1"><span>10</span><span>100</span></div>
                  </div>
                  <div>
                    <label className="block text-[13px] font-semibold text-fq-muted uppercase tracking-wide mb-3">Test Categories</label>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { key: 'happy_path',     label: 'Happy Path Tests',  color: 'text-fq-pass' },
                        { key: 'edge_cases',     label: 'Edge Cases',        color: 'text-fq-warn' },
                        { key: 'negative_tests', label: 'Negative Tests',    color: 'text-fq-fail' },
                        { key: 'security_tests', label: 'Security Tests',    color: 'text-fq-shield' },
                        { key: 'fuzz_tests',     label: 'Fuzz Tests (malformed input)', color: 'text-fq-warn' },
                      ].map(({ key, label, color }) => (
                        <label key={key} className={`flex items-center gap-2.5 px-3 py-2.5 rounded border cursor-pointer transition-all ${testTypes[key] ? 'bg-fq-panel border-fq-line-strong' : 'bg-fq-panel border-fq-line opacity-60'}`}>
                          <input
                            type="checkbox"
                            checked={testTypes[key]}
                            onChange={(e) => handleConfigChange('testTypes', { ...testTypes, [key]: e.target.checked })}
                            className="w-4 h-4 accent-[var(--fq-action)] rounded flex-shrink-0"
                          />
                          <span className={`text-[13px] font-medium ${testTypes[key] ? color : 'text-fq-muted'}`}>{label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Summary panel — 1 col */}
                <div className="bg-fq-raised border border-fq-line rounded-md p-4 flex flex-col justify-between">
                  <div className="flex items-center justify-center flex-1 py-4">
                    <div className="text-center">
                      <div className="text-6xl font-semibold bg-fq-app text-fq-text">
                        {numTests + customTests.length}
                      </div>
                      <div className="text-[13px] text-fq-muted mt-2">Total Tests</div>
                      <div className="flex gap-5 justify-center mt-4 text-[13px]">
                        <div className="text-center">
                          <div className="text-[13px] font-semibold text-fq-shield">{numTests}</div>
                          <div className="text-fq-muted">AI</div>
                        </div>
                        <div className="w-px bg-fq-selected" />
                        <div className="text-center">
                          <div className="text-[13px] font-semibold text-fq-pass">{customTests.length}</div>
                          <div className="text-fq-muted">Custom</div>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="border-t border-fq-line pt-4 space-y-2 text-[13px]">
                    <div className="flex justify-between"><span className="text-fq-muted">API</span><span className="text-fq-soft truncate ml-2 max-w-[130px]">{apiUrl.replace(/^https?:\/\//, '').substring(0, 22)}{apiUrl.length > 28 ? '…' : ''}</span></div>
                    <div className="flex justify-between"><span className="text-fq-muted">Auth</span><span className="text-fq-soft">{authConfig.type}</span></div>
                    <div className="flex justify-between"><span className="text-fq-muted">Timeout</span><span className="text-fq-soft">{timeout}s</span></div>
                  </div>
                </div>
              </div>

              {/* Custom Test Editor Section */}
              <div className="bg-fq-raised border border-fq-line rounded-md p-4">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-[13px] font-semibold text-fq-soft">Custom Test Cases <span className="text-fq-muted ml-1">({customTests.length})</span></h3>
                  <button
                    onClick={() => {
                      setShowCustomEditor(!showCustomEditor);
                      if (showCustomEditor) {
                        setEditingTest(null);
                        setCustomTestForm({ method: 'GET', endpoint: '', description: '', data: '', params: '', expected_status: 200, category: 'custom' });
                      }
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-fq-pass-bg hover:bg-fq-pass text-fq-app rounded text-[13px] font-semibold transition-colors"
                  >
                    {showCustomEditor ? <><X size={13}/> Cancel</> : <><Plus size={13}/> Add Custom Test</>}
                  </button>
                </div>

                {/* Custom Test Form */}
                {showCustomEditor && (
                  <div className="bg-fq-panel border border-fq-line rounded p-4 mb-4 space-y-4">
                    <h4 className="text-[13px] font-semibold text-fq-text">{editingTest !== null ? 'Edit Test' : 'New Custom Test'}</h4>

                    {editingTest === null && (
                      <div className="bg-fq-info-bg border border-fq-focus rounded p-4">
                        <p className="text-xs font-semibold text-fq-shield mb-2">Describe in plain English — AI will fill the form</p>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={nlTestInput}
                            onChange={(e) => setNlTestInput(e.target.value)}
                            onKeyPress={(e) => e.key === 'Enter' && handleGenerateFromNL()}
                            className="flex-1 px-3 py-2 bg-fq-panel border border-fq-line text-fq-text placeholder:text-fq-disabled rounded text-xs focus:outline-none"
                            placeholder='e.g. "Test login with invalid password returns 401"'
                            disabled={nlGenerating}
                          />
                          <button
                            onClick={handleGenerateFromNL}
                            disabled={nlGenerating || !nlTestInput.trim()}
                            className="px-4 py-2 bg-fq-action hover:bg-fq-action-hover text-fq-on-action rounded text-xs font-semibold disabled:opacity-50 flex items-center gap-1.5 transition-colors"
                          >
                            {nlGenerating ? <><Loader className="animate-spin" size={12}/> Generating...</> : 'Generate'}
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-fq-muted uppercase tracking-wide mb-1">Method</label>
                        <select
                          value={customTestForm.method}
                          onChange={(e) => setCustomTestForm(prev => ({ ...prev, method: e.target.value }))}
                          className="w-full px-3 py-2 bg-fq-panel border border-fq-line text-fq-text rounded text-[13px] focus:outline-none"
                        >
                          {['GET','POST','PUT','PATCH','DELETE'].map(m => <option key={m} value={m} className="bg-fq-raised">{m}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-fq-muted uppercase tracking-wide mb-1">Expected Status</label>
                        <input
                          type="number"
                          value={customTestForm.expected_status}
                          onChange={(e) => setCustomTestForm(prev => ({ ...prev, expected_status: e.target.value }))}
                          className="w-full px-3 py-2 bg-fq-panel border border-fq-line text-fq-text rounded text-[13px] focus:outline-none"
                          placeholder="200"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-fq-muted uppercase tracking-wide mb-1">Endpoint (relative)</label>
                      <input
                        type="text"
                        value={customTestForm.endpoint}
                        onChange={(e) => setCustomTestForm(prev => ({ ...prev, endpoint: e.target.value }))}
                        className="w-full px-3 py-2 bg-fq-panel border border-fq-line text-fq-text placeholder:text-fq-disabled rounded text-[13px] focus:outline-none"
                        placeholder="/users/123 or leave empty for base URL"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-fq-muted uppercase tracking-wide mb-1">Description</label>
                      <input
                        type="text"
                        value={customTestForm.description}
                        onChange={(e) => setCustomTestForm(prev => ({ ...prev, description: e.target.value }))}
                        className="w-full px-3 py-2 bg-fq-panel border border-fq-line text-fq-text placeholder:text-fq-disabled rounded text-[13px] focus:outline-none"
                        placeholder="Describe what this test does"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-fq-muted uppercase tracking-wide mb-1">Request Body (JSON)</label>
                        <textarea
                          value={customTestForm.data}
                          onChange={(e) => setCustomTestForm(prev => ({ ...prev, data: e.target.value }))}
                          className="w-full px-3 py-2 bg-fq-panel border border-fq-line text-fq-text placeholder:text-fq-disabled rounded font-mono text-xs focus:outline-none resize-none"
                          rows={3}
                          placeholder='{"key": "value"}'
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-fq-muted uppercase tracking-wide mb-1">Query Params (JSON)</label>
                        <textarea
                          value={customTestForm.params}
                          onChange={(e) => setCustomTestForm(prev => ({ ...prev, params: e.target.value }))}
                          className="w-full px-3 py-2 bg-fq-panel border border-fq-line text-fq-text placeholder:text-fq-disabled rounded font-mono text-xs focus:outline-none resize-none"
                          rows={3}
                          placeholder='{"page": 1}'
                        />
                      </div>
                    </div>

                    <div className="flex gap-2">
                      <button
                        onClick={handleAddCustomTest}
                        className="px-4 py-2 bg-fq-action hover:bg-fq-action-hover text-fq-on-action rounded text-xs font-semibold transition-colors"
                      >
                        {editingTest !== null ? 'Update Test' : 'Add Test'}
                      </button>
                      <button
                        onClick={() => { setShowCustomEditor(false); setEditingTest(null); setCustomTestForm({ method: 'GET', endpoint: '', description: '', data: '', params: '', expected_status: 200, category: 'custom' }); }}
                        className="px-4 py-2 bg-fq-raised hover:bg-fq-raised text-fq-muted rounded text-xs font-semibold transition-colors"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {/* List of Custom Tests */}
                {customTests.length > 0 ? (
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {customTests.map((test, index) => (
                      <div key={index} className="bg-fq-panel border border-fq-line rounded p-3.5 flex items-start gap-3 hover:border-fq-line-strong transition-colors">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="bg-fq-pass-bg text-fq-text px-2 py-0.5 rounded text-[10px] font-semibold flex-shrink-0">{test.method}</span>
                            <span className="text-[13px] text-fq-soft font-medium truncate">{test.description}</span>
                          </div>
                          <div className="text-xs text-fq-muted">{test.endpoint || '/'} · status {test.expected_status}</div>
                        </div>
                        <div className="flex gap-1.5 flex-shrink-0">
                          <button onClick={() => handleEditCustomTest(index)} className="p-1.5 bg-fq-info-bg hover:bg-fq-info-bg text-fq-link rounded transition-colors"><Edit size={13}/></button>
                          <button onClick={() => handleDeleteCustomTest(index)} className="p-1.5 bg-fq-fail-bg hover:bg-fq-fail-bg text-fq-fail rounded transition-colors"><Trash2 size={13}/></button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-4 text-fq-muted text-[13px]">
                    No custom tests yet. Click "Add Custom Test" to create one.
                  </div>
                )}
              </div>

              {statusMessage && (
                <div className="bg-fq-raised border border-fq-line rounded p-3 text-center">
                  {loading ? (
                    <div className="flex items-center justify-center gap-2 text-fq-soft text-[13px]">
                      <Loader className="animate-spin" size={16}/> {statusMessage}
                    </div>
                  ) : (
                    <span className="text-fq-soft text-[13px]">{statusMessage}</span>
                  )}
                </div>
              )}

              {/* Test Preview Section */}
              {showTestPreview && generatedTests.length > 0 && (
                <div className="bg-fq-raised border border-fq-line rounded-md p-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-[13px] font-semibold text-fq-text">Preview Generated Tests</h3>
                      <p className="text-xs text-fq-muted mt-0.5">Select tests to include — uncheck any you want to skip.</p>
                    </div>
                    <div className="text-right">
                      <div className="text-[15px] font-semibold text-fq-shield">{selectedTests.length}</div>
                      <div className="text-xs text-fq-muted">selected</div>
                    </div>
                  </div>

                  {/* Category Filter Tabs */}
                  <div className="flex gap-1.5 flex-wrap">
                    {(() => {
                      const stats = getCategoryStats();
                      const cats = ['all','happy_path','edge_case','negative_test','security_test','fuzz_test','other'];
                      const labels = { all:'All', happy_path:'Happy Path', edge_case:'Edge Cases', negative_test:'Negative', security_test:'Security', fuzz_test:'Fuzz', other:'Other' };
                      return cats
                        .filter(c => c === 'all' || (stats[c] || 0) > 0)
                        .map(c => (
                          <button
                            key={c}
                            onClick={() => setPreviewFilter(c)}
                            className={`px-2.5 py-1 rounded text-xs font-semibold transition-all ${previewFilter === c ? 'bg-fq-action text-fq-on-action' : 'bg-fq-selected text-fq-muted hover:bg-fq-selected hover:text-fq-on-action'}`}
                          >
                            {labels[c]} ({stats[c] || 0})
                          </button>
                        ));
                    })()}
                  </div>

                  {/* Select/Deselect */}
                  <div className="flex gap-2">
                    <button onClick={handleSelectAll} className="px-3 py-1.5 bg-fq-pass-bg hover:bg-fq-pass-bg text-fq-pass border border-fq-pass rounded text-xs font-semibold transition-colors">
                      Select All ({getFilteredTests().length})
                    </button>
                    <button onClick={handleDeselectAll} className="px-3 py-1.5 bg-fq-fail-bg hover:bg-fq-fail-bg text-fq-fail border border-fq-fail-line rounded text-xs font-semibold transition-colors">
                      Deselect All
                    </button>
                  </div>

                  {/* Test list */}
                  <div className="max-h-80 overflow-y-auto space-y-1.5 pr-1">
                    {getFilteredTests().map((test) => {
                      const isSelected = selectedTests.includes(test.originalIndex);
                      return (
                        <div
                          key={test.originalIndex}
                          className={`p-3 rounded border transition-all ${isSelected ? 'bg-fq-panel border-fq-line-strong' : 'bg-fq-panel border-fq-line opacity-50'}`}
                        >
                          <div className="flex items-start gap-2.5">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => handleToggleTest(test.originalIndex)}
                              className="mt-0.5 w-4 h-4 cursor-pointer accent-[var(--fq-action)]"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 mb-1 flex-wrap">
                                <span className={`px-2 py-0.5 rounded text-[10px] font-semibold text-fq-text ${
                                  test.method === 'GET' ? 'bg-fq-pass-bg' : test.method === 'POST' ? 'bg-fq-info-bg' :
                                  test.method === 'PUT' ? 'bg-fq-warn-bg' : test.method === 'DELETE' ? 'bg-fq-fail-bg' : 'bg-fq-info-bg'
                                }`}>{test.method}</span>
                                <span className="text-xs text-fq-soft font-medium">{test.description}</span>
                                <span className={`ml-auto text-[10px] px-2 py-0.5 rounded font-semibold ${
                                  test.category === 'happy_path' ? 'bg-fq-pass-bg text-fq-pass' :
                                  test.category === 'edge_case' ? 'bg-fq-warn-bg text-fq-warn' :
                                  test.category === 'negative_test' ? 'bg-fq-fail-bg text-fq-fail' :
                                  test.category === 'security_test' ? 'bg-fq-info-bg text-fq-shield' :
                                  'bg-fq-selected text-fq-muted'
                                }`}>
                                  {test.category?.replace(/_/g, ' ') || 'other'}
                                </span>
                              </div>
                              <div className="text-xs text-fq-muted">{apiUrl}{test.endpoint || ''} · {test.expected_status}</div>
                              {test.data && (
                                <pre className="bg-fq-app text-fq-pass px-2.5 py-1.5 rounded mt-1.5 text-[10px] overflow-x-auto">
                                  {JSON.stringify(test.data, null, 2)}
                                </pre>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Summary + Proceed */}
                  <div className="bg-fq-panel border border-fq-line rounded p-4">
                    <div className="flex items-center gap-6 mb-3">
                      <div className="text-center">
                        <div className="text-[15px] font-semibold text-fq-shield">{selectedTests.length}</div>
                        <div className="text-xs text-fq-muted">AI Selected</div>
                      </div>
                      <div className="text-center">
                        <div className="text-[15px] font-semibold text-fq-pass">{customTests.length}</div>
                        <div className="text-xs text-fq-muted">Custom</div>
                      </div>
                      <div className="text-center">
                        <div className="text-[15px] font-semibold text-fq-link">{selectedTests.length + customTests.length}</div>
                        <div className="text-xs text-fq-muted">Total</div>
                      </div>
                    </div>
                    <button
                      onClick={handleProceedWithTests}
                      disabled={selectedTests.length === 0 && customTests.length === 0}
                      className="w-full py-2.5 bg-fq-app text-fq-text rounded text-[13px] font-semibold hover:shadow-lg hover: transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      Proceed with {selectedTests.length + customTests.length} Tests →
                    </button>
                  </div>
                </div>
              )}

              <div className="flex justify-between">
                <button
                  onClick={() => handleStepChange(2)}
                  disabled={loading}
                  className="px-4 py-3 bg-fq-raised hover:bg-fq-raised text-fq-soft border border-fq-line rounded text-[13px] font-semibold transition-all disabled:opacity-40"
                >
                  ← Back
                </button>
                {!showTestPreview && (
                  <button
                    onClick={handleGenerateTests}
                    disabled={loading}
                    className="px-4 py-3 bg-fq-app text-fq-text rounded text-[13px] font-semibold hover:shadow-lg hover: transition-all disabled:opacity-40"
                  >
                    {loading ? <span className="flex items-center gap-2"><Loader className="animate-spin" size={14}/> Generating...</span> : 'Generate Tests →'}
                  </button>
                )}
                {showTestPreview && (
                  <button
                    onClick={() => { setShowTestPreview(false); setGeneratedTests([]); setSelectedTests([]); setStatusMessage(''); }}
                    className="px-4 py-3 bg-fq-warn-bg hover:bg-fq-warn text-fq-app rounded text-[13px] font-semibold transition-all"
                  >
                    Regenerate
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Step 4: Run Tests */}
          {currentStep === 4 && (
            <div className="space-y-3">
              <div>
                <h1 className="text-[13px] font-semibold text-fq-text">Run Tests</h1>
                <p className="text-[13px] text-fq-muted">Execute your test suite against the API</p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {/* Left: stats + run button */}
                <div className="space-y-4">
                  <div className="bg-fq-raised border border-fq-line rounded-md p-4 space-y-4">
                    <p className="text-[13px] font-semibold text-fq-muted uppercase tracking-wide">Test Suite</p>
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-[13px] text-fq-muted">Total Tests</span>
                        <span className="text-[13px] font-semibold text-fq-text">{testCases.length}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[13px] text-fq-muted">AI Generated</span>
                        <span className="text-[15px] font-semibold text-fq-shield">{testCases.filter(tc => tc.category !== 'custom').length}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[13px] text-fq-muted">Custom</span>
                        <span className="text-[15px] font-semibold text-fq-pass">{testCases.filter(tc => tc.category === 'custom').length}</span>
                      </div>
                    </div>
                    <div className="w-full h-1.5 bg-fq-selected rounded-full overflow-hidden">
                      <div
                        className="h-full bg-fq-app rounded-full"
                        style={{ width: testCases.length > 0 ? `${(testCases.filter(tc => tc.category !== 'custom').length / testCases.length) * 100}%` : '0%' }}
                      />
                    </div>
                  </div>

                  <div className="bg-fq-raised border border-fq-line rounded-md p-4 space-y-2 text-xs text-fq-muted">
                    <p className="font-semibold text-fq-soft text-[13px] uppercase tracking-wide">Target</p>
                    <p className="text-[13px] text-fq-soft break-all">{apiUrl}</p>
                    <div className="flex gap-2 flex-wrap pt-1">
                      <span className={`px-2 py-0.5 rounded font-semibold text-[10px] ${
                        {GET:'bg-fq-pass-bg text-fq-pass',POST:'bg-fq-info-bg text-fq-link',PUT:'bg-fq-warn-bg text-fq-warn',PATCH:'bg-fq-warn-bg text-fq-warn',DELETE:'bg-fq-fail-bg text-fq-fail',OPTIONS:'bg-fq-info-bg text-fq-shield'}[httpMethod]
                      }`}>{httpMethod}</span>
                      <span className="px-2 py-0.5 bg-fq-selected rounded text-[10px] text-fq-muted">Auth: {authConfig.type}</span>
                      <span className="px-2 py-0.5 bg-fq-selected rounded text-[10px] text-fq-muted">{timeout}s timeout</span>
                    </div>
                  </div>

                  {statusMessage && (
                    <div className="bg-fq-raised border border-fq-line rounded p-3 text-center">
                      {loading ? (
                        <div className="flex items-center justify-center gap-2 text-fq-soft text-[13px]">
                          <Loader className="animate-spin" size={16}/> {statusMessage}
                        </div>
                      ) : (
                        <span className="text-fq-soft text-[13px]">{statusMessage}</span>
                      )}
                    </div>
                  )}

                  <div className="flex gap-3">
                    <button
                      onClick={() => handleStepChange(3)}
                      disabled={loading}
                      className="px-5 py-3 bg-fq-raised hover:bg-fq-raised text-fq-soft border border-fq-line rounded text-[13px] font-semibold transition-all disabled:opacity-40"
                    >
                      ← Back
                    </button>
                    <button
                      onClick={handleRunTests}
                      disabled={loading}
                      className="flex-1 py-3 bg-fq-app text-fq-text rounded text-[13px] font-semibold hover:shadow-lg hover: transition-all disabled:opacity-40 flex items-center justify-center gap-2"
                    >
                      {loading ? <><Loader className="animate-spin" size={14}/> Running...</> : 'Run All Tests →'}
                    </button>
                  </div>
                </div>

                {/* Right: test cases preview */}
                <div className="lg:col-span-2 bg-fq-raised border border-fq-line rounded-md p-4">
                  <p className="text-[13px] font-semibold text-fq-muted uppercase tracking-wide mb-3">Tests Queued ({testCases.length})</p>
                  <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-1">
                    {testCases.map((tc, i) => (
                      <div key={i} className="flex items-center gap-2.5 px-3 py-2 bg-fq-panel border border-fq-line rounded hover:border-fq-line-strong transition-colors">
                        <span className={`flex-shrink-0 px-2 py-0.5 rounded text-[10px] font-semibold text-fq-text ${
                          tc.method === 'GET' ? 'bg-fq-pass-bg' : tc.method === 'POST' ? 'bg-fq-info-bg' :
                          tc.method === 'PUT' ? 'bg-fq-warn-bg' : tc.method === 'DELETE' ? 'bg-fq-fail-bg' : 'bg-fq-info-bg'
                        }`}>{tc.method}</span>
                        <span className="text-[13px] text-fq-soft flex-1 truncate">{tc.description}</span>
                        <span className={`flex-shrink-0 text-[10px] px-1.5 py-0.5 rounded font-medium ${tc.category === 'custom' ? 'bg-fq-pass-bg text-fq-pass' : 'bg-fq-info-bg text-fq-shield'}`}>
                          {tc.category === 'custom' ? 'custom' : 'ai'}
                        </span>
                      </div>
                    ))}
                    {testCases.length === 0 && (
                      <div className="text-center py-12 text-fq-muted text-[13px]">No tests loaded</div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Step 5: Results */}
          {currentStep === 5 && testResults && (
            <div className="space-y-6">
              <div>
                <h1 className="text-[13px] font-semibold text-fq-text">Results & Reports</h1>
                <p className="text-[13px] text-fq-muted mt-1">View detailed results and download reports</p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Left: summary sidebar */}
                <div className="space-y-5">
                  {/* Stat chips */}
                  <div className="bg-fq-raised border border-fq-line rounded-md p-4 space-y-5">
                    <p className="text-[13px] font-semibold text-fq-muted uppercase tracking-wide">Summary</p>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="bg-fq-panel rounded p-4 text-center">
                        <div className="text-[13px] font-semibold text-fq-text">{testResults.summary.total}</div>
                        <div className="text-xs text-fq-muted mt-1">Total</div>
                      </div>
                      <div className="bg-fq-pass-bg border border-fq-pass rounded p-4 text-center">
                        <div className="text-[13px] font-semibold text-fq-pass">{testResults.summary.passed}</div>
                        <div className="text-xs text-fq-muted mt-1">Passed</div>
                      </div>
                      <div className="bg-fq-fail-bg border border-fq-fail-line rounded p-4 text-center">
                        <div className="text-[13px] font-semibold text-fq-fail">{testResults.summary.failed}</div>
                        <div className="text-xs text-fq-muted mt-1">Failed</div>
                      </div>
                      <div className={`rounded p-4 text-center border ${testResults.summary.pass_rate === 100 ? 'bg-fq-pass-bg border-fq-pass' : testResults.summary.pass_rate >= 50 ? 'bg-fq-warn-bg border-fq-warn' : 'bg-fq-fail-bg border-fq-fail-line'}`}>
                        <div className={`text-[13px] font-semibold ${testResults.summary.pass_rate === 100 ? 'text-fq-pass' : testResults.summary.pass_rate >= 50 ? 'text-fq-warn' : 'text-fq-fail'}`}>
                          {testResults.summary.pass_rate.toFixed(0)}%
                        </div>
                        <div className="text-xs text-fq-muted mt-1">Pass Rate</div>
                      </div>
                    </div>
                    {/* Pass rate bar */}
                    <div>
                      <div className="w-full h-2.5 bg-fq-selected rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-700 ${testResults.summary.pass_rate === 100 ? 'bg-fq-pass' : testResults.summary.pass_rate >= 50 ? 'bg-fq-warn' : 'bg-fq-fail'}`}
                          style={{ width: `${testResults.summary.pass_rate}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Downloads */}
                  <div className="bg-fq-raised border border-fq-line rounded-md p-4 space-y-3">
                    <p className="text-[13px] font-semibold text-fq-muted uppercase tracking-wide">Download Reports</p>
                    <button
                      onClick={() => handleDownloadReport('json')}
                      className="w-full flex items-center justify-center gap-2 py-3 bg-fq-info-bg hover:bg-fq-action-hover text-fq-text rounded text-[13px] font-semibold transition-colors"
                    >
                      <FileJson size={16}/> Download JSON
                    </button>
                    <button
                      onClick={() => handleDownloadReport('pdf')}
                      className="w-full flex items-center justify-center gap-2 py-3 bg-fq-fail-bg hover:bg-fq-fail text-fq-app rounded text-[13px] font-semibold transition-colors"
                    >
                      <FileText size={16}/> Download PDF
                    </button>
                    <button
                      onClick={() => setShowGitHub(true)}
                      className="w-full flex items-center justify-center gap-2 py-3 bg-fq-selected hover:bg-fq-selected text-fq-text border border-fq-line-strong rounded text-[13px] font-semibold transition-colors"
                    >
                      <Github size={16}/> Save to GitHub
                    </button>
                  </div>

                  {/* Save as a suite the CI/CD module can trigger */}
                  <div className="bg-fq-raised border border-fq-line rounded-md p-4 space-y-3">
                    <p className="text-[13px] font-semibold text-fq-muted uppercase tracking-wide">Run in CI/CD</p>
                    <p className="text-xs text-fq-muted leading-relaxed">
                      Save these {testCases.length} tests as a suite, then trigger it from your pipeline
                      under CI/CD Trigger.
                      {authConfig.type !== 'none' && ' The suite stores this auth configuration on the server so the pipeline can run it.'}
                    </p>
                    <input
                      type="text"
                      value={suiteName}
                      onChange={(e) => { setSuiteName(e.target.value); setSuiteStatus({ state: 'idle', message: '' }); }}
                      placeholder="Suite name, e.g. Orders API regression"
                      maxLength={80}
                      className="w-full px-3 py-2.5 bg-fq-panel border border-fq-line rounded text-[13px] text-fq-text placeholder:text-fq-disabled outline-none focus:border-fq-focus"
                    />
                    <button
                      onClick={handleSaveSuite}
                      disabled={!suiteName.trim() || !testCases.length || suiteStatus.state === 'saving'}
                      className="w-full flex items-center justify-center gap-2 py-3 bg-fq-selected hover:bg-fq-selected text-fq-text border border-fq-line-strong rounded text-[13px] font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {suiteStatus.state === 'saving' ? 'Saving…' : 'Save as CI suite'}
                    </button>
                    {suiteStatus.message && (
                      <p className={`text-xs ${suiteStatus.state === 'error' ? 'text-fq-fail' : 'text-fq-pass'}`}>
                        {suiteStatus.message}
                      </p>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex flex-col gap-3">
                    <button
                      onClick={() => handleStepChange(4)}
                      className="w-full py-3 bg-fq-warn-bg hover:bg-fq-warn text-fq-app rounded text-[13px] font-semibold transition-colors"
                    >
                      Run Again
                    </button>
                    <button
                      onClick={() => { handleStepChange(1); setTestCases([]); setTestResults(null); setGeneratedTests([]); setSelectedTests([]); setCustomTests([]); setShowTestPreview(false); }}
                      className="w-full py-3 bg-fq-app text-fq-text rounded text-[13px] font-semibold hover:shadow-lg hover: transition-all"
                    >
                      New Test Suite
                    </button>
                  </div>
                </div>

                {/* Right: tabbed panel — Test Results | History */}
                <div className="lg:col-span-2">
                  <div className="bg-fq-raised border border-fq-line rounded-md overflow-hidden">
                    {/* Tab bar */}
                    <div className="flex border-b border-fq-line">
                      <button
                        onClick={() => setResultsTab('results')}
                        className={`flex-1 py-4 text-[13px] font-semibold transition-colors ${
                          resultsTab === 'results'
                            ? 'text-fq-text border-b-2 border-fq-focus bg-fq-selected'
                            : 'text-fq-muted hover:text-fq-text hover:bg-fq-selected'
                        }`}
                      >
                        Test Results
                        <span className="ml-2 text-xs px-2 py-0.5 rounded-full bg-fq-selected text-fq-soft">
                          {testResults.results.length}
                        </span>
                      </button>
                      <button
                        onClick={() => setResultsTab('history')}
                        className={`flex-1 py-4 text-[13px] font-semibold transition-colors ${
                          resultsTab === 'history'
                            ? 'text-fq-text border-b-2 border-fq-focus bg-fq-selected'
                            : 'text-fq-muted hover:text-fq-text hover:bg-fq-selected'
                        }`}
                      >
                        History
                      </button>
                    </div>

                    {/* Tab content */}
                    <div className="p-4 max-h-[600px] overflow-y-auto">
                      {resultsTab === 'results' ? (
                        <div className="space-y-2">
                          {testResults.results.map((result, idx) => (
                            <TestResultItem key={idx} result={result} idx={idx} />
                          ))}
                        </div>
                      ) : (
                        <RecentRuns module="functional" />
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

      </main>

      {/* GitHub Integration Modal */}
      {showGitHub && (
        <GitHubIntegration
          user={user}
          testResults={testResults}
          apiUrl={apiUrl}
          onClose={() => setShowGitHub(false)}
        />
      )}
    </Page>
  );
}
export default App;