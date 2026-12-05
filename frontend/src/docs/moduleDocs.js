// Usage docs for every testing module: the words behind the hub's "Docs"
// buttons, rendered by ModuleDocsApp at /help/<module id>.
//
// Each entry describes the module's real screen: quoted text is the label the
// user sees on a field or button. When a module's UI changes, update its entry
// here so the steps keep matching.
//
// Keys are the module ids used by the hub (TestingTypesLanding).

export const MODULE_DOCS = {
  "fullsend": {
    "title": "FullSend URL Scan",
    "shortTitle": "FullSend",
    "route": "/fullsend",
    "guideHref": "/guides/full-send/",
    "summary": "FullSend scans a whole website or app from a single URL with no setup. It crawls the pages, runs smoke, functional, visual, security and performance checks, and produces an AI-written report you can share with a link.",
    "whenToUse": "Use it when you want a fast overall health check of a site and have no time to configure individual tests.",
    "before": [
      "The full URL of the site or app you want to scan, for example https://yourapp.com",
      "A site that can be reached without logging in, since the page has no fields for credentials or tokens"
    ],
    "steps": [
      {
        "title": "Enter the URL",
        "detail": "Type or paste the address into the large input box, which shows the placeholder \"https://yourapp.com\". This is the only field on the page, and the small x icon inside the box clears it."
      },
      {
        "title": "Start the scan",
        "detail": "Click \"FULL SEND IT\". The button stays disabled until the box contains a URL."
      },
      {
        "title": "Watch the progress",
        "detail": "A scan animation shows the current phase, a percentage complete and a progress bar. Below it, five chips labelled \"Smoke\", \"Functional\", \"Visual\", \"Security\" and \"Performance\" light up and tick off as each suite finishes."
      },
      {
        "title": "Read the on-page summary",
        "detail": "When the scan finishes you see \"Report is live!\" with a \"Health\" score ring, an \"AI Summary\" card, a \"Scan Results\" card and a \"Top Priority Actions\" list."
      },
      {
        "title": "Open the full report",
        "detail": "Click \"View Full Report\" to open the complete report in a new browser tab."
      },
      {
        "title": "Share the report",
        "detail": "Click \"Copy\" (or the share icon next to it) to copy the report link to your clipboard. The button changes to \"Copied!\" to confirm."
      },
      {
        "title": "Scan another site",
        "detail": "Click \"Scan another URL\" to clear the result and return to the empty input box."
      }
    ],
    "results": [
      "\"Health\" ring: an overall score out of 100. It is green at 90 and above, amber from 70 to 89, orange from 50 to 69 and red below 50.",
      "\"AI Summary\": a short plain-language overview of what the scan found.",
      "\"Pages crawled\": how many pages the scan discovered on your site.",
      "\"Smoke tests\": shown as passed out of total, for example 8/10.",
      "\"Security issues\": the combined count of critical, high and medium severity findings.",
      "\"Avg response\": the average response time in milliseconds.",
      "\"Top Priority Actions\": up to three numbered fixes to tackle first. The full list of findings is in the full report."
    ],
    "tips": [
      "Anyone with the report link can view the report without logging in, so only share it with people who should see the findings.",
      "If a scan cannot start or fails, a red error message appears under the URL box. Check the address and try again.",
      "The five suites run in parallel, so a scan usually finishes in about a minute.",
      "FullSend is marked as Beta on the page."
    ]
  },
  "functional": {
    "title": "Functional API Testing",
    "route": "/functional",
    "guideHref": "/guides/api-testing/",
    "summary": "Functional API Testing builds a test suite for one API endpoint and runs it for you. Tests can come from AI generation, a built-in library of ready-made tests, or tests you write yourself, and you get pass and fail results with downloadable reports.",
    "whenToUse": "Use it when you want to check that an API endpoint behaves correctly across normal, edge case, invalid and security-style requests.",
    "before": [
      "The API endpoint URL you want to test",
      "A sample request body in valid JSON, which guides the AI when it generates tests",
      "Credentials if the API needs them: a bearer token, an API key and its header name, or a username and password",
      "A GitHub account, only if you want to save results to a repository"
    ],
    "steps": [
      {
        "title": "Configure your API",
        "detail": "On \"Configure Your API\", pick a method button (GET, POST, PUT, PATCH, DELETE or OPTIONS) and enter the URL under \"API Endpoint\". Edit \"Sample Request Body (JSON)\" and, if needed, move the \"Request Timeout\" slider between 5s and 60s. Then click \"Next: Authentication\"."
      },
      {
        "title": "Set up authentication",
        "detail": "Under \"Authentication Type\" choose \"No Authentication\", \"Bearer Token (JWT)\", \"API Key\" or \"Basic Auth\". Fill in the fields that appear: \"Bearer Token\", or \"Header Name\" and \"API Key Value\", or \"Username\" and \"Password\". Then click \"Next: Generate Tests\"."
      },
      {
        "title": "Choose how to build the test suite",
        "detail": "On \"Build Your Test Suite\" you can combine three sources. For ready-made tests, click a bundle under \"Built-in Test Library\": \"Essentials\", \"Security (OWASP)\", \"Full Security+\" or \"Everything\". For AI tests, set the \"AI Test Count\" slider (10 to 100), tick the \"Test Categories\" you want (\"Happy Path Tests\", \"Edge Cases\", \"Negative Tests\", \"Security Tests\") and click \"Generate Tests\"."
      },
      {
        "title": "Add your own tests (optional)",
        "detail": "Click \"Add Custom Test\" and fill in \"Method\", \"Expected Status\", \"Endpoint (relative)\", \"Description\", \"Request Body (JSON)\" and \"Query Params (JSON)\", then click \"Add Test\". You can also describe the test in plain English in the box at the top of the form and click \"Generate\" to have AI fill the form for you."
      },
      {
        "title": "Review and select tests",
        "detail": "In \"Preview Generated Tests\", use the category tabs to filter, and tick or untick individual tests, or use \"Select All\" and \"Deselect All\". Click the \"Proceed\" button, which shows the total number of tests selected, or click \"Regenerate\" to discard the preview and start over."
      },
      {
        "title": "Run the tests",
        "detail": "On the \"Run Tests\" step, check the \"Test Suite\" counts, the \"Target\" and the \"Tests Queued\" list, then click \"Run All Tests\". The button shows \"Running...\" while the tests execute, and the page then moves to the results automatically."
      },
      {
        "title": "Review results and analyse failures",
        "detail": "On \"Results & Reports\", read the \"Summary\" panel and the \"Test Results\" list. On any failed test you can click \"Analyze with AI\" to get an \"AI Root Cause Analysis\"."
      },
      {
        "title": "Download, save or rerun",
        "detail": "Under \"Download Reports\" click \"Download JSON\", \"Download PDF\" or \"Save to GitHub\". Use \"Run Again\" to go back and rerun the same suite, or \"New Test Suite\" to start from scratch."
      }
    ],
    "results": [
      "\"Summary\": shows \"Total\", \"Passed\", \"Failed\" and \"Pass Rate\". The pass rate and its bar are green at 100%, yellow from 50% and red below 50%.",
      "\"Test Results\" tab: one row per test with a status badge, the test name, a details line and a timestamp.",
      "\"AI Root Cause Analysis\": appears on failed tests. Some failures are analysed automatically and carry an \"Auto-analyzed\" tag. The analysis covers root cause, severity, category, confidence, technical details, business impact, recommendations and next steps.",
      "\"History\" tab: your recent runs for this module, each with passed and failed counts, pass rate and how long ago it ran. Click \"Share\" on a run to copy a shareable link to it.",
      "\"Save to GitHub\": opens a window where you connect GitHub, then enter \"Test Suite Name\" and \"Repository Name\" (both required) and click \"Save to GitHub Repository\". The repository is created as private if it does not exist."
    ],
    "tips": [
      "Your work is not kept if you refresh or leave the page. The browser warns you first, so download your reports before you go.",
      "The sample request body must be valid JSON for AI generation to work. The built-in library still loads if it is not.",
      "The steps at the top of the page are locked until you complete the earlier ones. Authentication is optional, so a URL alone unlocks test generation.",
      "The \"Everything\" bundle in the built-in library loads more than 100 tests."
    ]
  },
  "smoke": {
    "title": "Smoke Testing",
    "route": "/smoke",
    "guideHref": "/guides/smoke-testing/",
    "summary": "Smoke Testing runs quick health checks against a list of your most important API endpoints. It gives a clear go or no-go verdict before a deploy, based on each endpoint's status code and response time.",
    "whenToUse": "Use it before or right after every deployment to confirm your critical endpoints are up and responding fast enough.",
    "before": [
      "The full URL of each endpoint you want to check",
      "The status code each endpoint should return (200 by default) and the slowest acceptable response time in milliseconds (2000 by default)",
      "Any headers the endpoints need, such as an authorization token, written as JSON",
      "Endpoints that accept requests coming from a web browser, since blocked requests show as \"Network error / CORS\""
    ],
    "steps": [
      {
        "title": "Start from a preset (optional)",
        "detail": "Under \"Quick Presets\" click \"REST API\" to load three working example endpoints, or \"Microservices\" to load five named services with empty URLs for you to fill in."
      },
      {
        "title": "Add an endpoint",
        "detail": "In \"Add Endpoint\", fill in \"Endpoint Name\" and \"URL\", which are both required. Choose a \"Method\" (GET, POST, PUT, DELETE or HEAD), then set \"Expected Status\" and \"Max Time (ms)\"."
      },
      {
        "title": "Add headers and mark critical endpoints",
        "detail": "If the endpoint needs a token, enter it in \"Custom Headers (JSON)\", for example {\"Authorization\": \"Bearer token\"}. Leave the \"Critical endpoint\" box ticked if a failure should block deployment, then click \"Save Endpoint\"."
      },
      {
        "title": "Or let AI draft an endpoint",
        "detail": "In \"AI Generate from Description\", type what you want to check in plain English and click \"Generate\". The form is filled in for you. Review it, correct the URL and click \"Save Endpoint\"."
      },
      {
        "title": "Select which endpoints to run",
        "detail": "In the \"Endpoints\" list, tick the checkbox beside each endpoint you want to include, or click \"Select all\". Use the pencil icon to edit an endpoint and the bin icon to remove it. Endpoints showing \"No URL set\" cannot be selected."
      },
      {
        "title": "Run the smoke tests",
        "detail": "Click the green run button, which reads like \"Run 3 of 3 Smoke Tests\" with your own selected and ready counts. While it runs the button shows \"Running Tests\" and a progress bar with a percentage appears."
      },
      {
        "title": "Read the verdict and logs",
        "detail": "The \"Results\" tab opens with the verdict, the numbers and a row per endpoint. Open the \"Logs\" tab for a timestamped line-by-line record of the run."
      },
      {
        "title": "Save or share the run",
        "detail": "Click \"GitHub\" at the top of the results panel to save the results to a GitHub repository. Open the \"History\" tab to see recent runs and click \"Share\" on one to copy a shareable link."
      }
    ],
    "results": [
      "Verdict banner: \"All Tests Passed\" (system is healthy, deploy ready), \"Some Tests Failed\" (non-critical failures, review before deploy) or \"Critical Failure\" (critical endpoints failed, block deploy), with the pass rate percentage on the right.",
      "Stat boxes: \"Passed\", \"Failed\", \"Total Time\" in seconds and \"Avg Response\" in milliseconds.",
      "Endpoint rows: each shows the name, response time, method and URL, plus a message such as OK with the time, the expected versus actual status code, a timeout, or \"Network error / CORS\".",
      "Row colours: green is a pass, amber is a failed non-critical endpoint and red is a failed critical endpoint, which also carries a \"CRIT\" tag.",
      "\"Logs\" tab: shows every endpoint as it was tested and a final line summarising the run.",
      "\"History\" tab: your recent smoke runs with passed and failed counts, pass rate and how long ago each ran."
    ],
    "tips": [
      "An endpoint passes only if it returns the expected status code and responds within its \"Max Time (ms)\". A slow but successful response counts as a failure.",
      "Only ticked endpoints with a URL are run. After loading a preset or filling in a URL on one of the default endpoints, tick it or click \"Select all\", otherwise the run button stays disabled.",
      "A critical endpoint failing gives \"Critical Failure\". Failures on non-critical endpoints alone give \"Some Tests Failed\".",
      "Your endpoint list and latest results are remembered in the same browser, so they are still there when you come back."
    ]
  },
  "performance": {
    "title": "Performance Testing",
    "route": "/performance",
    "guideHref": "/guides/api-load-testing/",
    "summary": "Performance Testing sends a large number of requests to one API endpoint and measures how fast and how reliably it responds. You choose from six ready-made test types covering response time, load, stress, spike and endurance.",
    "whenToUse": "Use it when you need to know how an endpoint holds up under heavy or sustained traffic before real users hit it.",
    "before": [
      "The full URL of the single endpoint you want to test",
      "A request body in JSON if you are testing a POST, PUT or PATCH request",
      "Any headers the endpoint needs, such as an authorization token, written as JSON",
      "Permission to send heavy traffic to that endpoint, and an endpoint that accepts requests coming from a web browser"
    ],
    "steps": [
      {
        "title": "Enter the endpoint",
        "detail": "In the \"Configuration\" panel, on the \"Basic\" tab, type the URL into \"API Endpoint\". This is the only required field."
      },
      {
        "title": "Choose the method",
        "detail": "Under \"HTTP Method\" pick GET, POST, PUT, PATCH or DELETE."
      },
      {
        "title": "Pick a test type",
        "detail": "Open the \"Test Type\" tab and click one of the six options: \"Response Time\", the 100 user load test, the 1,000 user load test, \"Stress Test\", \"Spike Test\" or \"Endurance Test\". The \"Basic\" tab then shows a card with the chosen test, its description and how many requests it sends."
      },
      {
        "title": "Add a body and headers (optional)",
        "detail": "Open the \"Request\" tab. \"Request Body (JSON)\" appears only when the method is POST, PUT or PATCH. Add any tokens or other headers in \"Custom Headers (JSON)\", for example {\"Authorization\": \"Bearer token\"}."
      },
      {
        "title": "Start the test",
        "detail": "Click \"Start Test\". The button is disabled until an endpoint is entered."
      },
      {
        "title": "Monitor or stop the run",
        "detail": "While the test runs, the button shows \"Running\" with a percentage and a progress bar appears. Click \"Stop\" to cancel. The \"Logs\" tab shows each batch of requests as it completes."
      },
      {
        "title": "Review the results",
        "detail": "When the run finishes, read the \"Results\" tab on the right. A quick summary of \"Success Rate\", \"Throughput\", \"Avg\" and \"P95\" also appears under the page title."
      },
      {
        "title": "Save or share the run",
        "detail": "Click \"Save\" at the top of the results panel to save the results to a GitHub repository. Open the \"History\" tab to see recent runs and click \"Share\" on one to copy a shareable link."
      }
    ],
    "results": [
      "Top boxes: \"Total Requests\" sent, \"Success Rate\" (green at 99% or higher, otherwise yellow), \"Duration\" in seconds and \"Throughput\" in requests per second.",
      "Second row: \"Total Data\" transferred and \"Avg Size\" of a response, both in KB, plus the number of \"Failures\".",
      "\"Error Distribution\": appears only when there are failures and lists each error type with how many times it happened, such as a status code or \"Request timeout\".",
      "\"Response Time Statistics (ms)\": \"Average\", \"Min\", \"Max\", \"P50\", \"P95\" and \"P99\". P95 means 95% of requests were faster than that figure, and P99 means 99% were.",
      "\"Performance Assessment\": rates Average, P95 and P99 as \"Excellent\", \"Good\" or \"Needs Optimization\". Average is Excellent under 200ms and Good under 500ms, P95 is Excellent under 500ms and Good under 1000ms, P99 is Excellent under 1000ms and Good under 2000ms.",
      "If every request failed to connect, the assessment instead tells you to check the URL and CORS settings.",
      "\"History\" tab: your recent performance runs with passed and failed request counts, success percentage and how long ago each ran."
    ],
    "tips": [
      "Each test type has a fixed size: \"Response Time\" sends 100 requests one at a time, the 100 user load test sends 1,000 requests 100 at a time, the 1,000 user load test sends 10,000 requests 1,000 at a time, \"Stress Test\" sends 5,000 requests 500 at a time, \"Spike Test\" sends 2,000 requests 1,000 at a time and \"Endurance Test\" sends 10,000 requests 50 at a time.",
      "Any single request that takes longer than 10 seconds is counted as a timeout failure.",
      "Start with \"Response Time\" to confirm the URL, headers and body work before running the heavier tests.",
      "Your endpoint, settings and latest results are remembered in the same browser for your next visit."
    ]
  },
  "chaos": {
    "title": "Chaos Testing",
    "route": "/chaos",
    "guideHref": "/guides/api-chaos-testing/",
    "summary": "Chaos Testing sends a batch of requests to one API endpoint and deliberately injects failures such as timeouts, server errors, slow responses and network drops into a share of them. It then gives you a resilience score and a breakdown of how the run behaved.",
    "whenToUse": "Use it when you want to see how an endpoint holds up when a portion of its traffic fails or slows down.",
    "before": [
      "The full URL of the endpoint you want to test",
      "Any headers the API needs, written as JSON (for example an Authorization header with your token)",
      "A JSON request body if you plan to test a POST, PUT or PATCH endpoint",
      "An API that accepts requests coming from a web browser, because the requests are sent from your browser"
    ],
    "steps": [
      {
        "title": "Enter the endpoint",
        "detail": "In the \"Configuration\" panel, stay on the \"Basic\" tab and type the full URL into \"API Endpoint\". The launch button stays disabled until this field is filled in."
      },
      {
        "title": "Choose the failure type",
        "detail": "Open the \"Chaos Type\" tab and pick one of \"Timeout Injection\", \"503 Service Unavailable\", \"500 Internal Server Error\", \"High Latency\", \"Network Failure\" or \"Random Error Mix\". For \"Timeout Injection\" you can set \"Timeout Duration (ms)\", and for \"High Latency\" you can set \"Max Latency (ms)\"."
      },
      {
        "title": "Set the load and injection rate",
        "detail": "Back on the \"Basic\" tab, set \"Total Requests\" and \"Concurrency\" (how many requests are sent at the same time). Drag the \"Chaos Injection Rate\" slider to choose what percentage of requests get a failure injected, from 0% (calm) to 100% (full chaos)."
      },
      {
        "title": "Describe the request",
        "detail": "Open the \"Request\" tab and choose the \"HTTP Method\" (GET, POST, PUT, PATCH or DELETE). For POST, PUT and PATCH a \"Request Body (JSON)\" box appears. Add any auth or other headers in \"Custom Headers (JSON)\"."
      },
      {
        "title": "Launch the test",
        "detail": "Click \"Launch Chaos Test\". The button changes to \"Running Chaos Test\" and a progress bar labelled \"Injecting failures\" shows the percentage completed."
      },
      {
        "title": "Read the results and logs",
        "detail": "When the run finishes, the \"Results\" tab on the right shows the scores and timings. Open the \"Logs\" tab to see a timestamped line for each failed or chaos-affected request plus the start and finish summary."
      },
      {
        "title": "Save or share the run",
        "detail": "Click \"Save\" at the top of the results panel to open the GitHub window, where you can connect GitHub and click \"Save to GitHub Repository\". Open the \"History\" tab to see your recent chaos runs and click \"Share\" on a run to copy a share link."
      }
    ],
    "results": [
      "\"Resilience Score\" is a 0 to 100% score. It stays at 100% when failures are no more frequent than the chaos that was injected, and drops when more requests fail than were injected.",
      "\"Success Rate\" is the percentage of all requests that came back successfully. It is coloured against what you would expect given the injection rate you chose.",
      "\"Chaos Injected\" shows how many requests had a failure injected out of the total, with the actual percentage. The bar below it names the chaos type and compares the target rate with the actual rate.",
      "\"Total Failures\" shows the number of failed requests and the failure rate.",
      "\"Response Time Analysis\" shows Avg, P95, P99, Min, Max and P50 for \"All Requests\", then Avg, P95 and P99 separately for \"Normal Requests\" and \"Chaos Requests\" so you can compare them.",
      "\"Error Distribution\" appears when there were failures and lists each error kind (such as timeout, server error or network) with its count and share of all requests.",
      "The bottom cards show \"Throughput\" in requests per second, \"Total Time\", \"Total Data\" and \"Avg Response\" size in KB."
    ],
    "tips": [
      "Choosing a chaos type resets the injection rate and the timeout or latency value to that type's defaults, so pick the chaos type first and adjust the slider afterwards.",
      "Limits shown on the inputs: \"Total Requests\" 1 to 1000, \"Concurrency\" 1 to 50, and the timeout or latency value 100 to 30000 ms.",
      "Injected timeouts, 500 and 503 errors and network failures are simulated by Flasqo, so those requests are not actually sent to your API. Only \"High Latency\" delays a request and then still sends it.",
      "If \"Custom Headers (JSON)\" is not valid JSON, the test still runs with default headers and a warning is written to the \"Logs\" tab.",
      "Your settings and last results are remembered in the browser, so they are still there when you come back to the page."
    ]
  },
  "fuzz": {
    "title": "Fuzz Testing",
    "route": "/fuzz",
    "guideHref": "/guides/fuzzing/",
    "summary": "Fuzz Testing uses AI to generate malformed and unexpected inputs based on a sample of your data, sends them to your API endpoint, and reports which ones the API handled correctly and which ones it did not.",
    "whenToUse": "Use it when you want to find hidden edge-case failures or input-handling weaknesses that normal tests miss.",
    "before": [
      "The full URL of the endpoint you want to fuzz",
      "A small JSON example of the data the endpoint normally accepts",
      "An endpoint that can be called without authentication, because this page has no auth or header fields"
    ],
    "steps": [
      {
        "title": "Enter the endpoint",
        "detail": "On the \"Configuration\" tab, type the URL into \"API Endpoint URL\"."
      },
      {
        "title": "Provide sample data",
        "detail": "In \"Sample Data Structure (JSON)\", replace the example with a valid JSON sample of what your endpoint expects. The fuzz inputs are built from this structure."
      },
      {
        "title": "Choose how many tests",
        "detail": "Drag the \"Number of Fuzz Tests\" slider to a value between 10 and 100. The default is 50."
      },
      {
        "title": "Generate the tests",
        "detail": "Click \"Generate Fuzz Tests\". The button shows \"Generating\" with a progress bar, and when it finishes the page switches to the \"Generated\" tab automatically."
      },
      {
        "title": "Review the generated tests",
        "detail": "On the \"Generated\" tab each test shows its method, description, endpoint path and expected status. Click \"View Payload\" on a test to see the exact data that will be sent."
      },
      {
        "title": "Run the tests",
        "detail": "Click \"Run Fuzz Tests\" at the top of the \"Generated\" tab. The button shows \"Running\" with a progress bar, and the page switches to the \"Results\" tab when the run is complete."
      },
      {
        "title": "Check history and share",
        "detail": "Open the \"History\" tab to see your recent fuzz runs with pass and fail counts. Click \"Share\" on a run to copy a share link, or \"Refresh\" to reload the list."
      }
    ],
    "results": [
      "Four summary cards show \"Total Tests\", \"Passed\", \"Failed\" and \"Pass Rate\". The same four numbers also appear under the page heading.",
      "A green banner reading \"API is robust\" with no fuzz failures detected means every injected payload was handled correctly.",
      "A red banner showing how many tests failed means the API may be vulnerable to those specific inputs, and you should review them below.",
      "\"Test Breakdown\" lists every test with its name, details and a PASS or FAIL badge.",
      "The log panel at the bottom of the \"Results\" tab shows timestamped messages for generation and execution, including any errors."
    ],
    "tips": [
      "The sample data must be valid JSON. If it is not, nothing is generated and an error line appears in the log panel on the \"Results\" tab.",
      "The number in the \"Results\" tab label counts log entries, not test results.",
      "\"Run Fuzz Tests\" only appears after tests have been generated, so always generate first.",
      "Tests are sent without any authentication and each request is given a 10 second timeout."
    ]
  },
  "regression": {
    "title": "Regression Testing",
    "route": "/regression",
    "guideHref": "/guides/regression-testing/",
    "summary": "Regression Testing captures a snapshot of an API response as a baseline, then re-runs the same request whenever you like and tells you whether the status, response body or response time has changed.",
    "whenToUse": "Use it after a deployment or code change to confirm an endpoint still behaves the way it did before.",
    "before": [
      "The full URL of the endpoint to capture",
      "Any headers the API needs, written as JSON (for example an Authorization header with your token)",
      "A JSON request body if the endpoint is a POST, PUT or PATCH",
      "The status code you expect, and optionally a maximum acceptable response time in milliseconds"
    ],
    "steps": [
      {
        "title": "Open the create form",
        "detail": "Click the \"Create\" tab, or the plus button at the top of the \"Baselines\" list on the left."
      },
      {
        "title": "Optionally let AI fill the form",
        "detail": "Under \"Describe in Plain English\", type what you want to check and click \"Generate\". The form below is filled in for you, and you should review it, especially \"API URL\", before continuing."
      },
      {
        "title": "Fill in the baseline details",
        "detail": "Enter \"Baseline Name\" and \"API URL\" (both required), and optionally \"Description\". Choose the \"HTTP Method\" and set \"Expected Status\" (default 200)."
      },
      {
        "title": "Add optional settings",
        "detail": "Set \"Max Response Time (ms)\" if you want slow responses flagged, and add auth or other headers in \"Custom Headers (JSON)\". For POST, PUT and PATCH a \"Request Body (JSON)\" box appears."
      },
      {
        "title": "Create the baseline",
        "detail": "Click \"Create Baseline\". Flasqo calls your API, stores the current response as the baseline, and returns you to the \"Overview\" tab with the new baseline in the list on the left."
      },
      {
        "title": "Select the baseline and run a test",
        "detail": "Click a baseline in the \"Baselines\" list to see its \"Baseline Details\", then click \"Run Test\". The button shows \"Running\" and the page switches to the \"Results\" tab when it finishes."
      },
      {
        "title": "Review history",
        "detail": "Open the \"History\" tab to see every past run of the selected baseline, each marked \"Passed\" or \"Failed\" with its date, status code and response time."
      },
      {
        "title": "Save the result to GitHub",
        "detail": "On the \"Results\" tab click \"Save to GitHub\". In the window that opens, connect GitHub if needed, fill in \"Test Suite Name\" and \"Repository Name\", then click \"Save to GitHub Repository\"."
      }
    ],
    "results": [
      "The banner at the top reads \"No Regressions Detected!\" when the response matches the baseline, or \"Regressions Detected!\" with the number of differences found.",
      "\"Total Checks\" and \"Failed Checks\" show how many comparisons were made and how many failed, and \"Response Time\" shows how long the current call took.",
      "\"Detected Differences\" lists each difference with its type and a message. Status differences show Expected and Actual, response time differences show Max Allowed and Actual, and body differences show the field path with its Baseline and Current values.",
      "\"Baseline Response\" and \"Current Response\" show the two response bodies side by side for comparison.",
      "The \"History\" tab shows \"Total\", \"Passed\", \"Failed\" and \"Pass Rate\" for the selected baseline above the list of runs."
    ],
    "tips": [
      "For response body differences only the first 10 changed fields are listed, followed by a count of how many more there are.",
      "Deleting a baseline asks for confirmation and also deletes all test results linked to it.",
      "\"Request Body (JSON)\" and \"Custom Headers (JSON)\" must be valid JSON or the baseline will not be created.",
      "You can re-run the same baseline as often as you like, and each run is added to its history."
    ]
  },
  "contract": {
    "title": "Contract Testing",
    "route": "/contract",
    "guideHref": "/guides/api-contract-testing/",
    "summary": "Contract Testing lets you write down what a consumer app expects from an API (the request, the expected status and the shape of the response), then checks a live API against that contract.",
    "whenToUse": "Use it when one team or app depends on another service's API and you want to catch breaking changes to its response format.",
    "before": [
      "Names for the consumer (your app) and the provider (the API service)",
      "The request method and path the contract covers, and the status code you expect",
      "The expected response shape as a JSON Schema, or a plain-language description so the AI can write it for you",
      "The base URL of the live API to verify, plus any headers it needs written as JSON (for example an Authorization header with your token)"
    ],
    "steps": [
      {
        "title": "Open the create form",
        "detail": "Click the \"Create\" tab, or the plus button at the top of the \"Contracts\" list on the left."
      },
      {
        "title": "Optionally generate with AI",
        "detail": "In \"AI Contract Assistant\", describe the contract in plain language and click \"Generate Contract with AI\". The form below is filled in for you to review and edit."
      },
      {
        "title": "Fill in the contract details",
        "detail": "Enter \"Contract Name\", \"Consumer (Your App)\" and \"Provider (API Service)\", which are required. \"Version\" defaults to 1.0.0 and \"Description\" is optional."
      },
      {
        "title": "Define the request and expected response",
        "detail": "Choose the \"HTTP Method\", set \"Expected Status\" and enter the \"Request Path\" (for example /api/users/1). In \"Response Body Schema (JSON Schema)\", describe the field types and list the required fields."
      },
      {
        "title": "Create the contract",
        "detail": "Click \"Create Contract\". The contract appears in the \"Contracts\" list on the left and the page returns to the \"Details\" tab."
      },
      {
        "title": "Select the contract and open Verify",
        "detail": "Click the contract in the list to see its \"Contract Details\", then click \"Verify Provider\" or open the \"Verify\" tab."
      },
      {
        "title": "Verify the live API",
        "detail": "Enter the \"Provider Base URL\" (the full address that will be called is shown underneath) and optionally \"Custom Headers (JSON)\". Click \"Verify Provider\". The button shows \"Verifying\" and the page switches to the \"Results\" tab when done."
      },
      {
        "title": "Save, review history or edit",
        "detail": "On the \"Results\" tab click \"Save to GitHub\" to store the result in a repository. The \"History\" tab lists past verifications of the selected contract, and \"Edit\" on the \"Details\" tab lets you change the contract and click \"Save Changes\"."
      }
    ],
    "results": [
      "The banner reads \"Contract Verified!\" when the API meets every requirement, or \"Contract Violation!\" with the number of validation errors.",
      "\"Status Code\" shows the status the API returned with a tick or cross for whether it matched the expected status.",
      "\"Schema Match\" shows PASS or FAIL for whether the response body fits the schema in the contract, and \"Response Time\" shows how long the call took.",
      "\"Validation Errors\" lists each problem with its type and message and, where available, the field path and the Expected and Actual values.",
      "\"Provider Response\" shows the response body the API actually returned.",
      "The \"History\" tab shows \"Total\", \"Passed\", \"Failed\" and \"Pass Rate\", then each past verification with ticks or crosses for Status and Schema and its response time."
    ],
    "tips": [
      "The \"Verify\", \"Results\" and \"History\" tabs stay empty until you select a contract from the list, and \"Results\" also needs a completed verification.",
      "The schema must be valid JSON or the contract will not be created or saved.",
      "Selecting a different contract clears the \"Provider Base URL\" and headers you typed, so re-enter them for each contract.",
      "In the contracts list, a green tick or red cross next to the version shows whether that contract's most recent verification passed."
    ]
  },
  "graphql": {
    "title": "GraphQL API Testing",
    "route": "/graphql",
    "guideHref": "/guides/graphql-api-testing/",
    "summary": "GraphQL API Testing connects to your GraphQL endpoint, reads its schema, and uses AI to generate and run tests for your queries and mutations. It also measures response times and flags N+1 query problems.",
    "whenToUse": "Use it when you want broad test coverage of a GraphQL API without writing every query by hand.",
    "before": [
      "Your GraphQL endpoint URL (for example https://api.example.com/graphql)",
      "Credentials if the API needs them: a bearer token, an API key with its header name, or a username and password",
      "An endpoint that allows schema introspection, since the schema is discovered automatically that way"
    ],
    "steps": [
      {
        "title": "Enter your endpoint",
        "detail": "On the \"Configure\" step, type your endpoint into \"GraphQL Endpoint URL\". This field is required."
      },
      {
        "title": "Choose authentication",
        "detail": "Under \"Authentication\" pick \"No Authentication\", \"Bearer Token\", \"API Key\" or \"Basic Auth\". Fill in the fields that appear: \"Bearer Token\", or \"Header Name\" and \"API Key\", or \"Username\" and \"Password\"."
      },
      {
        "title": "Discover the schema",
        "detail": "Click \"Discover Schema\". The button shows \"Discovering Schema...\" while it works, then you move to the \"Generate Tests\" step with counts of \"Queries\", \"Mutations\" and \"Types\"."
      },
      {
        "title": "Explore the schema and pick test types",
        "detail": "Browse the \"Schema Explorer\" and use \"Search operations...\" to filter it. Under \"Select Test Types\" tick or untick \"Query Tests\", \"Mutation Tests\", \"Nested Queries\", \"Fragment Tests\", \"Error Handling\" and \"Performance Tests\"."
      },
      {
        "title": "Generate the tests",
        "detail": "Click \"Generate AI Tests\" for full coverage. To test only specific operations instead, hover a query or mutation row and click the \"+\" button, then click \"Review Selected\"."
      },
      {
        "title": "Add your own queries (optional)",
        "detail": "On \"Review & Run Tests\", describe a query in plain English under \"Describe your query\" and click \"Generate GraphQL Query\". The result is filled into \"Add Custom Query\", where you can edit it or write your own, then click \"Add Custom Query\"."
      },
      {
        "title": "Run the tests",
        "detail": "Check \"Test Preview (First 5)\" and click the \"Run All Tests\" button, which shows the number of tests in brackets. The button shows \"Running Tests...\" until the run finishes."
      },
      {
        "title": "Review and export the results",
        "detail": "On \"Test Results\", use \"Download JSON\", \"Download PDF\" or \"Save to GitHub\" to keep a copy. Click \"New Test\" to start again."
      }
    ],
    "results": [
      "\"Passed\" and \"Failed\" show how many tests succeeded and how many did not.",
      "\"Avg Response\" is the average response time in milliseconds across the tests.",
      "\"N+1 Detected\" counts tests where an N+1 query problem was found.",
      "\"AI-Powered Insights\" lists recommendations based on the run, when available.",
      "\"Detailed Test Results\" lists every test with its response time and a green tick or red cross. Failed tests show the error message, and affected tests show an \"N+1 Query Detected\" warning.",
      "\"Recent Runs\" shows your previous runs for this module."
    ],
    "tips": [
      "Only the first 5 tests are previewed before the run, but \"Run All Tests\" runs every test in the list.",
      "An AI-generated query is not added to the test list automatically. You still need to click \"Add Custom Query\".",
      "Your endpoint, schema, tests and results are remembered in your browser, so you can come back to the page. Click \"New Test\" at the top to clear the session.",
      "Tests added with the \"+\" button are simple starter queries. Use \"Generate AI Tests\" when you want full coverage."
    ]
  },
  "auto-discovery": {
    "title": "Auto-Discovery",
    "route": "/auto-discovery",
    "guideHref": "/guides/auto-discovery/",
    "summary": "Auto-Discovery finds the endpoints of an API from just a URL, scores its security headers, and generates ready-to-run tests. No setup is needed beyond the URL.",
    "whenToUse": "Use it when you have an API but no list of its endpoints, or you want a quick first look at what it exposes and how secure it is.",
    "before": [
      "The API base URL, or a direct link to its OpenAPI/Swagger spec file",
      "Credentials if the API needs them: a bearer token, an API key with its header name, or a username and password"
    ],
    "steps": [
      {
        "title": "Enter the target URL",
        "detail": "In the \"Target API\" box, type your API base URL or the link to its spec file. A small tag shows \"OpenAPI Spec\" if the URL contains \"swagger\" or \"openapi\", otherwise \"Base URL\"."
      },
      {
        "title": "Add authentication (optional)",
        "detail": "Click \"Auth\" and choose an \"Auth Type\": \"None\", \"Bearer Token\", \"API Key\" or \"Basic Auth\". Fill in the fields that appear, such as \"Bearer Token\", \"Header Name\" and \"API Key\", or \"Username\" and \"Password\"."
      },
      {
        "title": "Start discovery",
        "detail": "Click \"Discover\". A \"Discovering API...\" panel ticks off each stage: checking for an OpenAPI/Swagger spec, scanning common API paths, checking well-known endpoints, analyzing security headers and generating test cases."
      },
      {
        "title": "Review what was found",
        "detail": "Read the three summary cards, \"Endpoints Found\", \"Security Score\" and \"Tests Generated\". Then open the \"Discovered Endpoints\" and \"Security Analysis\" sections for the detail."
      },
      {
        "title": "Choose which tests to run",
        "detail": "In \"Generated Tests\", all tests are selected to begin with. Tick or untick individual tests, or use \"Select All\" / \"Deselect All\"."
      },
      {
        "title": "Run the selected tests",
        "detail": "Click \"Run Selected\". The button shows \"Running...\" and then each test in the list gets a pass or fail icon."
      },
      {
        "title": "Export or continue in another module",
        "detail": "Click \"Export\" to download everything as a JSON file. Use \"Open in Functional Testing\" or \"Open in Smoke Testing\" to carry the discovered endpoints into those modules, or \"New Discovery\" to start over."
      }
    ],
    "results": [
      "\"Endpoints Found\" is the total number of endpoints, with a breakdown of how many came from the OpenAPI spec, the path crawler and well-known locations.",
      "\"Security Score\" is a score out of 100 with a letter grade from A to F, plus the number of findings.",
      "\"Discovered Endpoints\" lists each endpoint with its method, path, source and a confidence percentage. A padlock icon marks endpoints that require authentication, and the copy icon copies the full URL.",
      "\"Security Analysis\" shows a gauge, how many checks passed, and each finding with its severity, description and a recommendation.",
      "\"Generated Tests\" shows each test with its category (smoke, security or functional), method and endpoint. After a run it also shows a pass or fail icon, the status code and the response time.",
      "The run summary bar shows \"Total\", \"Passed\", \"Failed\" and \"Duration\" in milliseconds.",
      "\"Recent Runs\" shows your previous runs for this module."
    ],
    "tips": [
      "If you see \"No Endpoints Discovered\", the API may not publish a spec, the URL may be the wrong type, or the server may be blocking the probe paths. The page offers working example URLs you can click to try.",
      "To use a raw spec file, paste the direct URL ending in .json or .yaml.",
      "\"Run Selected\" stays disabled until at least one test is ticked.",
      "Your last discovery is remembered in your browser, so results are still there when you come back."
    ]
  },
  "vibe-testing": {
    "title": "Vibe Testing",
    "route": "/vibe-testing",
    "guideHref": "/guides/vibe-testing/",
    "summary": "Vibe Testing uses AI to explore your app and write test scenarios for you, starting from a website URL, a screenshot, a ZIP of source code or an Android APK. It can also compare screenshots of a page over time to catch visual changes.",
    "whenToUse": "Use it when you want test ideas quickly for an app you have not written tests for, or want to check that a page still looks right after a release.",
    "before": [
      "For \"Web Crawl\": the URL of the web app",
      "For \"Screenshot\": a PNG, JPG or WebP image, up to 10 MB",
      "For \"Code ZIP\": a ZIP archive of your source code, up to 50 MB",
      "For \"APK\": an .apk file, up to 100 MB",
      "For \"Visual\": the URL of the page to capture, or a screenshot of it"
    ],
    "steps": [
      {
        "title": "Pick a mode",
        "detail": "Choose one of the tabs at the top: \"Web Crawl\", \"Screenshot\", \"Code ZIP\", \"APK\" or \"Visual\". Switching tabs clears any results on screen."
      },
      {
        "title": "Provide the input",
        "detail": "For \"Web Crawl\", type the address into \"Target URL\". For the other modes, click the upload box (\"Click to upload PNG/JPG/WebP\", \"Click to upload ZIP archive\" or \"Click to upload .apk file\") and choose your file."
      },
      {
        "title": "Adjust crawl options (Web Crawl only)",
        "detail": "Move the \"Max Pages\" slider to set how many pages to crawl, from 1 to 20. Turn on \"JS Rendering\" if your site is a single-page app that builds its content in the browser."
      },
      {
        "title": "Run the test",
        "detail": "Click \"Run Vibe Test\". The button shows \"Analyzing...\" and the right-hand panel shows a progress message until the results are ready."
      },
      {
        "title": "Read the scenarios",
        "detail": "The results panel lists the generated test scenarios. Click a scenario to open it and see its \"Steps\" and \"Expected Outcome\"."
      },
      {
        "title": "Save or reuse the results",
        "detail": "Click \"Copy All\" to copy the results or \"Download JSON\" to save them as a file. In \"Web Crawl\" mode, \"Send to Smoke\" passes the crawled pages to the Smoke Testing module."
      },
      {
        "title": "Set a visual baseline (Visual only)",
        "detail": "In the \"Visual\" tab choose \"Set Baseline\", enter the \"Target URL\", an optional label, a \"Viewport\" (desktop, tablet or mobile) and the \"Full Page\" toggle. Click \"Auto-Capture (Playwright)\" to take the screenshot automatically, or \"Upload Baseline Screenshot\" to use your own image."
      },
      {
        "title": "Compare against the baseline (Visual only)",
        "detail": "Switch to \"Compare\" and choose a saved baseline under \"Select Baseline\". Click \"Auto-Compare (Playwright)\" to capture the page again and compare, or \"Upload & Compare\" to compare an image you upload."
      }
    ],
    "results": [
      "The heading shows how many test scenarios were generated. Each scenario has a number, a title, a category and a priority badge (HIGH, MEDIUM or LOW).",
      "Opening a scenario shows its numbered \"Steps\" and the \"Expected Outcome\".",
      "In \"Web Crawl\" mode a strip shows how many pages were crawled, and whether a single-page app was detected.",
      "In \"Code ZIP\" mode a strip shows how many files were analyzed, plus the number of routes and components found.",
      "In \"APK\" mode a strip shows the package name, the number of activities and services, the minimum and target SDK, and the app's permissions.",
      "After setting a visual baseline you see \"Baseline saved\" with the captured screenshot.",
      "A visual comparison shows a status of PASS, WARNING or FAIL, a short summary, the percentage of pixels changed, and \"Baseline\", \"Current\" and \"Diff\" thumbnails you can click to enlarge.",
      "Each detected visual change lists the element, the type of change, its severity (critical, major or minor), a description and its location. If nothing changed you see \"No visual changes detected\"."
    ],
    "tips": [
      "The crawl is limited to 20 pages, and the slider starts at 10.",
      "Code ZIP analysis skips folders such as node_modules, .git, dist and __pycache__, and gives priority to routes, controllers and API files.",
      "You need at least one saved baseline before you can compare.",
      "The \"Full Page\" toggle is on by default and captures the entire scrollable page.",
      "If a run fails you see \"Analysis failed\" with the reason, and a \"Try again\" link."
    ]
  },
  "integration": {
    "title": "Integration Testing",
    "route": "/integration",
    "guideHref": "/guides/integration-testing/",
    "summary": "Integration Testing runs a chain of API calls across one or more services in order, passing values from one step into the next. It checks that your services work together as a complete flow.",
    "whenToUse": "Use it when a real user journey spans several calls or services, for example logging in and then using the returned token in later requests.",
    "before": [
      "The base URL of each service you want to test",
      "Credentials for each service if needed: a bearer token, an API key with its header name, or a username and password",
      "For each call: the method, the endpoint path, the status code you expect, and any JSON request body",
      "The location in the response of any value you want to reuse in a later step, written as a JSONPath such as $.token"
    ],
    "steps": [
      {
        "title": "Add your services",
        "detail": "In \"Service Registry\" click \"Add Service\". Fill in the service name and base URL (both required), choose \"No Auth\", \"Bearer Token\", \"API Key\" or \"Basic Auth\", enter the matching credentials, then click \"Save Service\". Repeat for each service."
      },
      {
        "title": "Add the first step",
        "detail": "In \"Scenario Steps\" click \"Add Step\". Enter a step name, choose the service, pick a method (GET, POST, PUT, PATCH or DELETE), type the endpoint, and set \"Expected status\"."
      },
      {
        "title": "Add a request body (optional)",
        "detail": "Type JSON into the request body box if the call needs one. You can insert a value from an earlier step by writing its variable name in double curly braces, for example {{token}}."
      },
      {
        "title": "Capture values for later steps",
        "detail": "Under \"Variable Extractions (JSONPath)\", enter a variable name and a JSONPath, then click \"+\". Later steps list these under \"Available vars\" and can use them in the endpoint or body."
      },
      {
        "title": "Save the step and build the flow",
        "detail": "Click \"Add Step\" at the bottom of the form to save it. Add further steps in the order they should run. Use the pencil and bin icons to edit or remove a step."
      },
      {
        "title": "Save the scenario (optional)",
        "detail": "In \"Scenario Management\", type a name into \"Scenario name\" and click \"Save\". If the name already exists, choose \"Update Existing\", \"Save as New\" or \"Cancel\"."
      },
      {
        "title": "Run the scenario",
        "detail": "Click \"Run Integration Tests\". The button shows \"Running...\" and the view switches to the \"Logs\" tab, then to the \"Results\" tab when the run finishes."
      },
      {
        "title": "Review and share the results",
        "detail": "Click any step in the \"Results\" tab to expand its details. Click \"Save to GitHub\" to store the results in a GitHub repository."
      }
    ],
    "results": [
      "\"Overall Summary\" shows the pass rate as a percentage, with \"Total\", \"Passed\" and \"Failed\" step counts and a progress bar.",
      "Each service gets its own card showing how many of its steps passed out of the total.",
      "The step list shows each step in order with its service, a short detail line and a PASS or FAIL status.",
      "Expanding a step shows \"Extracted Variables\" with the values captured from the response, and \"AI Analysis\" when one is available.",
      "The \"Logs\" tab shows a timestamped line for each step, including every extracted variable and a final count of how many steps passed."
    ],
    "tips": [
      "The run button stays disabled until you have at least one service and one step.",
      "A step is only saved if it has a name and a selected service.",
      "Deleting a service also removes every step that uses it.",
      "A request body that is not valid JSON is not sent, so check your JSON before saving the step.",
      "Saved scenarios can be reopened with \"Load\", or browsed with \"View All\"."
    ]
  },
  "flow-builder": {
    "title": "Visual Flow Builder",
    "route": "/flow-builder",
    "guideHref": "/guides/flow-builder/",
    "summary": "Build a multi-step API test by dragging request boxes onto a canvas and connecting them, so values from one response (such as a login token) can be passed into later requests. Run the whole chain in one click and see which steps passed or failed.",
    "whenToUse": "Use it when you need to test a sequence of API calls that depend on each other, such as log in, create a record, then fetch it.",
    "before": [
      "The base URL of your API, for example https://api.example.com",
      "Credentials if the API needs them: a bearer token, a username and password, or an API key with its header name",
      "The path, method and expected status code of each request in the flow",
      "For POST, PUT or PATCH requests, a sample request body in JSON",
      "The location in each response of any value you want to reuse later, written as a JSON path such as $.data.token"
    ],
    "steps": [
      {
        "title": "Enter the base URL and auth",
        "detail": "Type your API address in the \"Base URL\" box in the toolbar. In the left panel under \"Auth\", pick \"None\", \"Bearer\", \"Basic\" or \"API Key\" and fill in the fields that appear: a token, a username and password, or a header name and API key value."
      },
      {
        "title": "Drag request nodes onto the canvas",
        "detail": "Under \"Nodes\" in the left panel, drag the \"Request\" block onto the canvas. Each drop creates a node called \"New Request\" set to GET with an expected status of 200."
      },
      {
        "title": "Configure each request",
        "detail": "Click a node to open it in the \"Inspector\" tab on the right, then fill in \"Label\", \"Method\" (GET, POST, PUT, PATCH or DELETE), \"Endpoint\" and \"Expected Status\". For POST, PUT and PATCH a \"Request Body (JSON)\" box appears, and \"Headers (JSON)\" lets you add custom headers for that request."
      },
      {
        "title": "Extract values to reuse",
        "detail": "Under \"Variable Extractions\" click \"Add\", then give the variable a name and the JSON path to read from the response, such as $.data.token. Use the variable in later nodes by writing its name in double curly braces, for example {{token}}, in the endpoint, body or headers."
      },
      {
        "title": "Connect the nodes in order",
        "detail": "Drag from the dot on the right edge of one node to the dot on the left edge of the next to chain the requests. Use \"Delete Node\" in the Inspector to remove a request you no longer need."
      },
      {
        "title": "Run the flow",
        "detail": "Click \"Run Flow\" in the toolbar. The button changes to \"Running\" and the nodes pulse while they run, then each node gets a green tick or a red cross and the right panel switches to the \"Results\" tab."
      },
      {
        "title": "Save or reopen the flow",
        "detail": "Click \"Save\", enter a \"Flow Name\" and an optional \"Description\", then click \"Save\" (it reads \"Update\" once the flow has been saved before). Click \"Flows\" to open the \"Saved Flows\" list, load or delete a saved flow, or start over with a new blank flow."
      },
      {
        "title": "Share the flow",
        "detail": "After saving, a \"Share\" button appears in the toolbar. Set the \"Custom URL\" ending, click \"Generate Link\", then click \"Copy\" to copy the \"Shareable Link\"."
      }
    ],
    "results": [
      "The \"Results\" tab label shows a passed/total badge, green when nothing failed and red otherwise.",
      "The \"Summary\" card shows an overall \"PASS\" or \"FAIL\" plus \"Total\", \"Passed\" and \"Failed\" counts. The flow is a PASS only when zero steps failed.",
      "Below the summary there is one card per step with its PASS or FAIL status, the step name and a details line. Click a card to jump to that node in the Inspector.",
      "Any values a step extracted are shown as small name=value tags on its card, shortened to the first 20 characters.",
      "On the canvas, each node shows a green tick or red cross and its details line, so you can see where the chain broke."
    ],
    "tips": [
      "\"Run Flow\" needs a Base URL and at least one node on the canvas, otherwise you get a prompt asking for them.",
      "The body and headers boxes only accept valid JSON. Your edit is applied only once the text is valid JSON.",
      "You must save a flow before you can share it. The custom link ending allows letters, numbers, hyphens and underscores only, up to 60 characters.",
      "People with the share link can view the flow diagram and fork a copy to their own workspace. The link works until you delete the flow, and your credentials and base URL are not shown publicly."
    ]
  },
  "prod-gate": {
    "title": "Production Gate",
    "route": "/prod-gate",
    "guideHref": "/guides/production-gate/",
    "summary": "Production Gate runs a set of readiness checks against your API (health, security, load, functional, rate limiting and data integrity) and turns them into one score out of 100 with a clear deploy decision.",
    "whenToUse": "Use it just before a release to decide whether an API is ready to go to production.",
    "before": [
      "The base URL of the API you want to check",
      "Credentials if the API needs them: a bearer token, an API key with its header name, or a username and password",
      "Optionally, the endpoint paths and methods you most want checked",
      "Optionally, any custom headers the API expects, written as JSON"
    ],
    "steps": [
      {
        "title": "Enter the environment details",
        "detail": "On the \"Run Gate\" tab, under \"Environment Config\", fill in \"Base URL\" (required) and, if you like, \"Profile Name (optional)\". To reuse an earlier setup, open \"Saved Profiles\" and click \"Load\"."
      },
      {
        "title": "Set authentication and headers",
        "detail": "Under \"Authentication\" choose \"None\", \"Bearer Token\", \"API Key\" or \"Basic Auth\" and fill in the fields that appear (\"Bearer Token\", \"Header Name\" and \"API Key Value\", or \"Username\" and \"Password\"). Add extra headers in \"Custom Headers (JSON)\" if your API needs them."
      },
      {
        "title": "Tune the load settings",
        "detail": "Drag the \"Concurrent Users\" slider (5 to 50, default 20) and set \"Request Timeout (ms)\" (default 5000)."
      },
      {
        "title": "Add endpoint paths (optional)",
        "detail": "Under \"Endpoint Paths\", pick a method, type a path such as /api/users and click \"Add\". If you add none, only the base URL is probed."
      },
      {
        "title": "Choose the test suites",
        "detail": "In the \"Test Suites\" panel, click a suite to switch it on or off: \"Health & Availability\" (marked \"required\"), \"Security Probe\", \"Load Simulation\", \"Functional Check\", \"Rate Limit Validation\" and \"Data Integrity\". The first four are on by default, and \"weighted coverage\" shows how much of the full scoring your selection covers."
      },
      {
        "title": "Save the profile and launch",
        "detail": "Click \"Save Profile\" if you want to reuse this setup later, then click \"Launch Production Gate\". The launch button stays disabled until a Base URL is entered."
      },
      {
        "title": "Watch the run",
        "detail": "Suites run one after another. \"Suite Progress\" shows each one as waiting, running or its score out of 100, \"Live Results\" lists finished suites, and a live log scrolls alongside. Click \"Stop\" to halt before the next suite starts."
      },
      {
        "title": "Review and export the report",
        "detail": "When the run finishes the report opens automatically. Use \"Export\" to download it as a JSON file, \"Re-run\" to return to the same setup, or \"New Suite\" to start from a blank form. The \"History\" tab lists your past gate runs."
      }
    ],
    "results": [
      "The score ring shows the overall score out of 100, a weighted average of the suites you ran. It is green at 80 or above, amber from 55 to 79, and red below that.",
      "The decision badge reads \"DEPLOY READY\" (score 75 or above), \"NEEDS ATTENTION\" (50 to 74) or \"DO NOT DEPLOY\" (below 50, or any critical finding regardless of score).",
      "Three counters show \"Critical\", \"Warnings\" and \"Suites Run\".",
      "A row of suite cards shows each suite's score, its status (PASS, WARN or FAIL) and a short summary.",
      "\"Findings\" lists every problem found, critical items first, each tagged CRITICAL or WARN with a message.",
      "Detailed cards per suite list each individual test with its status and, where measured, its response time in milliseconds.",
      "\"Gate Run History\" (last 20 runs) shows the score, profile name, base URL, decision and date for each past run."
    ],
    "tips": [
      "Suite weights in the overall score: Security Probe 30%, Health & Availability 25%, Load Simulation 20%, Functional Check 15%, Rate Limit Validation 7%, Data Integrity 3%.",
      "\"Health & Availability\" is required and cannot be switched off.",
      "A single critical finding forces \"DO NOT DEPLOY\" even if the score is high.",
      "\"Stop\" takes effect between suites, so the suite that is currently running finishes first."
    ]
  },
  "ci-trigger": {
    "title": "CI/CD Trigger",
    "route": "/ci-trigger",
    "guideHref": "/guides/ci-cd-api-testing/",
    "summary": "CI/CD Trigger lets your pipeline run a saved Flasqo test suite on every push and block the deploy if any test fails. You create an API key, paste a ready-made snippet into your pipeline, and review the runs here.",
    "whenToUse": "Use it when you want your API tests to run automatically as part of GitHub Actions, GitLab CI, Jenkins or any system that can run curl.",
    "before": [
      "At least one saved test suite in Flasqo, so you can pick it in the snippet",
      "Access to your pipeline configuration and its secrets settings",
      "A name for the key that tells you where it is used, for example \"Production CI\""
    ],
    "steps": [
      {
        "title": "Create an API key",
        "detail": "On the \"API Keys\" tab click \"New Key\". Enter a \"Key Name\" (required), optionally set how many days until it expires (leave it blank for no expiry), then click \"Create Key\"."
      },
      {
        "title": "Copy the key straight away",
        "detail": "A green banner appears telling you to copy the key now, because it will not be shown again. Use the eye icon to reveal it and \"Copy\" to copy it, then dismiss the banner once you have saved it."
      },
      {
        "title": "Store the key as a pipeline secret",
        "detail": "Add the key to your CI system's secrets (for example GitHub Secrets or GitLab CI Variables). The ready-made GitHub Actions, GitLab CI and Jenkins snippets expect it under the name FLASQO_API_KEY."
      },
      {
        "title": "Pick your CI system and suite",
        "detail": "Open the \"Integrate\" tab. Choose \"GitHub Actions\", \"GitLab CI\", \"Jenkins\" or \"curl (universal)\" under \"CI System\", and choose the suite to run under \"Test Suite\"."
      },
      {
        "title": "Copy the snippet into your pipeline",
        "detail": "The snippet box updates with your suite already filled in. Click \"Copy\" and paste it as a step in your pipeline file."
      },
      {
        "title": "Push and check the runs",
        "detail": "After your pipeline runs, open the \"Run History\" tab and click \"Refresh\" to see the latest runs. Click a run to expand its details."
      },
      {
        "title": "Revoke keys you no longer need",
        "detail": "On the \"API Keys\" tab click \"Revoke\" next to a key and confirm. Any pipeline using that key will immediately fail."
      }
    ],
    "results": [
      "Each run row shows a status badge: passed, failed, running, queued or error.",
      "Next to the status you see the run ID, the branch, the short commit ID and what triggered it, plus the time it started.",
      "On the right are the passed count, the failed count, the pass rate as a percentage (green at 100%, amber from 70%, red below) and how long the run took.",
      "Expanding a run shows \"Suite ID\", \"Completed\" and \"Environment\", a \"Failures\" list with each failed test and its details, any error message, and a \"View full report\" link when a report is available.",
      "The key list shows each key's name, its first few characters, when it was created, when it was last used and when it expires. Revoked keys are greyed out and tagged \"revoked\"."
    ],
    "tips": [
      "The full key is shown only once. Flasqo stores only a hash, so a lost key cannot be recovered and you must create a new one.",
      "Never commit a key to source code. Keep it in your CI secrets.",
      "The snippets block the pipeline when any test fails. Without that fail-on-error setting, Flasqo always answers with success and you have to check the status field yourself.",
      "If you have not selected a suite, the snippet contains the placeholder YOUR_SUITE_ID, which you must replace. The curl option also includes a background trigger with polling for large suites that take more than 30 seconds."
    ]
  },
  "shield": {
    "title": "Flasqo Shield",
    "shortTitle": "Shield",
    "route": "/shield",
    "guideHref": "/guides/api-security-testing/",
    "summary": "Flasqo Shield tests your API for the full OWASP API Security Top 10 using real test accounts, and backs every finding with proof and fix guidance. A guided wizard takes you through Target, Ownership, Test accounts, Scope & consent, Run and Report.",
    "whenToUse": "Use it to security-test an API you own, ideally on staging, for example between formal penetration tests.",
    "before": [
      "The base URL of the API you own (staging is strongly recommended)",
      "The ability to publish a small file on that domain or add a DNS TXT record, to prove you own it",
      "At least two test accounts, ideally with different roles, each with a bearer token, API key or password",
      "Optionally, an API definition file (OpenAPI / Swagger, Postman collection or HAR)",
      "The paths, and sample JSON request bodies where needed, for the endpoints you want specific scans to target"
    ],
    "steps": [
      {
        "title": "Enter the target",
        "detail": "On the \"Target\" step, type your API address in \"Base URL\". Optionally attach an OpenAPI, Postman or HAR file under \"API definition (optional)\", then click \"Continue\"."
      },
      {
        "title": "Prove you own the target",
        "detail": "On the \"Ownership\" step, choose \"File on domain\" or \"DNS TXT record\". Shield shows the exact file address and contents to publish, or the exact DNS record to add. Publish it, click \"Verify ownership\" and wait for the green \"Verified\" mark before continuing."
      },
      {
        "title": "Add test accounts",
        "detail": "On the \"Test accounts\" step, give each account a label, choose \"Bearer\", \"API key\" or \"Basic\", and paste its secret. Two accounts with secrets are required. Click \"Add another role\" to add more."
      },
      {
        "title": "Choose the environment and destructive tests",
        "detail": "On \"Scope & consent\", set \"Environment\" to \"staging\" or \"production\". Tick \"Allow destructive tests\" only if Shield may create, change and delete its own throwaway objects. This is unavailable on production, and it reveals the inputs for the write tests and for \"Mass assignment (API3)\"."
      },
      {
        "title": "Fill in the scans you want",
        "detail": "Still on \"Scope & consent\", add endpoints in the sections for the scans you want: \"Broken authentication (API2)\", \"Function-level authz (API5)\", \"API inventory (API9)\" and \"Resource consumption (API4)\". Tick the boxes that enable SSRF tests, third-party consumption tests (API10) or money-flow tests to reveal their inputs."
      },
      {
        "title": "Give consent",
        "detail": "Tick the box that begins \"I authorize Flasqo Shield to run security tests against this target\", then click \"Continue\". No scan can start without it."
      },
      {
        "title": "Run a scan",
        "detail": "On the \"Run\" step, check the summary, then click the scan you want, for example \"Run configuration scan\", \"Run authorization scan (BOLA)\" or \"Run authentication scan\". The button shows \"Scanning\" while it works, and you are taken to the report when it finishes. Hover over a greyed-out button to see what is missing."
      },
      {
        "title": "Read, export and save",
        "detail": "On the \"Report\" step, review each scan's findings, click \"Export JSON\" to download a report or \"Run again\" to return to the Run step. To reuse the setup, go back to the Run step, type a name under \"Saved scans\" and click \"Save\". Click \"Run\" next to a saved entry to repeat it later."
      }
    ],
    "results": [
      "Each scan you run gets its own report section with a title and a one-line summary of what was tested.",
      "The configuration scan shows how many checks passed out of the total and the number of findings. The authorization scan also shows how many object endpoints were discovered and how many were tested.",
      "Coloured pills count findings by severity: Critical, High, Medium, Low and Info. A green message appears when a scan found nothing.",
      "Each finding card shows a title, a severity, a description, the evidence (the request made and the response status that proves it), a \"Fix:\" line with remediation advice, and the OWASP category.",
      "Authorization findings also show the affected endpoint and which account owned the object versus which account was able to reach it.",
      "If nothing has been run yet, the Report step says \"No scan yet\" and points you back to the Run step."
    ],
    "tips": [
      "Staging only: the resource-consumption, SSRF, third-party consumption, money-flow (race, amount, idempotency) and mass-assignment scans cannot be run when the environment is set to production.",
      "Destructive consent: the mass-assignment scan and the write/delete part of the authorization scan need \"Allow destructive tests\". The function-level scan needs it only for operations that are not GET or HEAD.",
      "Safe anywhere: the configuration, authentication and inventory scans are read-only. Money-flow tests carry out real, irreversible transactions, and SSRF and third-party consumption tests make your API send real outbound requests.",
      "Changing the Base URL clears the ownership check, so you must verify again. Every scan except the configuration scan requires verified ownership.",
      "Account secrets stay in the browser tab and are not saved to local storage. Saving a scan stores the target and accounts with secrets encrypted on the server."
    ]
  }
};

// Sidebar order: the same order as the cards on the hub.
export const MODULE_DOC_ORDER = Object.keys(MODULE_DOCS);
