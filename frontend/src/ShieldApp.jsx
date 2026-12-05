import React, { useState, useMemo, useCallback, useEffect } from "react";
import {
  ShieldCheck, ShieldAlert, Lock, Globe, Users, FileSearch,
  PlayCircle, FileText, CheckCircle2, AlertTriangle,
  Eye, EyeOff, Plus, Trash2, ArrowRight, Info, Zap, Coins, KeyRound, Gauge, UserCog, Radio, Boxes, Network,
} from "lucide-react";
// Every Shield backend call goes through apiFetch so the Bearer token is
// attached automatically and never hardcoded.
import { apiFetch } from "./lib/api.js";
import ModuleLayout from "./components/ModuleLayout.jsx";
import ShieldFullReportPanel from "./components/ShieldFullReportPanel.jsx";

/*
 * ShieldApp — Flasqo Shield (M1 shell + M2 engine)
 * ────────────────────────────────────────────────────────────────────────────
 * This is the entry experience and guided workflow for the API security tester.
 * M2 wires the first real scan: the Run step POSTs to /shield/scan (OWASP API8,
 * security misconfiguration) and the Report step renders proof-backed findings.
 * Deeper authorization / business-logic engines land in later milestones.
 *
 * Security posture of THIS shell (M1):
 *  - Route is already auth-gated by AppWrapper (only logged-in users mount it).
 *    We additionally guard defensively below.
 *  - Test-account credentials live ONLY in React state. They are never written
 *    to localStorage, never logged, and never leave the browser in M1. When the
 *    engine lands they will be POSTed once to an encrypted server-side vault and
 *    dropped from memory — never stored client-side.
 *  - No dangerouslySetInnerHTML anywhere; all values render as text.
 *  - Target URLs are validated to http(s) only and SSRF-risky hosts are flagged
 *    in the UI, so a scan can never be aimed at internal infrastructure by
 *    accident. (The server will re-enforce this; client checks are convenience.)
 *  - The scan is gated behind explicit ownership verification + consent. The UI
 *    cannot advance to "Run" until both are satisfied. The server will be the
 *    real gate; this mirrors it so the UX is honest.
 */

// ── Security helpers ─────────────────────────────────────────────────────────

// Hostnames / ranges that must never be scanned from a hosted runner.
const PRIVATE_HOST_RE =
  /^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.0\.0\.0|\[::1\]|172\.(1[6-9]|2\d|3[01])\.)/i;

/** Validate a target URL. Returns { ok, reason, isPrivate }. */
function inspectTarget(raw) {
  const value = (raw || "").trim();
  if (!value) return { ok: false, reason: "", isPrivate: false };
  let url;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, reason: "Enter a full URL, e.g. https://staging.api.example.com", isPrivate: false };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return { ok: false, reason: "Only http(s) targets are allowed.", isPrivate: false };
  }
  const isPrivate = PRIVATE_HOST_RE.test(url.hostname);
  return { ok: true, reason: "", isPrivate };
}

// ── Small presentational primitives (local, reusable within Shield) ──────────

function SectionCard({ children, className = "" }) {
  return (
    <div
      className={`rounded-2xl p-5 sm:p-6 ${className}`}
      style={{
        background: "rgba(9,14,24,0.72)",
        border: "1px solid rgba(255,255,255,0.07)",
      }}
    >
      {children}
    </div>
  );
}

function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold tracking-wide text-slate-300">
        {label}
      </span>
      {children}
      {hint ? <span className="mt-1 block text-[11px] text-slate-500">{hint}</span> : null}
    </label>
  );
}

const inputStyle = {
  background: "rgba(2,6,16,0.7)",
  border: "1px solid rgba(255,255,255,0.1)",
  borderRadius: 10,
};

function TextInput(props) {
  return (
    <input
      {...props}
      className={`w-full px-3 py-2.5 text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-cyan-500/60 ${props.className || ""}`}
      style={{ ...inputStyle, ...(props.style || {}) }}
    />
  );
}

/** Password-style secret input with show/hide. Value stays in parent state. */
function SecretInput({ value, onChange, placeholder, name }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        type={show ? "text" : "password"}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        name={name}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        className="w-full px-3 py-2.5 pr-10 text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-cyan-500/60"
        style={inputStyle}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-300"
        aria-label={show ? "Hide secret" : "Show secret"}
      >
        {show ? <EyeOff size={15} /> : <Eye size={15} />}
      </button>
    </div>
  );
}

// The ten live checks, in OWASP API Security Top 10 order.
const SHIELD_COVERAGE = [
  { code: "API1", name: "Broken object level authorization", note: "BOLA / IDOR, incl. nested" },
  { code: "API2", name: "Broken authentication", note: "No-auth, invalid and forged tokens" },
  { code: "API3", name: "Mass assignment", note: "Injected privileged fields" },
  { code: "API4", name: "Resource consumption", note: "Rate limits and pagination" },
  { code: "API5", name: "Broken function level authorization", note: "BFLA on admin-only functions" },
  { code: "API6", name: "Money-flow logic", note: "Race / double-spend, amount, idempotency" },
  { code: "API7", name: "Server-side request forgery", note: "Out-of-band and in-band SSRF" },
  { code: "API8", name: "Security misconfiguration", note: "Headers, CORS, debug paths" },
  { code: "API9", name: "Inventory management", note: "Version sprawl and doc drift" },
  { code: "API10", name: "Unsafe third-party consumption", note: "Redirect-follow and reflection" },
];

function EngineNotice() {
  return (
    <section
      aria-label="Scan coverage"
      className="rounded-xl p-4 sm:p-5"
      style={{
        background: "rgba(34,211,238,0.07)",
        border: "1px solid rgba(34,211,238,0.22)",
      }}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2.5 py-0.5 text-xs font-semibold text-cyan-200">
          <Info size={13} />
          Early access
        </span>
        <h2 className="text-sm font-semibold text-white">
          Full OWASP API Security Top 10 coverage
        </h2>
        <span className="text-sm text-cyan-50/70">
          10 live scans, every finding backed by proof.
        </span>
      </div>

      <ul className="mt-4 grid grid-cols-1 gap-x-6 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {SHIELD_COVERAGE.map((item) => (
          <li key={item.code} className="flex items-start gap-2.5">
            <span className="mt-0.5 w-12 flex-shrink-0 rounded-md border border-cyan-400/25 bg-cyan-400/10 py-0.5 text-center font-mono text-[11px] font-semibold text-cyan-200">
              {item.code}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-medium leading-snug text-white">
                {item.name}
              </span>
              <span className="block text-xs leading-snug text-cyan-50/60">
                {item.note}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ── Workflow steps ───────────────────────────────────────────────────────────

const STEPS = [
  { id: "target", label: "Target", icon: Globe },
  { id: "ownership", label: "Ownership", icon: ShieldCheck },
  { id: "accounts", label: "Test accounts", icon: Users },
  { id: "scope", label: "Scope & consent", icon: Lock },
  { id: "run", label: "Run", icon: PlayCircle },
  { id: "report", label: "Report", icon: FileText },
];

function StepRail({ steps, currentIndex, furthestIndex, onJump }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {steps.map((s, i) => {
        const Icon = s.icon;
        const done = i < furthestIndex;
        const active = i === currentIndex;
        const reachable = i <= furthestIndex;
        return (
          <React.Fragment key={s.id}>
            <button
              type="button"
              disabled={!reachable}
              onClick={() => reachable && onJump(i)}
              className="flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors"
              style={{
                background: active
                  ? "rgba(34,211,238,0.14)"
                  : done
                  ? "rgba(16,185,129,0.1)"
                  : "rgba(255,255,255,0.03)",
                border: `1px solid ${
                  active
                    ? "rgba(34,211,238,0.5)"
                    : done
                    ? "rgba(16,185,129,0.35)"
                    : "rgba(255,255,255,0.07)"
                }`,
                color: active ? "#67e8f9" : done ? "#6ee7b7" : "#64748b",
                cursor: reachable ? "pointer" : "not-allowed",
              }}
            >
              {done ? <CheckCircle2 size={13} /> : <Icon size={13} />}
              <span className="hidden sm:inline">{s.label}</span>
            </button>
            {i < steps.length - 1 && (
              <ArrowRight size={12} className="text-slate-700" />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

// ── Main component ───────────────────────────────────────────────────────────

export default function ShieldApp({ user, onLogout }) {
  const [stepIndex, setStepIndex] = useState(0);
  const [furthest, setFurthest] = useState(0);

  // Target
  const [target, setTarget] = useState("");
  const targetInfo = useMemo(() => inspectTarget(target), [target]);
  const [uploadedSpec, setUploadedSpec] = useState(null); // {kind, content, name}

  // Ownership
  const [verifyMethod, setVerifyMethod] = useState("file");
  const [ownershipConfirmed, setOwnershipConfirmed] = useState(false);
  const [challenge, setChallenge] = useState(null);     // server-issued token + instructions
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState("");

  // Test accounts — credentials live ONLY here, never persisted.
  const [accounts, setAccounts] = useState([
    { role: "user-a", label: "User A", authType: "bearer", secret: "" },
    { role: "user-b", label: "User B", authType: "bearer", secret: "" },
  ]);

  // Scope & consent
  const [environment, setEnvironment] = useState("staging");
  const [allowDestructive, setAllowDestructive] = useState(false);
  const [mutationBodiesText, setMutationBodiesText] = useState("");
  const [consent, setConsent] = useState(false);

  // Mass assignment (API3) — M7. Destructive (creates throwaway objects); staging only.
  const [massOps, setMassOps] = useState([
    { collectionPath: "", createBodyText: "", objectTemplate: "", extraFieldsText: "" },
  ]);

  // Money-flow (race / double-spend) — M4a. Staging only; a distinct consent.
  const [moneyFlowConsent, setMoneyFlowConsent] = useState(false);
  const [operations, setOperations] = useState([
    { name: "", method: "POST", path: "", bodyText: "", concurrency: 10, expectedMax: 1, successContains: "" },
  ]);
  // Secondary money-flow checks — M4c.
  const [amountOps, setAmountOps] = useState([
    { name: "", method: "POST", path: "", bodyText: "", amountField: "amount",
      variants: { negative: true, zero: true, huge: true, string: true, precision: true } },
  ]);
  const [idemOps, setIdemOps] = useState([
    { name: "", method: "POST", path: "", bodyText: "", idempotencyHeader: "", idField: "", replays: 3 },
  ]);

  // Broken authentication (API2) — M8. Read-only (safe in any environment).
  const [authEps, setAuthEps] = useState([{ path: "", method: "GET" }]);

  // Unrestricted resource consumption (API4) — M9. Staging only (bursts traffic).
  const [rateOps, setRateOps] = useState([{ path: "", burst: 20 }]);
  const [pageOps, setPageOps] = useState([{ collectionPath: "", limitParam: "limit", hugeValue: 100000 }]);

  // Broken function level authorization (API5) — M10. Read-only safe; write ops gated.
  const [bflaAdminLabel, setBflaAdminLabel] = useState("");   // which account is the admin baseline
  const [bflaIncludeUnauth, setBflaIncludeUnauth] = useState(true);
  const [bflaOps, setBflaOps] = useState([{ method: "GET", path: "", bodyText: "" }]);

  // Server-side request forgery (API7) — M11. Staging only (target emits outbound requests).
  const [ssrfConsent, setSsrfConsent] = useState(false);
  const [ssrfIncludeInband, setSsrfIncludeInband] = useState(true);
  const [ssrfOps, setSsrfOps] = useState([
    { method: "POST", path: "", urlLocation: "body", urlField: "url", bodyText: "" },
  ]);

  // Improper inventory management (API9) — M12. Read-only (safe in any environment).
  const [invVersions, setInvVersions] = useState([{ pathTemplate: "", current: "", known: "" }]);
  const [invEndpoints, setInvEndpoints] = useState([{ documented: "", candidates: "" }]);

  // Unsafe consumption of third-party APIs (API10) — M13. Staging only (target makes outbound calls).
  const [consumeConsent, setConsumeConsent] = useState(false);
  const [consumeRedirect, setConsumeRedirect] = useState(true);
  const [consumeReflection, setConsumeReflection] = useState(true);
  const [consumeOps, setConsumeOps] = useState([
    { method: "POST", path: "", urlLocation: "body", urlField: "url", bodyText: "" },
  ]);

  // Scan state. scanKind tracks which scan is running (config | bola).
  const [scanning, setScanning] = useState(false);
  const [scanKind, setScanKind] = useState(null);
  const [scanError, setScanError] = useState("");
  const [result, setResult] = useState(null);         // M2 — API8 misconfiguration
  const [bolaResult, setBolaResult] = useState(null); // M3a — BOLA/IDOR
  const [moneyResult, setMoneyResult] = useState(null); // M4a — money-flow race
  const [amountResult, setAmountResult] = useState(null); // M4c — amount validation
  const [idemResult, setIdemResult] = useState(null);     // M4c — idempotency replay
  const [massResult, setMassResult] = useState(null);     // M7 — mass assignment
  const [authResult, setAuthResult] = useState(null);     // M8 — broken authentication
  const [resourceResult, setResourceResult] = useState(null); // M9 — resource consumption
  const [bflaResult, setBflaResult] = useState(null);     // M10 — function-level authz
  const [ssrfResult, setSsrfResult] = useState(null);     // M11 — server-side request forgery
  const [inventoryResult, setInventoryResult] = useState(null); // M12 — inventory management
  const [consumeResult, setConsumeResult] = useState(null);     // M13 — unsafe consumption (API10)

  // Vault — saved scan configs (M3c)
  const [vaultEntries, setVaultEntries] = useState([]);
  const [vaultLoading, setVaultLoading] = useState(false);
  const [vaultError, setVaultError] = useState("");
  const [vaultName, setVaultName] = useState("");
  const [vaultRunningId, setVaultRunningId] = useState(null);

  const current = STEPS[stepIndex];

  const runScan = useCallback(async () => {
    setScanning(true);
    setScanKind("config");
    setScanError("");
    setResult(null);
    try {
      const res = await apiFetch("/shield/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target, authorized: consent }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(
          (data && data.detail) || `Scan failed (HTTP ${res.status}).`
        );
      }
      setResult(data);
      setStepIndex(STEPS.length - 1); // jump to report
      setFurthest(STEPS.length - 1);
    } catch (e) {
      setScanError(e.message || "The scan could not be completed.");
    } finally {
      setScanning(false);
      setScanKind(null);
    }
  }, [target, consent]);

  const runBolaScan = useCallback(async () => {
    setScanning(true);
    setScanKind("bola");
    setScanError("");
    setBolaResult(null);
    try {
      const identities = accounts
        .filter((a) => a.secret.trim())
        .map((a) => ({
          label: a.label || a.role,
          auth_type: a.authType || "bearer",
          secret: a.secret.trim(),
        }));
      const reqBody = {
        target,
        authorized: consent,
        identities,
        environment,
        allow_destructive: allowDestructive,
      };
      if (uploadedSpec) {
        reqBody.spec = { kind: uploadedSpec.kind, content: uploadedSpec.content };
      }
      if (allowDestructive && mutationBodiesText.trim()) {
        try {
          reqBody.mutation_bodies = JSON.parse(mutationBodiesText);
        } catch {
          throw new Error(
            'Create bodies must be valid JSON, e.g. {"/api/orders": {"item": "test"}}'
          );
        }
      }
      const res = await apiFetch("/shield/scan/bola", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(reqBody),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(
          (data && data.detail) || `Authorization scan failed (HTTP ${res.status}).`
        );
      }
      setBolaResult(data);
      setStepIndex(STEPS.length - 1);
      setFurthest(STEPS.length - 1);
    } catch (e) {
      setScanError(e.message || "The authorization scan could not be completed.");
    } finally {
      setScanning(false);
      setScanKind(null);
    }
  }, [target, consent, accounts, uploadedSpec, environment, allowDestructive, mutationBodiesText]);

  const runRaceScan = useCallback(async () => {
    setScanning(true);
    setScanKind("race");
    setScanError("");
    setMoneyResult(null);
    try {
      // Money-flow uses a single spender identity: the first account with a secret.
      const spender = accounts.find((a) => a.secret.trim());
      if (!spender) {
        throw new Error("Provide at least one account with credentials to run money-flow tests.");
      }
      const ops = [];
      for (const o of operations) {
        if (!o.path.trim()) continue;
        let body = null;
        if ((o.bodyText || "").trim()) {
          try {
            body = JSON.parse(o.bodyText);
          } catch {
            throw new Error(`Operation "${o.path.trim()}" body must be valid JSON.`);
          }
        }
        const em = Number(o.expectedMax);
        ops.push({
          name: (o.name || "").trim(),
          method: o.method || "POST",
          path: o.path.trim(),
          body,
          concurrency: Number(o.concurrency) || 10,
          expected_max_successes: Number.isFinite(em) ? em : 1,
          success_contains: (o.successContains || "").trim() || null,
        });
      }
      if (ops.length === 0) {
        throw new Error("Add at least one money operation (a request path) to run.");
      }
      const reqBody = {
        target,
        authorized: consent,
        money_flow_consent: moneyFlowConsent,
        environment,
        identity: {
          label: spender.label || spender.role || "spender",
          auth_type: spender.authType || "bearer",
          secret: spender.secret.trim(),
        },
        operations: ops,
      };
      const res = await apiFetch("/shield/scan/race", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(reqBody),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(
          (data && data.detail) || `Money-flow scan failed (HTTP ${res.status}).`
        );
      }
      setMoneyResult(data);
      setStepIndex(STEPS.length - 1);
      setFurthest(STEPS.length - 1);
    } catch (e) {
      setScanError(e.message || "The money-flow scan could not be completed.");
    } finally {
      setScanning(false);
      setScanKind(null);
    }
  }, [target, consent, moneyFlowConsent, environment, accounts, operations]);

  // Shared builder for the two secondary money-flow scans (M4c).
  const runSecondaryScan = useCallback(async (kind, path, buildOperations) => {
    setScanning(true);
    setScanKind(kind);
    setScanError("");
    try {
      const spender = accounts.find((a) => a.secret.trim());
      if (!spender) {
        throw new Error("Provide at least one account with credentials to run money-flow tests.");
      }
      const ops = buildOperations();
      if (ops.length === 0) {
        throw new Error("Add at least one operation (with a request path and a JSON body) to run.");
      }
      const res = await apiFetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target,
          authorized: consent,
          money_flow_consent: moneyFlowConsent,
          environment,
          identity: {
            label: spender.label || spender.role || "spender",
            auth_type: spender.authType || "bearer",
            secret: spender.secret.trim(),
          },
          operations: ops,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error((data && data.detail) || `Scan failed (HTTP ${res.status}).`);
      }
      return data;
    } finally {
      setScanning(false);
      setScanKind(null);
    }
  }, [target, consent, moneyFlowConsent, environment, accounts]);

  const runAmountScan = useCallback(async () => {
    setAmountResult(null);
    try {
      const data = await runSecondaryScan("amount", "/shield/scan/amount", () => {
        const ops = [];
        for (const o of amountOps) {
          if (!o.path.trim()) continue;
          let body;
          try {
            body = JSON.parse(o.bodyText || "");
          } catch {
            throw new Error(`Operation "${o.path.trim()}" needs a valid JSON body with the amount field.`);
          }
          const variants = Object.entries(o.variants || {}).filter(([, on]) => on).map(([k]) => k);
          ops.push({
            name: (o.name || "").trim(), method: o.method || "POST", path: o.path.trim(),
            body, amount_field: (o.amountField || "amount").trim() || "amount",
            variants: variants.length ? variants : null,
          });
        }
        return ops;
      });
      if (data) {
        setAmountResult(data);
        setStepIndex(STEPS.length - 1);
        setFurthest(STEPS.length - 1);
      }
    } catch (e) {
      setScanError(e.message || "The amount scan could not be completed.");
    }
  }, [runSecondaryScan, amountOps]);

  const runIdempotencyScan = useCallback(async () => {
    setIdemResult(null);
    try {
      const data = await runSecondaryScan("idempotency", "/shield/scan/idempotency", () => {
        const ops = [];
        for (const o of idemOps) {
          if (!o.path.trim()) continue;
          let body;
          try {
            body = JSON.parse(o.bodyText || "");
          } catch {
            throw new Error(`Operation "${o.path.trim()}" needs a valid JSON body.`);
          }
          ops.push({
            name: (o.name || "").trim(), method: o.method || "POST", path: o.path.trim(), body,
            idempotency_header: (o.idempotencyHeader || "").trim() || null,
            id_field: (o.idField || "").trim() || null,
            replays: Number(o.replays) || 3,
          });
        }
        return ops;
      });
      if (data) {
        setIdemResult(data);
        setStepIndex(STEPS.length - 1);
        setFurthest(STEPS.length - 1);
      }
    } catch (e) {
      setScanError(e.message || "The idempotency scan could not be completed.");
    }
  }, [runSecondaryScan, idemOps]);

  const runMassAssignScan = useCallback(async () => {
    setScanning(true);
    setScanKind("mass");
    setScanError("");
    setMassResult(null);
    try {
      const spender = accounts.find((a) => a.secret.trim());
      if (!spender) {
        throw new Error("Provide at least one account with credentials to run this scan.");
      }
      const ops = [];
      for (const o of massOps) {
        if (!o.collectionPath.trim()) continue;
        let createBody;
        try {
          createBody = JSON.parse(o.createBodyText || "");
        } catch {
          throw new Error(`Operation "${o.collectionPath.trim()}" needs a valid JSON create body.`);
        }
        const extras = (o.extraFieldsText || "")
          .split(",").map((s) => s.trim()).filter(Boolean).map((name) => ({ name }));
        ops.push({
          name: "",
          collection_path: o.collectionPath.trim(),
          create_body: createBody,
          object_template: (o.objectTemplate || "").trim() || null,
          fields: extras.length ? extras : null,
        });
      }
      if (ops.length === 0) {
        throw new Error("Add at least one create operation (a collection path and a JSON body).");
      }
      const res = await apiFetch("/shield/scan/mass-assignment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target,
          authorized: consent,
          allow_destructive: allowDestructive,
          environment,
          identity: {
            label: spender.label || spender.role || "tester",
            auth_type: spender.authType || "bearer",
            secret: spender.secret.trim(),
          },
          operations: ops,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error((data && data.detail) || `Mass-assignment scan failed (HTTP ${res.status}).`);
      }
      setMassResult(data);
      setStepIndex(STEPS.length - 1);
      setFurthest(STEPS.length - 1);
    } catch (e) {
      setScanError(e.message || "The mass-assignment scan could not be completed.");
    } finally {
      setScanning(false);
      setScanKind(null);
    }
  }, [target, consent, allowDestructive, environment, accounts, massOps]);

  const runAuthScan = useCallback(async () => {
    setScanning(true);
    setScanKind("auth");
    setScanError("");
    setAuthResult(null);
    try {
      const idn = accounts.find((a) => a.secret.trim());
      if (!idn) {
        throw new Error("Provide at least one account with credentials to run this scan.");
      }
      const eps = authEps
        .filter((e) => e.path.trim())
        .map((e) => ({ name: "", method: e.method || "GET", path: e.path.trim() }));
      if (eps.length === 0) {
        throw new Error("Add at least one protected endpoint to test.");
      }
      const res = await apiFetch("/shield/scan/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target,
          authorized: consent,
          environment,
          identity: {
            label: idn.label || idn.role || "tester",
            auth_type: idn.authType || "bearer",
            secret: idn.secret.trim(),
          },
          endpoints: eps,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error((data && data.detail) || `Authentication scan failed (HTTP ${res.status}).`);
      }
      setAuthResult(data);
      setStepIndex(STEPS.length - 1);
      setFurthest(STEPS.length - 1);
    } catch (e) {
      setScanError(e.message || "The authentication scan could not be completed.");
    } finally {
      setScanning(false);
      setScanKind(null);
    }
  }, [target, consent, environment, accounts, authEps]);

  const runResourceScan = useCallback(async () => {
    setScanning(true);
    setScanKind("resource");
    setScanError("");
    setResourceResult(null);
    try {
      const idn = accounts.find((a) => a.secret.trim());
      if (!idn) {
        throw new Error("Provide at least one account with credentials to run this scan.");
      }
      const rate = rateOps
        .filter((o) => o.path.trim())
        .map((o) => ({ name: "", method: "GET", path: o.path.trim(), burst: Number(o.burst) || 20 }));
      const page = pageOps
        .filter((o) => o.collectionPath.trim())
        .map((o) => ({
          name: "", method: "GET", collection_path: o.collectionPath.trim(),
          limit_param: (o.limitParam || "limit").trim() || "limit",
          huge_value: Number(o.hugeValue) || 100000,
        }));
      if (rate.length === 0 && page.length === 0) {
        throw new Error("Add at least one rate-limit endpoint or pagination collection.");
      }
      const res = await apiFetch("/shield/scan/resource", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target,
          authorized: consent,
          environment,
          identity: {
            label: idn.label || idn.role || "tester",
            auth_type: idn.authType || "bearer",
            secret: idn.secret.trim(),
          },
          rate_operations: rate,
          pagination_operations: page,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error((data && data.detail) || `Resource-consumption scan failed (HTTP ${res.status}).`);
      }
      setResourceResult(data);
      setStepIndex(STEPS.length - 1);
      setFurthest(STEPS.length - 1);
    } catch (e) {
      setScanError(e.message || "The resource-consumption scan could not be completed.");
    } finally {
      setScanning(false);
      setScanKind(null);
    }
  }, [target, consent, environment, accounts, rateOps, pageOps]);

  const runBflaScan = useCallback(async () => {
    setScanning(true);
    setScanKind("bfla");
    setScanError("");
    setBflaResult(null);
    try {
      const withSecret = accounts.filter((a) => a.secret.trim());
      const toIdentity = (a) => ({
        label: a.label || a.role || "identity",
        auth_type: a.authType || "bearer",
        secret: a.secret.trim(),
      });
      const adminAcc = withSecret.find((a) => (a.label || a.role) === bflaAdminLabel);
      const admin = adminAcc ? toIdentity(adminAcc) : null;
      const lessers = withSecret
        .filter((a) => (a.label || a.role) !== bflaAdminLabel)
        .map(toIdentity);
      if (lessers.length < 1 && !bflaIncludeUnauth) {
        throw new Error("Add a lesser identity, or enable the unauthenticated probe.");
      }
      const ops = [];
      for (const o of bflaOps) {
        if (!o.path.trim()) continue;
        const method = (o.method || "GET").toUpperCase();
        const op = { name: "", method, path: o.path.trim(), content_type: "application/json" };
        if (!["GET", "HEAD"].includes(method) && (o.bodyText || "").trim()) {
          try {
            op.body = JSON.parse(o.bodyText);
          } catch {
            throw new Error(`Operation "${o.path.trim()}" has an invalid JSON body.`);
          }
        }
        ops.push(op);
      }
      if (ops.length === 0) {
        throw new Error("Add at least one privileged operation (a path).");
      }
      const res = await apiFetch("/shield/scan/bfla", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target,
          authorized: consent,
          environment,
          admin,
          lessers,
          include_unauth: bflaIncludeUnauth,
          allow_destructive: allowDestructive,
          operations: ops,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error((data && data.detail) || `BFLA scan failed (HTTP ${res.status}).`);
      }
      setBflaResult(data);
      setStepIndex(STEPS.length - 1);
      setFurthest(STEPS.length - 1);
    } catch (e) {
      setScanError(e.message || "The BFLA scan could not be completed.");
    } finally {
      setScanning(false);
      setScanKind(null);
    }
  }, [target, consent, environment, accounts, allowDestructive, bflaAdminLabel, bflaIncludeUnauth, bflaOps]);

  const runSsrfScan = useCallback(async () => {
    setScanning(true);
    setScanKind("ssrf");
    setScanError("");
    setSsrfResult(null);
    try {
      if (environment === "production") {
        throw new Error("SSRF tests are staging-only. Switch the environment to staging.");
      }
      const idn = accounts.find((a) => a.secret.trim());
      const identity = idn
        ? { label: idn.label || idn.role || "tester", auth_type: idn.authType || "bearer", secret: idn.secret.trim() }
        : null;
      const ops = [];
      for (const o of ssrfOps) {
        if (!o.path.trim()) continue;
        const op = {
          name: "",
          method: (o.method || "POST").toUpperCase(),
          path: o.path.trim(),
          url_location: o.urlLocation || "body",
          url_field: (o.urlField || "url").trim() || "url",
          content_type: "application/json",
        };
        if (o.urlLocation === "body" && (o.bodyText || "").trim()) {
          try {
            op.body = JSON.parse(o.bodyText);
          } catch {
            throw new Error(`Operation "${o.path.trim()}" has an invalid JSON body.`);
          }
        }
        ops.push(op);
      }
      if (ops.length === 0) {
        throw new Error("Add at least one URL-accepting operation (a path).");
      }
      const res = await apiFetch("/shield/scan/ssrf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target,
          authorized: consent,
          ssrf_consent: ssrfConsent,
          environment,
          identity,
          include_inband: ssrfIncludeInband,
          operations: ops,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error((data && data.detail) || `SSRF scan failed (HTTP ${res.status}).`);
      }
      setSsrfResult(data);
      setStepIndex(STEPS.length - 1);
      setFurthest(STEPS.length - 1);
    } catch (e) {
      setScanError(e.message || "The SSRF scan could not be completed.");
    } finally {
      setScanning(false);
      setScanKind(null);
    }
  }, [target, consent, environment, accounts, ssrfConsent, ssrfIncludeInband, ssrfOps]);

  const runInventoryScan = useCallback(async () => {
    setScanning(true);
    setScanKind("inventory");
    setScanError("");
    setInventoryResult(null);
    try {
      const splitList = (s) =>
        (s || "").split(/[\n,]/).map((x) => x.trim()).filter(Boolean);
      const versions = invVersions
        .filter((v) => v.pathTemplate.trim() && v.current.trim())
        .map((v) => ({
          name: "", path_template: v.pathTemplate.trim(), current: v.current.trim(),
          known: splitList(v.known),
        }));
      const endpoints = invEndpoints
        .filter((e) => e.documented.trim() || e.candidates.trim())
        .map((e) => ({ name: "", documented: splitList(e.documented), candidates: splitList(e.candidates) }));
      if (versions.length === 0 && endpoints.length === 0) {
        throw new Error("Add a version inventory (template + current) or an endpoint inventory.");
      }
      const idn = accounts.find((a) => a.secret.trim());
      const identity = idn
        ? { label: idn.label || idn.role || "tester", auth_type: idn.authType || "bearer", secret: idn.secret.trim() }
        : null;
      const res = await apiFetch("/shield/scan/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target,
          authorized: consent,
          environment,
          identity,
          version_inventories: versions,
          endpoint_inventories: endpoints,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error((data && data.detail) || `Inventory scan failed (HTTP ${res.status}).`);
      }
      setInventoryResult(data);
      setStepIndex(STEPS.length - 1);
      setFurthest(STEPS.length - 1);
    } catch (e) {
      setScanError(e.message || "The inventory scan could not be completed.");
    } finally {
      setScanning(false);
      setScanKind(null);
    }
  }, [target, consent, environment, accounts, invVersions, invEndpoints]);

  const runConsumeScan = useCallback(async () => {
    setScanning(true);
    setScanKind("consume");
    setScanError("");
    setConsumeResult(null);
    try {
      if (environment === "production") {
        throw new Error("Unsafe-consumption tests are staging-only. Switch the environment to staging.");
      }
      const idn = accounts.find((a) => a.secret.trim());
      const identity = idn
        ? { label: idn.label || idn.role || "tester", auth_type: idn.authType || "bearer", secret: idn.secret.trim() }
        : null;
      const ops = [];
      for (const o of consumeOps) {
        if (!o.path.trim()) continue;
        const op = {
          name: "",
          method: (o.method || "POST").toUpperCase(),
          path: o.path.trim(),
          url_location: o.urlLocation || "body",
          url_field: (o.urlField || "url").trim() || "url",
          content_type: "application/json",
        };
        if (o.urlLocation === "body" && (o.bodyText || "").trim()) {
          try {
            op.body = JSON.parse(o.bodyText);
          } catch {
            throw new Error(`Operation "${o.path.trim()}" has an invalid JSON body.`);
          }
        }
        ops.push(op);
      }
      if (ops.length === 0) {
        throw new Error("Add at least one URL-ingesting operation (a path).");
      }
      const res = await apiFetch("/shield/scan/consume", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target,
          authorized: consent,
          consume_consent: consumeConsent,
          environment,
          identity,
          include_redirect: consumeRedirect,
          include_reflection: consumeReflection,
          operations: ops,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error((data && data.detail) || `Unsafe-consumption scan failed (HTTP ${res.status}).`);
      }
      setConsumeResult(data);
      setStepIndex(STEPS.length - 1);
      setFurthest(STEPS.length - 1);
    } catch (e) {
      setScanError(e.message || "The unsafe-consumption scan could not be completed.");
    } finally {
      setScanning(false);
      setScanKind(null);
    }
  }, [target, consent, environment, accounts, consumeConsent, consumeRedirect, consumeReflection, consumeOps]);

  // Read an uploaded OpenAPI / Postman / HAR file and detect its kind.
  const onSpecFile = useCallback(async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const content = await file.text();
      let kind = "openapi";
      if (file.name.toLowerCase().endsWith(".har")) {
        kind = "har";
      } else {
        try {
          const j = JSON.parse(content);
          if (j && j.log && j.log.entries) kind = "har";
          else if (j && j.info && j.item) kind = "postman";
          else kind = "openapi";
        } catch {
          kind = "openapi"; // likely YAML OpenAPI
        }
      }
      setUploadedSpec({ kind, content, name: file.name });
    } catch {
      setUploadedSpec(null);
    }
  }, []);

  // ── Vault (saved scans) ──────────────────────────────────────────────────
  const loadVault = useCallback(async () => {
    setVaultLoading(true);
    setVaultError("");
    try {
      const res = await apiFetch("/shield/vault");
      const data = await res.json().catch(() => []);
      if (!res.ok) throw new Error((data && data.detail) || "Could not load saved scans.");
      setVaultEntries(Array.isArray(data) ? data : []);
    } catch (e) {
      setVaultError(e.message || "Could not load saved scans.");
    } finally {
      setVaultLoading(false);
    }
  }, []);

  const saveVault = useCallback(async () => {
    setVaultError("");
    try {
      const identities = accounts
        .filter((a) => a.secret.trim())
        .map((a) => ({ label: a.label || a.role, auth_type: a.authType || "bearer", secret: a.secret.trim() }));
      const res = await apiFetch("/shield/vault", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: vaultName.trim(),
          target,
          identities,
          settings: { enumerate_ids: true, max_ids: 5 },
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error((data && data.detail) || "Could not save this config.");
      setVaultName("");
      loadVault();
    } catch (e) {
      setVaultError(e.message || "Could not save this config.");
    }
  }, [accounts, vaultName, target, loadVault]);

  const deleteVaultEntry = useCallback(async (id) => {
    try {
      await apiFetch(`/shield/vault/${id}`, { method: "DELETE" });
      loadVault();
    } catch {
      /* best-effort */
    }
  }, [loadVault]);

  const runVaultScan = useCallback(async (id) => {
    setVaultRunningId(id);
    setScanError("");
    setBolaResult(null);
    try {
      const res = await apiFetch(`/shield/vault/${id}/scan`, { method: "POST" });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error((data && data.detail) || `Saved scan failed (HTTP ${res.status}).`);
      setBolaResult(data);
      setStepIndex(STEPS.length - 1);
      setFurthest(STEPS.length - 1);
    } catch (e) {
      setScanError(e.message || "The saved scan could not be run.");
    } finally {
      setVaultRunningId(null);
    }
  }, []);

  // Load saved scans when the Run step opens.
  useEffect(() => {
    if (current.id === "run") loadVault();
  }, [current.id, loadVault]);

  // Ownership verification (M3a) — a changed target invalidates any prior proof.
  useEffect(() => {
    setOwnershipConfirmed(false);
    setChallenge(null);
    setVerifyError("");
  }, [target]);

  const loadChallenge = useCallback(async () => {
    setVerifyError("");
    try {
      const res = await apiFetch("/shield/ownership/challenge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error((data && data.detail) || `Could not issue a token (HTTP ${res.status}).`);
      setChallenge(data);
    } catch (e) {
      setVerifyError(e.message || "Could not issue the verification token.");
    }
  }, [target]);

  const verifyOwnership = useCallback(async () => {
    setVerifying(true);
    setVerifyError("");
    try {
      const res = await apiFetch("/shield/ownership/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error((data && data.detail) || `Verification failed (HTTP ${res.status}).`);
      if (data.verified) {
        setOwnershipConfirmed(true);
      } else {
        setOwnershipConfirmed(false);
        setVerifyError("Not verified yet — the token wasn't found via file or DNS. Publish it, then try again.");
      }
    } catch (e) {
      setOwnershipConfirmed(false);
      setVerifyError(e.message || "Verification failed.");
    } finally {
      setVerifying(false);
    }
  }, [target]);

  // Auto-issue a token when the user reaches Ownership with a valid target.
  useEffect(() => {
    if (current.id === "ownership" && targetInfo.ok && !challenge) {
      loadChallenge();
    }
  }, [current.id, targetInfo.ok, challenge, loadChallenge]);

  const goTo = useCallback((i) => {
    setStepIndex(i);
    setFurthest((f) => Math.max(f, i));
  }, []);

  const advance = useCallback(() => {
    goTo(Math.min(stepIndex + 1, STEPS.length - 1));
  }, [goTo, stepIndex]);

  // Per-step gate: may the user proceed?
  const canAdvance = useMemo(() => {
    switch (current.id) {
      case "target":
        return targetInfo.ok;
      case "ownership":
        return ownershipConfirmed;
      case "accounts":
        // At least two accounts, each with a non-empty secret.
        return (
          accounts.length >= 2 &&
          accounts.filter((a) => a.secret.trim().length > 0).length >= 2
        );
      case "scope":
        return consent;
      default:
        return true;
    }
  }, [current.id, targetInfo.ok, ownershipConfirmed, accounts, consent]);

  // Defensive auth guard (route is already gated upstream).
  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-400">
        <div className="text-center">
          <ShieldAlert size={28} className="mx-auto mb-3 text-slate-600" />
          Please sign in to use Flasqo Shield.
        </div>
      </div>
    );
  }

  const addAccount = () =>
    setAccounts((a) => [
      ...a,
      { role: `role-${a.length + 1}`, label: `Role ${a.length + 1}`, secret: "" },
    ]);

  const removeAccount = (idx) =>
    setAccounts((a) => (a.length <= 2 ? a : a.filter((_, i) => i !== idx)));

  const updateAccount = (idx, patch) =>
    setAccounts((a) => a.map((acc, i) => (i === idx ? { ...acc, ...patch } : acc)));

  const addOperation = () =>
    setOperations((ops) => [
      ...ops,
      { name: "", method: "POST", path: "", bodyText: "", concurrency: 10, expectedMax: 1, successContains: "" },
    ]);

  const removeOperation = (idx) =>
    setOperations((ops) => (ops.length <= 1 ? ops : ops.filter((_, i) => i !== idx)));

  const updateOperation = (idx, patch) =>
    setOperations((ops) => ops.map((op, i) => (i === idx ? { ...op, ...patch } : op)));

  const addAmountOp = () =>
    setAmountOps((o) => [...o, { name: "", method: "POST", path: "", bodyText: "", amountField: "amount",
      variants: { negative: true, zero: true, huge: true, string: true, precision: true } }]);
  const removeAmountOp = (idx) =>
    setAmountOps((o) => (o.length <= 1 ? o : o.filter((_, i) => i !== idx)));
  const updateAmountOp = (idx, patch) =>
    setAmountOps((o) => o.map((op, i) => (i === idx ? { ...op, ...patch } : op)));

  const addIdemOp = () =>
    setIdemOps((o) => [...o, { name: "", method: "POST", path: "", bodyText: "",
      idempotencyHeader: "", idField: "", replays: 3 }]);
  const removeIdemOp = (idx) =>
    setIdemOps((o) => (o.length <= 1 ? o : o.filter((_, i) => i !== idx)));
  const updateIdemOp = (idx, patch) =>
    setIdemOps((o) => o.map((op, i) => (i === idx ? { ...op, ...patch } : op)));

  const addMassOp = () =>
    setMassOps((o) => [...o, { collectionPath: "", createBodyText: "", objectTemplate: "", extraFieldsText: "" }]);
  const removeMassOp = (idx) =>
    setMassOps((o) => (o.length <= 1 ? o : o.filter((_, i) => i !== idx)));
  const updateMassOp = (idx, patch) =>
    setMassOps((o) => o.map((op, i) => (i === idx ? { ...op, ...patch } : op)));

  const addAuthEp = () => setAuthEps((o) => [...o, { path: "", method: "GET" }]);
  const removeAuthEp = (idx) =>
    setAuthEps((o) => (o.length <= 1 ? o : o.filter((_, i) => i !== idx)));
  const updateAuthEp = (idx, patch) =>
    setAuthEps((o) => o.map((ep, i) => (i === idx ? { ...ep, ...patch } : ep)));

  const addRateOp = () => setRateOps((o) => [...o, { path: "", burst: 20 }]);
  const removeRateOp = (idx) =>
    setRateOps((o) => (o.length <= 1 ? o : o.filter((_, i) => i !== idx)));
  const updateRateOp = (idx, patch) =>
    setRateOps((o) => o.map((op, i) => (i === idx ? { ...op, ...patch } : op)));
  const addPageOp = () =>
    setPageOps((o) => [...o, { collectionPath: "", limitParam: "limit", hugeValue: 100000 }]);
  const removePageOp = (idx) =>
    setPageOps((o) => (o.length <= 1 ? o : o.filter((_, i) => i !== idx)));
  const updatePageOp = (idx, patch) =>
    setPageOps((o) => o.map((op, i) => (i === idx ? { ...op, ...patch } : op)));

  const addBflaOp = () => setBflaOps((o) => [...o, { method: "GET", path: "", bodyText: "" }]);
  const removeBflaOp = (idx) =>
    setBflaOps((o) => (o.length <= 1 ? o : o.filter((_, i) => i !== idx)));
  const updateBflaOp = (idx, patch) =>
    setBflaOps((o) => o.map((op, i) => (i === idx ? { ...op, ...patch } : op)));

  const addSsrfOp = () =>
    setSsrfOps((o) => [...o, { method: "POST", path: "", urlLocation: "body", urlField: "url", bodyText: "" }]);
  const removeSsrfOp = (idx) =>
    setSsrfOps((o) => (o.length <= 1 ? o : o.filter((_, i) => i !== idx)));
  const updateSsrfOp = (idx, patch) =>
    setSsrfOps((o) => o.map((op, i) => (i === idx ? { ...op, ...patch } : op)));

  const addInvVersion = () => setInvVersions((o) => [...o, { pathTemplate: "", current: "", known: "" }]);
  const removeInvVersion = (idx) =>
    setInvVersions((o) => (o.length <= 1 ? o : o.filter((_, i) => i !== idx)));
  const updateInvVersion = (idx, patch) =>
    setInvVersions((o) => o.map((v, i) => (i === idx ? { ...v, ...patch } : v)));
  const addInvEndpoint = () => setInvEndpoints((o) => [...o, { documented: "", candidates: "" }]);
  const removeInvEndpoint = (idx) =>
    setInvEndpoints((o) => (o.length <= 1 ? o : o.filter((_, i) => i !== idx)));
  const updateInvEndpoint = (idx, patch) =>
    setInvEndpoints((o) => o.map((e, i) => (i === idx ? { ...e, ...patch } : e)));

  const addConsumeOp = () =>
    setConsumeOps((o) => [...o, { method: "POST", path: "", urlLocation: "body", urlField: "url", bodyText: "" }]);
  const removeConsumeOp = (idx) =>
    setConsumeOps((o) => (o.length <= 1 ? o : o.filter((_, i) => i !== idx)));
  const updateConsumeOp = (idx, patch) =>
    setConsumeOps((o) => o.map((op, i) => (i === idx ? { ...op, ...patch } : op)));

  return (
    <ModuleLayout
      title="Flasqo Shield"
      subtitle="API security tester"
      user={user}
      onLogout={onLogout}
      headerControls={
        <>
        <span className="hidden flex-shrink-0 rounded-md border border-blue-400/30 bg-blue-500/10 px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider text-blue-300 sm:inline">
          Preview
        </span>
        </>
      }
      className="text-slate-200"
    >
      <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6">
        <div className="mb-4">
          <EngineNotice />
        </div>

        <div className="mb-4">
          <StepRail
            steps={STEPS}
            currentIndex={stepIndex}
            furthestIndex={furthest}
            onJump={goTo}
          />
        </div>

        {/* Step body */}
        {current.id === "target" && (
          <SectionCard>
            <h2 className="mb-1 text-lg font-bold text-white">Target API</h2>
            <p className="mb-5 text-sm text-slate-400">
              Point Shield at the API you own. Staging is strongly recommended.
            </p>
            <div className="max-w-xl space-y-4">
              <Field
                label="Base URL"
                hint="Only http(s) is accepted. Internal/private hosts are flagged."
              >
                <TextInput
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                  placeholder="https://staging.api.example.com"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                />
              </Field>
              {target && !targetInfo.ok && targetInfo.reason && (
                <div className="flex items-center gap-2 text-xs text-red-400">
                  <AlertTriangle size={13} /> {targetInfo.reason}
                </div>
              )}
              {targetInfo.ok && targetInfo.isPrivate && (
                <div className="flex items-center gap-2 text-xs text-yellow-400">
                  <AlertTriangle size={13} /> This looks like a private/internal
                  host. A hosted runner cannot reach it — a self-hosted runner
                  will be required.
                </div>
              )}
              <Field
                label="API definition (optional)"
                hint="OpenAPI / Swagger, Postman collection, or HAR. Used to find object endpoints when no spec is auto-discovered."
              >
                {!uploadedSpec ? (
                  <label
                    className="flex cursor-pointer items-center gap-2 rounded-lg px-4 py-2.5 text-sm text-slate-300 transition-colors hover:text-white"
                    style={{ background: "rgba(2,6,16,0.6)", border: "1px dashed rgba(255,255,255,0.18)" }}
                  >
                    <FileSearch size={15} className="text-cyan-300" />
                    Attach OpenAPI / Postman / HAR…
                    <input
                      type="file"
                      accept=".json,.yaml,.yml,.har,application/json,text/yaml"
                      onChange={onSpecFile}
                      className="hidden"
                    />
                  </label>
                ) : (
                  <div className="flex items-center justify-between gap-3 rounded-lg px-4 py-2.5 text-sm"
                       style={{ background: "rgba(34,211,238,0.07)", border: "1px solid rgba(34,211,238,0.3)" }}>
                    <span className="flex items-center gap-2 truncate text-cyan-100">
                      <CheckCircle2 size={14} className="flex-shrink-0 text-emerald-400" />
                      <span className="truncate">{uploadedSpec.name}</span>
                      <span className="rounded px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-cyan-300"
                            style={{ background: "rgba(34,211,238,0.12)" }}>{uploadedSpec.kind}</span>
                    </span>
                    <button type="button" onClick={() => setUploadedSpec(null)}
                            className="flex-shrink-0 text-slate-500 hover:text-red-400" aria-label="Remove file">
                      <Trash2 size={15} />
                    </button>
                  </div>
                )}
              </Field>
            </div>
          </SectionCard>
        )}

        {current.id === "ownership" && (
          <SectionCard>
            <h2 className="mb-1 text-lg font-bold text-white">
              Verify you own this target
            </h2>
            <p className="mb-5 text-sm text-slate-400">
              Shield only scans targets you control. Scanning a system without
              authorization is an offence. The server will enforce this before
              any scan runs.
            </p>
            <div className="mb-5 flex gap-2">
              {[
                { id: "dns", label: "DNS TXT record" },
                { id: "file", label: "File on domain" },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setVerifyMethod(m.id)}
                  className="rounded-lg px-4 py-2 text-sm font-medium transition-colors"
                  style={{
                    background:
                      verifyMethod === m.id
                        ? "rgba(34,211,238,0.12)"
                        : "rgba(255,255,255,0.03)",
                    border: `1px solid ${
                      verifyMethod === m.id
                        ? "rgba(34,211,238,0.4)"
                        : "rgba(255,255,255,0.08)"
                    }`,
                    color: verifyMethod === m.id ? "#67e8f9" : "#94a3b8",
                  }}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <div
              className="mb-5 space-y-1 rounded-xl p-4 font-mono text-xs text-slate-300"
              style={{ background: "rgba(2,6,16,0.7)", border: "1px solid rgba(255,255,255,0.08)" }}
            >
              {!challenge ? (
                <span className="text-slate-500">Issuing your verification token…</span>
              ) : verifyMethod === "dns" ? (
                <>
                  <div className="text-slate-500">Add this DNS TXT record:</div>
                  <div className="text-cyan-300 break-all">{challenge.dns.name}</div>
                  <div className="break-all">{challenge.dns.record}</div>
                </>
              ) : (
                <>
                  <div className="text-slate-500">Publish this file:</div>
                  <div className="text-cyan-300 break-all">{challenge.file.example_url}</div>
                  <div className="break-all">contents: {challenge.file.content}</div>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={verifyOwnership}
                disabled={verifying || !challenge}
                className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold text-slate-950 transition-opacity disabled:opacity-40"
                style={{ background: "linear-gradient(90deg,#22d3ee,#2dd4bf)" }}
              >
                {verifying ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-900/40 border-t-slate-900" aria-hidden="true" />
                    Verifying…
                  </>
                ) : (
                  "Verify ownership"
                )}
              </button>
              {ownershipConfirmed && (
                <span className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-400">
                  <CheckCircle2 size={15} /> Verified
                </span>
              )}
            </div>

            {verifyError && (
              <div
                className="mt-3 flex items-start gap-2 rounded-lg p-3 text-xs text-red-300"
                style={{ background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.25)" }}
              >
                <AlertTriangle size={14} className="mt-0.5 flex-shrink-0" />
                <span>{verifyError}</span>
              </div>
            )}
          </SectionCard>
        )}

        {current.id === "accounts" && (
          <SectionCard>
            <h2 className="mb-1 text-lg font-bold text-white">Test accounts</h2>
            <p className="mb-2 text-sm text-slate-400">
              Authorization bugs can only be proven with more than one identity.
              Provide at least two accounts, ideally across roles.
            </p>
            <div
              className="mb-5 flex items-start gap-2 rounded-lg p-3 text-[11px]"
              style={{ background: "rgba(16,185,129,0.07)", border: "1px solid rgba(16,185,129,0.2)" }}
            >
              <Lock size={13} className="mt-0.5 flex-shrink-0 text-emerald-400" />
              <span className="text-emerald-100/80">
                Secrets stay in this browser tab only. They are never saved to
                local storage or logged. In the full build they are sent once to
                an encrypted vault and cleared from memory.
              </span>
            </div>
            <div className="space-y-3">
              {accounts.map((acc, i) => (
                <div
                  key={i}
                  className="grid grid-cols-1 gap-3 rounded-xl p-3 sm:grid-cols-[150px_120px_1fr_auto]"
                  style={{ background: "rgba(2,6,16,0.5)", border: "1px solid rgba(255,255,255,0.06)" }}
                >
                  <TextInput
                    value={acc.label}
                    onChange={(e) => updateAccount(i, { label: e.target.value })}
                    placeholder="Role label"
                    autoComplete="off"
                  />
                  <select
                    value={acc.authType || "bearer"}
                    onChange={(e) => updateAccount(i, { authType: e.target.value })}
                    className="rounded-lg px-2 py-2 text-sm text-slate-200"
                    style={{ background: "rgba(2,6,16,0.6)", border: "1px solid rgba(255,255,255,0.1)" }}
                    aria-label="Auth type"
                  >
                    <option value="bearer">Bearer</option>
                    <option value="api_key">API key</option>
                    <option value="basic">Basic</option>
                  </select>
                  <SecretInput
                    value={acc.secret}
                    onChange={(e) => updateAccount(i, { secret: e.target.value })}
                    placeholder="Bearer token / API key / password"
                    name={`shield-secret-${i}`}
                  />
                  <button
                    type="button"
                    onClick={() => removeAccount(i)}
                    disabled={accounts.length <= 2}
                    className="flex items-center justify-center rounded-lg px-3 text-slate-500 hover:text-red-400 disabled:opacity-30"
                    aria-label="Remove account"
                    title={accounts.length <= 2 ? "At least two accounts required" : "Remove"}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={addAccount}
              className="mt-4 inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-cyan-300 hover:text-cyan-200"
              style={{ border: "1px solid rgba(34,211,238,0.3)" }}
            >
              <Plus size={15} /> Add another role
            </button>
          </SectionCard>
        )}

        {current.id === "scope" && (
          <SectionCard>
            <h2 className="mb-1 text-lg font-bold text-white">Scope & consent</h2>
            <p className="mb-5 text-sm text-slate-400">
              Confirm what Shield may do against this target.
            </p>
            <div className="mb-5 max-w-sm">
              <Field label="Environment">
                <div className="flex gap-2">
                  {["staging", "production"].map((env) => (
                    <button
                      key={env}
                      type="button"
                      onClick={() => {
                        setEnvironment(env);
                        if (env === "production") {
                          setAllowDestructive(false);
                          setMoneyFlowConsent(false);
                        }
                      }}
                      className="flex-1 rounded-lg px-4 py-2 text-sm font-medium capitalize transition-colors"
                      style={{
                        background:
                          environment === env
                            ? "rgba(34,211,238,0.12)"
                            : "rgba(255,255,255,0.03)",
                        border: `1px solid ${
                          environment === env
                            ? "rgba(34,211,238,0.4)"
                            : "rgba(255,255,255,0.08)"
                        }`,
                        color: environment === env ? "#67e8f9" : "#94a3b8",
                      }}
                    >
                      {env}
                    </button>
                  ))}
                </div>
              </Field>
            </div>

            <label
              className="mb-4 flex cursor-pointer items-start gap-2.5 rounded-lg p-3 text-sm"
              style={{
                background: allowDestructive ? "rgba(239,68,68,0.07)" : "rgba(255,255,255,0.02)",
                border: `1px solid ${allowDestructive ? "rgba(239,68,68,0.25)" : "rgba(255,255,255,0.06)"}`,
                opacity: environment === "production" ? 0.5 : 1,
              }}
            >
              <input
                type="checkbox"
                checked={allowDestructive}
                disabled={environment === "production"}
                onChange={(e) => setAllowDestructive(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-red-500"
              />
              <span className="text-slate-300">
                Allow destructive tests (write/delete BOLA).
                <span className="block text-[11px] text-slate-500">
                  Off by default. Disabled entirely on production targets. Write
                  tests create a throwaway object, try to mutate it as another
                  user, then delete it — only objects the scan creates are touched.
                </span>
              </span>
            </label>

            {allowDestructive && environment !== "production" && (
              <div className="mb-4">
                <label className="mb-1 block text-xs font-medium text-slate-400">
                  Create bodies for write tests (JSON, keyed by collection path)
                </label>
                <textarea
                  value={mutationBodiesText}
                  onChange={(e) => setMutationBodiesText(e.target.value)}
                  rows={4}
                  spellCheck={false}
                  placeholder={'{\n  "/api/orders": { "item": "test", "amount": 1 },\n  "/accounts/{accountId}/cards": { "pan": "4111111111111111" }\n}'}
                  className="w-full rounded-lg px-3 py-2 font-mono text-xs text-slate-200"
                  style={{ background: "rgba(2,6,16,0.6)", border: "1px solid rgba(255,255,255,0.1)" }}
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Needed to run write/delete BOLA: the sample body used to create
                  the throwaway object. Without it, only read-side tests run. For a
                  nested resource, key the body by its templated collection path
                  (e.g. <span className="font-mono">/accounts/{"{accountId}"}/cards</span>).
                </p>

                {/* Mass assignment (API3) — M7. Destructive (creates throwaway objects). */}
                <div className="mt-4 rounded-lg p-3"
                     style={{ background: "rgba(0,0,0,0.2)", border: "1px solid rgba(255,255,255,0.08)" }}>
                  <div className="mb-2">
                    <div className="text-[12px] font-bold text-slate-200">Mass assignment (API3)</div>
                    <div className="text-[11px] text-slate-500">
                      Creates a throwaway object with sensitive fields injected
                      (isAdmin, role, balance…) and checks whether the server bound
                      them. Each object is deleted after.
                    </div>
                  </div>
                  <div className="space-y-3">
                    {massOps.map((op, i) => (
                      <MassAssignOpRow
                        key={i}
                        op={op}
                        index={i}
                        onChange={(patch) => updateMassOp(i, patch)}
                        onRemove={() => removeMassOp(i)}
                        canRemove={massOps.length > 1}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={addMassOp}
                    className="mt-3 inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white"
                    style={{ border: "1px solid rgba(255,255,255,0.15)" }}
                  >
                    <Plus size={13} /> Add create endpoint
                  </button>
                </div>
              </div>
            )}

            {/* Broken authentication (API2) — M8. Read-only; safe in any environment. */}
            <div
              className="mb-4 rounded-lg p-3"
              style={{ background: "rgba(16,185,129,0.05)", border: "1px solid rgba(16,185,129,0.2)" }}
            >
              <div className="mb-2 flex items-center gap-2">
                <Lock size={14} className="text-emerald-300" />
                <div>
                  <div className="text-[12px] font-bold text-slate-200">Broken authentication (API2)</div>
                  <div className="text-[11px] text-slate-500">
                    Read-only. For each protected endpoint, establishes an authenticated
                    baseline, then checks whether the server accepts no credential, an
                    invalid token, or (for JWTs) an alg:none / stripped / tampered signature.
                    Uses the first account's credentials.
                  </div>
                </div>
              </div>
              <div className="space-y-3">
                {authEps.map((ep, i) => (
                  <AuthEpRow
                    key={i}
                    ep={ep}
                    index={i}
                    onChange={(patch) => updateAuthEp(i, patch)}
                    onRemove={() => removeAuthEp(i)}
                    canRemove={authEps.length > 1}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={addAuthEp}
                className="mt-3 inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white"
                style={{ border: "1px solid rgba(255,255,255,0.15)" }}
              >
                <Plus size={13} /> Add protected endpoint
              </button>
            </div>

            {/* Broken function level authorization (API5) — M10. Read-only safe; write ops gated. */}
            <div
              className="mb-4 rounded-lg p-3"
              style={{ background: "rgba(99,102,241,0.05)", border: "1px solid rgba(99,102,241,0.22)" }}
            >
              <div className="mb-2 flex items-center gap-2">
                <UserCog size={14} className="text-indigo-300" />
                <div>
                  <div className="text-[12px] font-bold text-slate-200">Function-level authz (API5)</div>
                  <div className="text-[11px] text-slate-500">
                    Checks whether a lesser identity (and, optionally, an anonymous caller)
                    can invoke admin-only functions. Pick which account is the admin
                    baseline; every other account with a secret is treated as a lesser
                    identity. GET/HEAD ops are read-only; write methods run only with
                    destructive tests enabled on a non-production target.
                  </div>
                </div>
              </div>

              <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-[11px] text-slate-500">Admin baseline account (optional)</span>
                  <select
                    value={bflaAdminLabel}
                    onChange={(e) => setBflaAdminLabel(e.target.value)}
                    className="w-full rounded-lg px-2 py-2 text-sm text-slate-200"
                    style={{ background: "rgba(2,6,16,0.6)", border: "1px solid rgba(255,255,255,0.1)" }}
                  >
                    <option value="">None</option>
                    {accounts.filter((a) => a.secret.trim()).map((a, i) => (
                      <option key={i} value={a.label || a.role}>{a.label || a.role}</option>
                    ))}
                  </select>
                </label>
                <label className="flex items-end gap-2 pb-2 text-sm text-slate-300">
                  <input
                    type="checkbox"
                    checked={bflaIncludeUnauth}
                    onChange={(e) => setBflaIncludeUnauth(e.target.checked)}
                    className="h-4 w-4 accent-indigo-500"
                  />
                  <span>Also probe unauthenticated</span>
                </label>
              </div>

              <div className="space-y-3">
                {bflaOps.map((op, i) => (
                  <BflaOpRow
                    key={i}
                    op={op}
                    index={i}
                    allowDestructive={allowDestructive && environment !== "production"}
                    onChange={(patch) => updateBflaOp(i, patch)}
                    onRemove={() => removeBflaOp(i)}
                    canRemove={bflaOps.length > 1}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={addBflaOp}
                className="mt-3 inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white"
                style={{ border: "1px solid rgba(255,255,255,0.15)" }}
              >
                <Plus size={13} /> Add privileged operation
              </button>
            </div>

            {/* Improper inventory management (API9) — M12. Read-only; safe in any environment. */}
            <div
              className="mb-4 rounded-lg p-3"
              style={{ background: "rgba(45,212,191,0.05)", border: "1px solid rgba(45,212,191,0.22)" }}
            >
              <div className="mb-2 flex items-center gap-2">
                <Boxes size={14} className="text-teal-300" />
                <div>
                  <div className="text-[12px] font-bold text-slate-200">API inventory (API9)</div>
                  <div className="text-[11px] text-slate-500">
                    Read-only. Finds deprecated or undocumented API versions still
                    reachable, and endpoints that answer but appear in no spec
                    (shadow/zombie routes). A control probe suppresses servers that
                    answer every path.
                  </div>
                </div>
              </div>

              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                API versions
              </div>
              <div className="space-y-3">
                {invVersions.map((v, i) => (
                  <InvVersionRow
                    key={i}
                    row={v}
                    index={i}
                    onChange={(patch) => updateInvVersion(i, patch)}
                    onRemove={() => removeInvVersion(i)}
                    canRemove={invVersions.length > 1}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={addInvVersion}
                className="mt-2 inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white"
                style={{ border: "1px solid rgba(255,255,255,0.15)" }}
              >
                <Plus size={13} /> Add version inventory
              </button>

              <div className="mb-1 mt-4 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Documented vs. reachable endpoints
              </div>
              <div className="space-y-3">
                {invEndpoints.map((e, i) => (
                  <InvEndpointRow
                    key={i}
                    row={e}
                    index={i}
                    onChange={(patch) => updateInvEndpoint(i, patch)}
                    onRemove={() => removeInvEndpoint(i)}
                    canRemove={invEndpoints.length > 1}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={addInvEndpoint}
                className="mt-2 inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white"
                style={{ border: "1px solid rgba(255,255,255,0.15)" }}
              >
                <Plus size={13} /> Add endpoint inventory
              </button>
            </div>

            {/* Unrestricted resource consumption (API4) — M9. Staging only (bursts traffic). */}
            {environment !== "production" && (
              <div
                className="mb-4 rounded-lg p-3"
                style={{ background: "rgba(249,115,22,0.05)", border: "1px solid rgba(249,115,22,0.22)" }}
              >
                <div className="mb-2 flex items-center gap-2">
                  <Gauge size={14} className="text-orange-300" />
                  <div>
                    <div className="text-[12px] font-bold text-slate-200">Resource consumption (API4)</div>
                    <div className="text-[11px] text-slate-500">
                      Staging only. Fires a small, capped burst to check for missing rate
                      limiting, and requests a huge page size to check for a missing
                      pagination cap. Read-only; disabled on production.
                    </div>
                  </div>
                </div>

                <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Rate-limit endpoints
                </div>
                <div className="space-y-3">
                  {rateOps.map((op, i) => (
                    <RateOpRow
                      key={i}
                      op={op}
                      index={i}
                      onChange={(patch) => updateRateOp(i, patch)}
                      onRemove={() => removeRateOp(i)}
                      canRemove={rateOps.length > 1}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={addRateOp}
                  className="mt-2 inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white"
                  style={{ border: "1px solid rgba(255,255,255,0.15)" }}
                >
                  <Plus size={13} /> Add rate-limit endpoint
                </button>

                <div className="mb-1 mt-4 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Pagination collections
                </div>
                <div className="space-y-3">
                  {pageOps.map((op, i) => (
                    <PageOpRow
                      key={i}
                      op={op}
                      index={i}
                      onChange={(patch) => updatePageOp(i, patch)}
                      onRemove={() => removePageOp(i)}
                      canRemove={pageOps.length > 1}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={addPageOp}
                  className="mt-2 inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white"
                  style={{ border: "1px solid rgba(255,255,255,0.15)" }}
                >
                  <Plus size={13} /> Add pagination collection
                </button>
              </div>
            )}

            {/* Server-side request forgery (API7) — M11. Staging only; distinct consent. */}
            {environment !== "production" && (
              <div
                className="mb-4 rounded-lg p-3"
                style={{
                  background: ssrfConsent ? "rgba(244,63,94,0.06)" : "rgba(255,255,255,0.02)",
                  border: `1px solid ${ssrfConsent ? "rgba(244,63,94,0.3)" : "rgba(255,255,255,0.06)"}`,
                }}
              >
                <label className="flex cursor-pointer items-start gap-2.5 text-sm">
                  <input
                    type="checkbox"
                    checked={ssrfConsent}
                    onChange={(e) => setSsrfConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-rose-500"
                  />
                  <span className="text-slate-300">
                    Enable SSRF tests (server-side request forgery).
                    <span className="block text-[11px] text-slate-500">
                      Injects a one-time, Flasqo-controlled callback URL into a
                      URL-accepting feature (webhook, import-from-URL, avatar
                      fetcher). A callback we receive proves the server made an
                      outbound request to an attacker-chosen address. These make the
                      target emit REAL outbound requests — staging only, never production.
                    </span>
                  </span>
                </label>

                {ssrfConsent && (
                  <div className="mt-3">
                    <div className="mb-1 flex items-center gap-2">
                      <Radio size={14} className="text-rose-300" />
                      <div className="text-[12px] font-bold text-slate-200">URL-accepting operations (API7)</div>
                    </div>
                    <label className="mb-3 flex items-center gap-2 text-xs text-slate-400">
                      <input
                        type="checkbox"
                        checked={ssrfIncludeInband}
                        onChange={(e) => setSsrfIncludeInband(e.target.checked)}
                        className="h-4 w-4 accent-rose-500"
                      />
                      <span>Also try the in-band internal-metadata differential (when no callback fires)</span>
                    </label>
                    <div className="space-y-3">
                      {ssrfOps.map((op, i) => (
                        <SsrfOpRow
                          key={i}
                          op={op}
                          index={i}
                          onChange={(patch) => updateSsrfOp(i, patch)}
                          onRemove={() => removeSsrfOp(i)}
                          canRemove={ssrfOps.length > 1}
                        />
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={addSsrfOp}
                      className="mt-3 inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white"
                      style={{ border: "1px solid rgba(255,255,255,0.15)" }}
                    >
                      <Plus size={13} /> Add URL-accepting operation
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Unsafe consumption of third-party APIs (API10) — M13. Staging only; distinct consent. */}
            {environment !== "production" && (
              <div
                className="mb-4 rounded-lg p-3"
                style={{
                  background: consumeConsent ? "rgba(251,191,36,0.06)" : "rgba(255,255,255,0.02)",
                  border: `1px solid ${consumeConsent ? "rgba(251,191,36,0.3)" : "rgba(255,255,255,0.06)"}`,
                }}
              >
                <label className="flex cursor-pointer items-start gap-2.5 text-sm">
                  <input
                    type="checkbox"
                    checked={consumeConsent}
                    onChange={(e) => setConsumeConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-amber-500"
                  />
                  <span className="text-slate-300">
                    Enable third-party consumption tests (API10).
                    <span className="block text-[11px] text-slate-500">
                      Flasqo plays a malicious upstream: for a feature that ingests
                      data from a URL (import-from-URL, webhook result, avatar/preview
                      fetcher), we serve a 302 and a canary and watch whether the
                      target blindly follows the redirect or reflects the upstream
                      body unvalidated. The target makes REAL outbound requests —
                      staging only, never production.
                    </span>
                  </span>
                </label>

                {consumeConsent && (
                  <div className="mt-3">
                    <div className="mb-1 flex items-center gap-2">
                      <Network size={14} className="text-amber-300" />
                      <div className="text-[12px] font-bold text-slate-200">URL-ingesting operations (API10)</div>
                    </div>
                    <div className="mb-3 flex flex-wrap gap-4 text-xs text-slate-400">
                      <label className="flex items-center gap-2">
                        <input type="checkbox" checked={consumeRedirect}
                          onChange={(e) => setConsumeRedirect(e.target.checked)}
                          className="h-4 w-4 accent-amber-500" />
                        <span>Blind redirect-following</span>
                      </label>
                      <label className="flex items-center gap-2">
                        <input type="checkbox" checked={consumeReflection}
                          onChange={(e) => setConsumeReflection(e.target.checked)}
                          className="h-4 w-4 accent-amber-500" />
                        <span>Unvalidated reflection</span>
                      </label>
                    </div>
                    <div className="space-y-3">
                      {consumeOps.map((op, i) => (
                        <SsrfOpRow
                          key={i}
                          op={op}
                          index={i}
                          onChange={(patch) => updateConsumeOp(i, patch)}
                          onRemove={() => removeConsumeOp(i)}
                          canRemove={consumeOps.length > 1}
                        />
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={addConsumeOp}
                      className="mt-3 inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white"
                      style={{ border: "1px solid rgba(255,255,255,0.15)" }}
                    >
                      <Plus size={13} /> Add URL-ingesting operation
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Money-flow (race / double-spend) — M4a. Staging only; a distinct consent. */}
            <div
              className="mb-4 rounded-lg p-3"
              style={{
                background: moneyFlowConsent ? "rgba(234,179,8,0.06)" : "rgba(255,255,255,0.02)",
                border: `1px solid ${moneyFlowConsent ? "rgba(234,179,8,0.3)" : "rgba(255,255,255,0.06)"}`,
                opacity: environment === "production" ? 0.5 : 1,
              }}
            >
              <label className="flex cursor-pointer items-start gap-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={moneyFlowConsent}
                  disabled={environment === "production"}
                  onChange={(e) => setMoneyFlowConsent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-yellow-500"
                />
                <span className="text-slate-300">
                  Enable money-flow tests (race / double-spend).
                  <span className="block text-[11px] text-slate-500">
                    Fires an operation many times at once to see if a
                    check-then-act flow (withdraw, redeem, transfer) can run more
                    times than allowed. These execute REAL, irreversible
                    transactions — staging only, never production.
                  </span>
                </span>
              </label>

              {moneyFlowConsent && environment !== "production" && (
                <div className="mt-4 space-y-5">
                  <MoneyFlowGroup
                    title="Race / double-spend"
                    hint="Fired concurrently; flags when more succeed than allowed."
                    onAdd={addOperation}
                    addLabel="Add operation"
                  >
                    {operations.map((op, i) => (
                      <OperationRow
                        key={i}
                        op={op}
                        index={i}
                        onChange={(patch) => updateOperation(i, patch)}
                        onRemove={() => removeOperation(i)}
                        canRemove={operations.length > 1}
                      />
                    ))}
                  </MoneyFlowGroup>

                  <MoneyFlowGroup
                    title="Amount validation"
                    hint="Sends a valid body, then tampers the amount (negative, zero, huge, string, over-precise)."
                    onAdd={addAmountOp}
                    addLabel="Add amount check"
                  >
                    {amountOps.map((op, i) => (
                      <AmountOpRow
                        key={i}
                        op={op}
                        index={i}
                        onChange={(patch) => updateAmountOp(i, patch)}
                        onRemove={() => removeAmountOp(i)}
                        canRemove={amountOps.length > 1}
                      />
                    ))}
                  </MoneyFlowGroup>

                  <MoneyFlowGroup
                    title="Idempotency / replay"
                    hint="Replays the same request to see if a payment double-charges."
                    onAdd={addIdemOp}
                    addLabel="Add replay check"
                  >
                    {idemOps.map((op, i) => (
                      <IdempotencyOpRow
                        key={i}
                        op={op}
                        index={i}
                        onChange={(patch) => updateIdemOp(i, patch)}
                        onRemove={() => removeIdemOp(i)}
                        canRemove={idemOps.length > 1}
                      />
                    ))}
                  </MoneyFlowGroup>
                </div>
              )}
              {environment === "production" && (
                <p className="mt-2 text-[11px] text-slate-500">
                  Money-flow tests are disabled on production targets.
                </p>
              )}
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 text-sm text-slate-300">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-cyan-500"
              />
              <span>
                I authorize Flasqo Shield to run security tests against this
                target within the scope above, and confirm I am permitted to do
                so.
              </span>
            </label>
          </SectionCard>
        )}

        {current.id === "run" && (
          <div className="space-y-6">
          <SectionCard className="text-center">
            <div
              className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl"
              style={{
                background: "linear-gradient(135deg,#0e7490,#0f766e)",
                border: "1px solid rgba(45,212,191,0.4)",
              }}
            >
              <ShieldCheck size={30} className="text-cyan-200" />
            </div>
            <h2 className="mb-2 text-lg font-bold text-white">Ready to scan</h2>
            <p className="mx-auto mb-5 max-w-md text-sm text-slate-400">
              Run the read-only configuration scan (OWASP API8), or the
              multi-identity authorization scan (BOLA/IDOR) that uses your test
              accounts to find objects one user can reach that belong to another.
            </p>
            <div className="mx-auto mb-6 max-w-md space-y-1.5 text-left text-xs text-slate-500">
              <SummaryRow label="Target" value={target} />
              <SummaryRow label="Environment" value={environment} />
              <SummaryRow label="Accounts" value={`${accounts.length} roles`} />
              <SummaryRow
                label="Destructive tests"
                value={allowDestructive ? "enabled" : "disabled"}
              />
              <SummaryRow
                label="Money-flow"
                value={
                  moneyFlowConsent
                    ? `${
                        operations.filter((o) => o.path.trim()).length +
                        amountOps.filter((o) => o.path.trim()).length +
                        idemOps.filter((o) => o.path.trim()).length
                      } operation(s)`
                    : "disabled"
                }
              />
            </div>
            <button
              type="button"
              onClick={runScan}
              disabled={scanning || !consent || !targetInfo.ok}
              className="inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold text-slate-950 transition-opacity disabled:opacity-40"
              style={{ background: "linear-gradient(90deg,#22d3ee,#2dd4bf)" }}
              title={!consent ? "Consent required (Scope & consent step)" : "Run configuration scan"}
            >
              {scanning && scanKind === "config" ? (
                <>
                  <span
                    className="h-4 w-4 animate-spin rounded-full border-2 border-slate-900/40 border-t-slate-900"
                    aria-hidden="true"
                  />
                  Scanning…
                </>
              ) : (
                <>
                  <PlayCircle size={17} /> Run configuration scan
                </>
              )}
            </button>
            <div className="mt-3">
              <button
                type="button"
                onClick={runBolaScan}
                disabled={
                  scanning || !consent || !targetInfo.ok || !ownershipConfirmed ||
                  accounts.filter((a) => a.secret.trim()).length < 2
                }
                className="inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold transition-opacity disabled:opacity-40"
                style={{ color: "#67e8f9", background: "rgba(34,211,238,0.08)", border: "1px solid rgba(34,211,238,0.4)" }}
                title={
                  !ownershipConfirmed ? "Verify ownership first (Ownership step)"
                  : accounts.filter((a) => a.secret.trim()).length < 2 ? "Add at least two accounts with credentials"
                  : !consent ? "Consent required (Scope & consent step)"
                  : "Run the multi-identity authorization (BOLA/IDOR) scan"
                }
              >
                {scanning && scanKind === "bola" ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-cyan-300/40 border-t-cyan-300" aria-hidden="true" />
                    Scanning…
                  </>
                ) : (
                  <>
                    <Users size={17} /> Run authorization scan (BOLA)
                  </>
                )}
              </button>
            </div>
            <div className="mt-3">
              <button
                type="button"
                onClick={runRaceScan}
                disabled={
                  scanning || !consent || !moneyFlowConsent || environment === "production" ||
                  !targetInfo.ok || !ownershipConfirmed ||
                  accounts.filter((a) => a.secret.trim()).length < 1 ||
                  operations.filter((o) => o.path.trim()).length < 1
                }
                className="inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold transition-opacity disabled:opacity-40"
                style={{ color: "#fde68a", background: "rgba(234,179,8,0.08)", border: "1px solid rgba(234,179,8,0.4)" }}
                title={
                  environment === "production" ? "Money-flow tests are not allowed on production"
                  : !moneyFlowConsent ? "Enable money-flow tests in Scope & consent"
                  : !ownershipConfirmed ? "Verify ownership first (Ownership step)"
                  : operations.filter((o) => o.path.trim()).length < 1 ? "Add at least one operation (Scope & consent)"
                  : !consent ? "Consent required (Scope & consent step)"
                  : "Run the money-flow race / double-spend scan"
                }
              >
                {scanning && scanKind === "race" ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-yellow-300/40 border-t-yellow-300" aria-hidden="true" />
                    Scanning…
                  </>
                ) : (
                  <>
                    <Zap size={17} /> Run money-flow scan (race)
                  </>
                )}
              </button>
            </div>
            <div className="mt-3 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={runAmountScan}
                disabled={
                  scanning || !consent || !moneyFlowConsent || environment === "production" ||
                  !targetInfo.ok || !ownershipConfirmed ||
                  accounts.filter((a) => a.secret.trim()).length < 1 ||
                  amountOps.filter((o) => o.path.trim()).length < 1
                }
                className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold transition-opacity disabled:opacity-40"
                style={{ color: "#fde68a", background: "rgba(234,179,8,0.08)", border: "1px solid rgba(234,179,8,0.4)" }}
                title="Run the negative / malformed amount validation scan"
              >
                {scanning && scanKind === "amount" ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-yellow-300/40 border-t-yellow-300" aria-hidden="true" />
                    Scanning…
                  </>
                ) : (
                  <>
                    <Coins size={16} /> Run amount scan
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={runIdempotencyScan}
                disabled={
                  scanning || !consent || !moneyFlowConsent || environment === "production" ||
                  !targetInfo.ok || !ownershipConfirmed ||
                  accounts.filter((a) => a.secret.trim()).length < 1 ||
                  idemOps.filter((o) => o.path.trim()).length < 1
                }
                className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold transition-opacity disabled:opacity-40"
                style={{ color: "#fde68a", background: "rgba(234,179,8,0.08)", border: "1px solid rgba(234,179,8,0.4)" }}
                title="Run the idempotency-key replay (double-charge) scan"
              >
                {scanning && scanKind === "idempotency" ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-yellow-300/40 border-t-yellow-300" aria-hidden="true" />
                    Scanning…
                  </>
                ) : (
                  <>
                    <FileText size={16} /> Run idempotency scan
                  </>
                )}
              </button>
            </div>
            <div className="mt-3">
              <button
                type="button"
                onClick={runMassAssignScan}
                disabled={
                  scanning || !consent || !allowDestructive || environment === "production" ||
                  !targetInfo.ok || !ownershipConfirmed ||
                  accounts.filter((a) => a.secret.trim()).length < 1 ||
                  massOps.filter((o) => o.collectionPath.trim()).length < 1
                }
                className="inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold transition-opacity disabled:opacity-40"
                style={{ color: "#c4b5fd", background: "rgba(139,92,246,0.1)", border: "1px solid rgba(139,92,246,0.4)" }}
                title={
                  environment === "production" ? "Mass-assignment tests are not allowed on production"
                  : !allowDestructive ? "Enable destructive tests in Scope & consent (this creates objects)"
                  : !ownershipConfirmed ? "Verify ownership first (Ownership step)"
                  : massOps.filter((o) => o.collectionPath.trim()).length < 1 ? "Add a create endpoint (Scope & consent)"
                  : "Run the mass-assignment (API3) scan"
                }
              >
                {scanning && scanKind === "mass" ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-violet-300/40 border-t-violet-300" aria-hidden="true" />
                    Scanning…
                  </>
                ) : (
                  <>
                    <KeyRound size={17} /> Run mass-assignment scan
                  </>
                )}
              </button>
            </div>
            <div className="mt-3">
              <button
                type="button"
                onClick={runAuthScan}
                disabled={
                  scanning || !consent || !targetInfo.ok || !ownershipConfirmed ||
                  accounts.filter((a) => a.secret.trim()).length < 1 ||
                  authEps.filter((e) => e.path.trim()).length < 1
                }
                className="inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold transition-opacity disabled:opacity-40"
                style={{ color: "#6ee7b7", background: "rgba(16,185,129,0.1)", border: "1px solid rgba(16,185,129,0.4)" }}
                title={
                  !ownershipConfirmed ? "Verify ownership first (Ownership step)"
                  : accounts.filter((a) => a.secret.trim()).length < 1 ? "Add an account credential (Accounts step)"
                  : authEps.filter((e) => e.path.trim()).length < 1 ? "Add a protected endpoint (Scope & consent)"
                  : "Run the broken-authentication (API2) scan"
                }
              >
                {scanning && scanKind === "auth" ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-emerald-300/40 border-t-emerald-300" aria-hidden="true" />
                    Scanning…
                  </>
                ) : (
                  <>
                    <Lock size={17} /> Run authentication scan
                  </>
                )}
              </button>
            </div>
            <div className="mt-3">
              <button
                type="button"
                onClick={runResourceScan}
                disabled={
                  scanning || !consent || environment === "production" ||
                  !targetInfo.ok || !ownershipConfirmed ||
                  accounts.filter((a) => a.secret.trim()).length < 1 ||
                  (rateOps.filter((o) => o.path.trim()).length < 1 &&
                   pageOps.filter((o) => o.collectionPath.trim()).length < 1)
                }
                className="inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold transition-opacity disabled:opacity-40"
                style={{ color: "#fdba74", background: "rgba(249,115,22,0.1)", border: "1px solid rgba(249,115,22,0.4)" }}
                title={
                  environment === "production" ? "Resource-consumption tests are not allowed on production"
                  : !ownershipConfirmed ? "Verify ownership first (Ownership step)"
                  : accounts.filter((a) => a.secret.trim()).length < 1 ? "Add an account credential (Accounts step)"
                  : (rateOps.filter((o) => o.path.trim()).length < 1 && pageOps.filter((o) => o.collectionPath.trim()).length < 1)
                    ? "Add a rate-limit endpoint or pagination collection (Scope & consent)"
                  : "Run the resource-consumption (API4) scan"
                }
              >
                {scanning && scanKind === "resource" ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-orange-300/40 border-t-orange-300" aria-hidden="true" />
                    Scanning…
                  </>
                ) : (
                  <>
                    <Gauge size={17} /> Run resource-consumption scan
                  </>
                )}
              </button>
            </div>
            <div className="mt-3">
              <button
                type="button"
                onClick={runBflaScan}
                disabled={
                  scanning || !consent || !targetInfo.ok || !ownershipConfirmed ||
                  bflaOps.filter((o) => o.path.trim()).length < 1 ||
                  (accounts.filter((a) => a.secret.trim() && (a.label || a.role) !== bflaAdminLabel).length < 1 &&
                   !bflaIncludeUnauth)
                }
                className="inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold transition-opacity disabled:opacity-40"
                style={{ color: "#a5b4fc", background: "rgba(99,102,241,0.1)", border: "1px solid rgba(99,102,241,0.4)" }}
                title={
                  !ownershipConfirmed ? "Verify ownership first (Ownership step)"
                  : bflaOps.filter((o) => o.path.trim()).length < 1 ? "Add a privileged operation (Scope & consent)"
                  : (accounts.filter((a) => a.secret.trim() && (a.label || a.role) !== bflaAdminLabel).length < 1 && !bflaIncludeUnauth)
                    ? "Add a lesser identity or enable the unauthenticated probe"
                  : "Run the function-level authorization (API5) scan"
                }
              >
                {scanning && scanKind === "bfla" ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-300/40 border-t-indigo-300" aria-hidden="true" />
                    Scanning…
                  </>
                ) : (
                  <>
                    <UserCog size={17} /> Run function-level authz scan
                  </>
                )}
              </button>
            </div>
            <div className="mt-3">
              <button
                type="button"
                onClick={runSsrfScan}
                disabled={
                  scanning || !consent || !targetInfo.ok || !ownershipConfirmed ||
                  !ssrfConsent || environment === "production" ||
                  ssrfOps.filter((o) => o.path.trim()).length < 1
                }
                className="inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold transition-opacity disabled:opacity-40"
                style={{ color: "#fda4af", background: "rgba(244,63,94,0.1)", border: "1px solid rgba(244,63,94,0.4)" }}
                title={
                  !ownershipConfirmed ? "Verify ownership first (Ownership step)"
                  : environment === "production" ? "SSRF tests are staging-only"
                  : !ssrfConsent ? "Enable SSRF tests (Scope & consent)"
                  : ssrfOps.filter((o) => o.path.trim()).length < 1 ? "Add a URL-accepting operation (Scope & consent)"
                  : "Run the server-side request forgery (API7) scan"
                }
              >
                {scanning && scanKind === "ssrf" ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-rose-300/40 border-t-rose-300" aria-hidden="true" />
                    Scanning…
                  </>
                ) : (
                  <>
                    <Radio size={17} /> Run SSRF scan
                  </>
                )}
              </button>
            </div>
            <div className="mt-3">
              <button
                type="button"
                onClick={runInventoryScan}
                disabled={
                  scanning || !consent || !targetInfo.ok || !ownershipConfirmed ||
                  (invVersions.filter((v) => v.pathTemplate.trim() && v.current.trim()).length < 1 &&
                   invEndpoints.filter((e) => e.documented.trim() || e.candidates.trim()).length < 1)
                }
                className="inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold transition-opacity disabled:opacity-40"
                style={{ color: "#5eead4", background: "rgba(45,212,191,0.1)", border: "1px solid rgba(45,212,191,0.4)" }}
                title={
                  !ownershipConfirmed ? "Verify ownership first (Ownership step)"
                  : (invVersions.filter((v) => v.pathTemplate.trim() && v.current.trim()).length < 1 &&
                     invEndpoints.filter((e) => e.documented.trim() || e.candidates.trim()).length < 1)
                    ? "Add a version or endpoint inventory (Scope & consent)"
                  : "Run the improper-inventory-management (API9) scan"
                }
              >
                {scanning && scanKind === "inventory" ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-teal-300/40 border-t-teal-300" aria-hidden="true" />
                    Scanning…
                  </>
                ) : (
                  <>
                    <Boxes size={17} /> Run inventory scan
                  </>
                )}
              </button>
            </div>
            <div className="mt-3">
              <button
                type="button"
                onClick={runConsumeScan}
                disabled={
                  scanning || !consent || !targetInfo.ok || !ownershipConfirmed ||
                  !consumeConsent || environment === "production" ||
                  consumeOps.filter((o) => o.path.trim()).length < 1
                }
                className="inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold transition-opacity disabled:opacity-40"
                style={{ color: "#fcd34d", background: "rgba(251,191,36,0.1)", border: "1px solid rgba(251,191,36,0.4)" }}
                title={
                  !ownershipConfirmed ? "Verify ownership first (Ownership step)"
                  : environment === "production" ? "Unsafe-consumption tests are staging-only"
                  : !consumeConsent ? "Enable third-party consumption tests (Scope & consent)"
                  : consumeOps.filter((o) => o.path.trim()).length < 1 ? "Add a URL-ingesting operation (Scope & consent)"
                  : "Run the unsafe-consumption-of-third-party-APIs (API10) scan"
                }
              >
                {scanning && scanKind === "consume" ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-amber-300/40 border-t-amber-300" aria-hidden="true" />
                    Scanning…
                  </>
                ) : (
                  <>
                    <Network size={17} /> Run third-party consumption scan
                  </>
                )}
              </button>
            </div>
            {scanError && (
              <div className="mx-auto mt-4 flex max-w-md items-start gap-2 rounded-lg p-3 text-left text-xs text-red-300"
                   style={{ background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.25)" }}>
                <AlertTriangle size={14} className="mt-0.5 flex-shrink-0" />
                <span>{scanError}</span>
              </div>
            )}
          </SectionCard>
          <VaultPanel
            entries={vaultEntries}
            loading={vaultLoading}
            error={vaultError}
            name={vaultName}
            setName={setVaultName}
            onSave={saveVault}
            canSave={vaultName.trim() !== "" && targetInfo.ok && accounts.filter((a) => a.secret.trim()).length >= 2}
            onRun={runVaultScan}
            onDelete={deleteVaultEntry}
            runningId={vaultRunningId}
          />
          </div>
        )}

        {current.id === "report" && (
          !result && !bolaResult && !moneyResult && !amountResult && !idemResult && !massResult && !authResult && !resourceResult && !bflaResult && !ssrfResult && !inventoryResult && !consumeResult ? (
            <SectionCard className="text-center">
              <FileSearch size={30} className="mx-auto mb-3 text-slate-600" />
              <h2 className="mb-2 text-lg font-bold text-white">Findings & report</h2>
              <p className="mx-auto max-w-md text-sm text-slate-400">
                No scan yet. Run a scan from the Run step and the findings — each
                with the exact request that proves it, a severity and fix guidance
                — will appear here.
              </p>
            </SectionCard>
          ) : (
            <div className="space-y-6">
              {/* One consolidated, shareable report built from the scans below */}
              <ShieldFullReportPanel
                scans={[
                  { label: "API1 BOLA / IDOR", result: bolaResult },
                  { label: "API2 Broken authentication", result: authResult },
                  { label: "API3 Mass assignment", result: massResult },
                  { label: "API4 Resource consumption", result: resourceResult },
                  { label: "API5 Function-level authorization", result: bflaResult },
                  { label: "API6 Race / double-spend", result: moneyResult },
                  { label: "API6 Amount tampering", result: amountResult },
                  { label: "API6 Idempotency replay", result: idemResult },
                  { label: "API7 SSRF", result: ssrfResult },
                  { label: "API8 Security misconfiguration", result: result },
                  { label: "API9 Inventory management", result: inventoryResult },
                  { label: "API10 Unsafe consumption", result: consumeResult },
                ]}
              />
              {moneyResult && (
                <MoneyReport result={moneyResult} onRescan={() => goTo(STEPS.findIndex((s) => s.id === "run"))} />
              )}
              {amountResult && (
                <AmountReport result={amountResult} onRescan={() => goTo(STEPS.findIndex((s) => s.id === "run"))} />
              )}
              {idemResult && (
                <IdempotencyReport result={idemResult} onRescan={() => goTo(STEPS.findIndex((s) => s.id === "run"))} />
              )}
              {massResult && (
                <MassAssignReport result={massResult} onRescan={() => goTo(STEPS.findIndex((s) => s.id === "run"))} />
              )}
              {authResult && (
                <AuthReport result={authResult} onRescan={() => goTo(STEPS.findIndex((s) => s.id === "run"))} />
              )}
              {resourceResult && (
                <ResourceReport result={resourceResult} onRescan={() => goTo(STEPS.findIndex((s) => s.id === "run"))} />
              )}
              {bflaResult && (
                <BflaReport result={bflaResult} onRescan={() => goTo(STEPS.findIndex((s) => s.id === "run"))} />
              )}
              {ssrfResult && (
                <SsrfReport result={ssrfResult} onRescan={() => goTo(STEPS.findIndex((s) => s.id === "run"))} />
              )}
              {inventoryResult && (
                <InventoryReport result={inventoryResult} onRescan={() => goTo(STEPS.findIndex((s) => s.id === "run"))} />
              )}
              {consumeResult && (
                <ConsumeReport result={consumeResult} onRescan={() => goTo(STEPS.findIndex((s) => s.id === "run"))} />
              )}
              {bolaResult && (
                <BolaReport result={bolaResult} onRescan={() => goTo(STEPS.findIndex((s) => s.id === "run"))} />
              )}
              {result && (
                <ScanReport result={result} onRescan={() => goTo(STEPS.findIndex((s) => s.id === "run"))} />
              )}
            </div>
          )
        )}

        {/* Footer nav */}
        <div className="mt-6 flex items-center justify-between">
          <button
            type="button"
            onClick={() => goTo(Math.max(stepIndex - 1, 0))}
            disabled={stepIndex === 0}
            className="rounded-lg px-4 py-2 text-sm font-medium text-slate-400 hover:text-white disabled:opacity-30"
          >
            Back
          </button>
          {stepIndex < STEPS.length - 1 && (
            <button
              type="button"
              onClick={advance}
              disabled={!canAdvance}
              className="inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold text-slate-950 transition-opacity disabled:opacity-40"
              style={{ background: "linear-gradient(90deg,#22d3ee,#2dd4bf)" }}
            >
              Continue <ArrowRight size={15} />
            </button>
          )}
        </div>
      </div>
    </ModuleLayout>
  );
}

function SummaryRow({ label, value }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-white/5 py-1">
      <span className="text-slate-500">{label}</span>
      <span className="truncate text-slate-300">{value || "—"}</span>
    </div>
  );
}

// ── Report rendering ─────────────────────────────────────────────────────────

const SEVERITY = {
  critical: { label: "Critical", color: "#f87171", bg: "rgba(248,113,113,0.12)", border: "rgba(248,113,113,0.35)" },
  high:     { label: "High",     color: "#fb923c", bg: "rgba(251,146,60,0.12)",  border: "rgba(251,146,60,0.35)" },
  medium:   { label: "Medium",   color: "#fbbf24", bg: "rgba(251,191,36,0.12)",  border: "rgba(251,191,36,0.3)" },
  low:      { label: "Low",      color: "#60a5fa", bg: "rgba(96,165,250,0.12)",  border: "rgba(96,165,250,0.3)" },
  info:     { label: "Info",     color: "#94a3b8", bg: "rgba(148,163,184,0.1)",  border: "rgba(148,163,184,0.25)" },
};

function SeverityPill({ severity }) {
  const s = SEVERITY[severity] || SEVERITY.info;
  return (
    <span
      className="rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide"
      style={{ color: s.color, background: s.bg, border: `1px solid ${s.border}` }}
    >
      {s.label}
    </span>
  );
}

function FindingCard({ finding }) {
  const ev = finding.evidence || {};
  return (
    <div
      className="rounded-xl p-4"
      style={{ background: "rgba(2,6,16,0.55)", border: "1px solid rgba(255,255,255,0.07)" }}
    >
      <div className="mb-2 flex items-start justify-between gap-3">
        <h4 className="text-sm font-bold text-white">{finding.title}</h4>
        <SeverityPill severity={finding.severity} />
      </div>
      <p className="mb-3 text-xs leading-relaxed text-slate-400">{finding.description}</p>

      <div
        className="mb-3 space-y-1 rounded-lg p-3 font-mono text-[11px] text-slate-300"
        style={{ background: "rgba(0,0,0,0.35)", border: "1px solid rgba(255,255,255,0.06)" }}
      >
        <div className="break-all text-cyan-300/90">{ev.request}</div>
        {ev.response_status != null && (
          <div className="text-slate-500">→ HTTP {ev.response_status}</div>
        )}
        {ev.detail && <div className="break-all text-slate-400">{ev.detail}</div>}
      </div>

      <div className="flex items-start gap-2 text-xs text-emerald-200/80">
        <CheckCircle2 size={13} className="mt-0.5 flex-shrink-0 text-emerald-400" />
        <span><span className="font-semibold text-emerald-300">Fix: </span>{finding.remediation}</span>
      </div>
      <div className="mt-2 text-[10px] uppercase tracking-wider text-slate-600">{finding.owasp}</div>
    </div>
  );
}

function ScanReport({ result, onRescan }) {
  const summary = result.summary || {};
  const order = ["critical", "high", "medium", "low", "info"];
  const findings = [...(result.findings || [])].sort(
    (a, b) => order.indexOf(a.severity) - order.indexOf(b.severity)
  );

  const downloadJson = () => {
    try {
      const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "flasqo-shield-report.json";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      /* download is best-effort */
    }
  };

  return (
    <div className="space-y-5">
      <SectionCard>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-white">Configuration scan report</h2>
            <p className="mt-1 break-all text-xs text-slate-500">{result.target}</p>
            <p className="mt-1 text-xs text-slate-500">
              {result.checks_passed}/{result.checks_total} checks passed ·{" "}
              {findings.length} finding{findings.length === 1 ? "" : "s"}
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={downloadJson}
              className="rounded-lg px-3 py-2 text-xs font-medium text-slate-300 hover:text-white"
              style={{ border: "1px solid rgba(255,255,255,0.12)" }}
            >
              Export JSON
            </button>
            <button
              type="button"
              onClick={onRescan}
              className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-950"
              style={{ background: "linear-gradient(90deg,#22d3ee,#2dd4bf)" }}
            >
              Run again
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {order.map((sev) =>
            summary[sev] ? (
              <span
                key={sev}
                className="rounded-full px-3 py-1 text-xs font-semibold"
                style={{
                  color: SEVERITY[sev].color,
                  background: SEVERITY[sev].bg,
                  border: `1px solid ${SEVERITY[sev].border}`,
                }}
              >
                {summary[sev]} {SEVERITY[sev].label}
              </span>
            ) : null
          )}
          {findings.length === 0 && (
            <span className="text-sm text-emerald-300">No misconfigurations found. Clean.</span>
          )}
        </div>
      </SectionCard>

      {findings.length > 0 && (
        <div className="space-y-3">
          {findings.map((f) => (
            <FindingCard key={f.id} finding={f} />
          ))}
        </div>
      )}
    </div>
  );
}

// ── BOLA / IDOR report ───────────────────────────────────────────────────────

function BolaFindingCard({ finding }) {
  const ev = finding.evidence || {};
  return (
    <div
      className="rounded-xl p-4"
      style={{ background: "rgba(2,6,16,0.55)", border: "1px solid rgba(255,255,255,0.07)" }}
    >
      <div className="mb-2 flex items-start justify-between gap-3">
        <h4 className="text-sm font-bold text-white">{finding.title}</h4>
        <SeverityPill severity={finding.severity} />
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px]">
        <span className="rounded px-1.5 py-0.5 font-mono text-cyan-300/90"
              style={{ background: "rgba(34,211,238,0.08)" }}>{finding.endpoint}</span>
        <span className="text-slate-400">
          <span className="text-slate-300">{finding.owner_label}</span>
          <span className="mx-1 text-slate-600">→</span>
          <span className="text-amber-300">{finding.actor_label}</span>
        </span>
      </div>
      <p className="mb-3 text-xs leading-relaxed text-slate-400">{finding.description}</p>

      <div
        className="mb-3 space-y-1 rounded-lg p-3 font-mono text-[11px] text-slate-300"
        style={{ background: "rgba(0,0,0,0.35)", border: "1px solid rgba(255,255,255,0.06)" }}
      >
        <div className="break-all text-cyan-300/90">{ev.request}</div>
        <div className="text-slate-500">
          owner HTTP {ev.owner_status} → actor HTTP {ev.actor_status}
          {ev.object_match ? "  · same object returned" : ""}
        </div>
        {ev.note && <div className="break-all text-slate-400">{ev.note}</div>}
      </div>

      <div className="flex items-start gap-2 text-xs text-emerald-200/80">
        <CheckCircle2 size={13} className="mt-0.5 flex-shrink-0 text-emerald-400" />
        <span><span className="font-semibold text-emerald-300">Fix: </span>{finding.remediation}</span>
      </div>
      <div className="mt-2 text-[10px] uppercase tracking-wider text-slate-600">{finding.owasp}</div>
    </div>
  );
}

function BolaReport({ result, onRescan }) {
  const summary = result.summary || {};
  const order = ["critical", "high", "medium", "low"];
  const findings = [...(result.findings || [])].sort(
    (a, b) => order.indexOf(a.severity) - order.indexOf(b.severity)
  );

  const downloadJson = () => {
    try {
      const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "flasqo-shield-bola-report.json";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      /* best-effort */
    }
  };

  return (
    <div className="space-y-5">
      <SectionCard>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-lg font-bold text-white">
              <Users size={18} className="text-cyan-300" /> Authorization scan (BOLA / IDOR)
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {result.discovered} object endpoint{result.discovered === 1 ? "" : "s"} discovered ·{" "}
              {(result.tested_endpoints || []).length} tested ·{" "}
              {result.checks_passed}/{result.checks_total} checks passed ·{" "}
              {findings.length} finding{findings.length === 1 ? "" : "s"}
            </p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={downloadJson}
              className="rounded-lg px-3 py-2 text-xs font-medium text-slate-300 hover:text-white"
              style={{ border: "1px solid rgba(255,255,255,0.12)" }}>
              Export JSON
            </button>
            <button type="button" onClick={onRescan}
              className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-950"
              style={{ background: "linear-gradient(90deg,#22d3ee,#2dd4bf)" }}>
              Run again
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {order.map((sev) =>
            summary[sev] ? (
              <span key={sev} className="rounded-full px-3 py-1 text-xs font-semibold"
                style={{ color: SEVERITY[sev].color, background: SEVERITY[sev].bg, border: `1px solid ${SEVERITY[sev].border}` }}>
                {summary[sev]} {SEVERITY[sev].label}
              </span>
            ) : null
          )}
          {findings.length === 0 && (
            <span className="text-sm text-emerald-300">
              No authorization breaks found across the tested objects.
            </span>
          )}
          {result.discovered === 0 && (
            <span className="text-xs text-slate-500">
              No object endpoints were auto-discovered — add endpoints manually to scan.
            </span>
          )}
        </div>
      </SectionCard>

      {findings.length > 0 && (
        <div className="space-y-3">
          {findings.map((f, i) => (
            <BolaFindingCard key={i} finding={f} />
          ))}
        </div>
      )}
    </div>
  );
}

// ── Money-flow (race / double-spend) ─────────────────────────────────────────

function OperationRow({ op, index, onChange, onRemove, canRemove }) {
  return (
    <div
      className="rounded-lg p-3"
      style={{ background: "rgba(2,6,16,0.5)", border: "1px solid rgba(255,255,255,0.06)" }}
    >
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          Operation {index + 1}
        </span>
        <button
          type="button"
          onClick={onRemove}
          disabled={!canRemove}
          className="text-slate-500 hover:text-red-400 disabled:opacity-30"
          aria-label="Remove operation"
          title={canRemove ? "Remove operation" : "At least one operation is required"}
        >
          <Trash2 size={14} />
        </button>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[110px_1fr]">
        <select
          value={op.method}
          onChange={(e) => onChange({ method: e.target.value })}
          className="rounded-lg px-2 py-2 text-sm text-slate-200"
          style={{ background: "rgba(2,6,16,0.6)", border: "1px solid rgba(255,255,255,0.1)" }}
          aria-label="Method"
        >
          {["POST", "PUT", "PATCH", "DELETE"].map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
        <TextInput
          value={op.path}
          onChange={(e) => onChange({ path: e.target.value })}
          placeholder="/wallet/withdraw"
          autoComplete="off"
          spellCheck={false}
        />
      </div>

      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
        <label className="block">
          <span className="mb-1 block text-[11px] text-slate-500">Concurrency</span>
          <TextInput
            type="number" min="2" max="30"
            value={op.concurrency}
            onChange={(e) => onChange({ concurrency: e.target.value })}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] text-slate-500">Max allowed successes</span>
          <TextInput
            type="number" min="0"
            value={op.expectedMax}
            onChange={(e) => onChange({ expectedMax: e.target.value })}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] text-slate-500">Success marker (optional)</span>
          <TextInput
            value={op.successContains}
            onChange={(e) => onChange({ successContains: e.target.value })}
            placeholder='e.g. applied'
            autoComplete="off"
            spellCheck={false}
          />
        </label>
      </div>

      <div className="mt-2">
        <span className="mb-1 block text-[11px] text-slate-500">Request body (JSON, optional)</span>
        <textarea
          value={op.bodyText}
          onChange={(e) => onChange({ bodyText: e.target.value })}
          rows={2}
          spellCheck={false}
          placeholder={'{ "amount": 100 }'}
          className="w-full rounded-lg px-3 py-2 font-mono text-xs text-slate-200"
          style={{ background: "rgba(2,6,16,0.6)", border: "1px solid rgba(255,255,255,0.1)" }}
        />
      </div>
    </div>
  );
}

function MoneyFindingCard({ finding }) {
  const ev = finding.evidence || {};
  const breakdown = ev.status_breakdown || {};
  return (
    <div
      className="rounded-xl p-4"
      style={{ background: "rgba(2,6,16,0.55)", border: "1px solid rgba(255,255,255,0.07)" }}
    >
      <div className="mb-2 flex items-start justify-between gap-3">
        <h4 className="text-sm font-bold text-white">{finding.title}</h4>
        <SeverityPill severity={finding.severity} />
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px]">
        <span className="rounded px-1.5 py-0.5 font-mono text-yellow-200/90"
              style={{ background: "rgba(234,179,8,0.1)" }}>{finding.endpoint}</span>
        {ev.concurrency != null && (
          <span className="text-slate-400">{ev.concurrency}× concurrent</span>
        )}
      </div>
      <p className="mb-3 text-xs leading-relaxed text-slate-400">{finding.description}</p>

      <div
        className="mb-3 space-y-1 rounded-lg p-3 font-mono text-[11px] text-slate-300"
        style={{ background: "rgba(0,0,0,0.35)", border: "1px solid rgba(255,255,255,0.06)" }}
      >
        <div className="break-all text-yellow-200/90">{ev.request}</div>
        <div className="text-slate-500">
          {ev.success_count} succeeded · at most {ev.expected_max_successes} should have
        </div>
        {Object.keys(breakdown).length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {Object.entries(breakdown).map(([code, n]) => (
              <span key={code} className="rounded px-1.5 py-0.5 text-slate-300"
                    style={{ background: "rgba(255,255,255,0.05)" }}>
                {n}× {code}
              </span>
            ))}
          </div>
        )}
        {ev.note && <div className="break-all pt-1 text-slate-400">{ev.note}</div>}
      </div>

      <div className="flex items-start gap-2 text-xs text-emerald-200/80">
        <CheckCircle2 size={13} className="mt-0.5 flex-shrink-0 text-emerald-400" />
        <span><span className="font-semibold text-emerald-300">Fix: </span>{finding.remediation}</span>
      </div>
      <div className="mt-2 text-[10px] uppercase tracking-wider text-slate-600">{finding.owasp}</div>
    </div>
  );
}

function MoneyReport({ result, onRescan }) {
  const summary = result.summary || {};
  const order = ["critical", "high", "medium", "low", "info"];
  const findings = [...(result.findings || [])].sort(
    (a, b) => order.indexOf(a.severity) - order.indexOf(b.severity)
  );
  const opsTested = (result.operations_tested || []).length;

  const downloadJson = () => {
    try {
      const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "flasqo-shield-money-report.json";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      /* best-effort */
    }
  };

  return (
    <div className="space-y-5">
      <SectionCard>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-lg font-bold text-white">
              <Coins size={18} className="text-yellow-300" /> Money-flow scan (race / double-spend)
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {opsTested} operation{opsTested === 1 ? "" : "s"} tested ·{" "}
              {result.checks_passed}/{result.checks_total} resisted the race ·{" "}
              {findings.length} finding{findings.length === 1 ? "" : "s"} ·{" "}
              <span className="uppercase tracking-wide">{result.environment}</span>
            </p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={downloadJson}
              className="rounded-lg px-3 py-2 text-xs font-medium text-slate-300 hover:text-white"
              style={{ border: "1px solid rgba(255,255,255,0.12)" }}>
              Export JSON
            </button>
            <button type="button" onClick={onRescan}
              className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-950"
              style={{ background: "linear-gradient(90deg,#22d3ee,#2dd4bf)" }}>
              Run again
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {order.map((sev) =>
            summary[sev] ? (
              <span key={sev} className="rounded-full px-3 py-1 text-xs font-semibold"
                style={{ color: SEVERITY[sev].color, background: SEVERITY[sev].bg, border: `1px solid ${SEVERITY[sev].border}` }}>
                {summary[sev]} {SEVERITY[sev].label}
              </span>
            ) : null
          )}
          {findings.length === 0 && (
            <span className="text-sm text-emerald-300">
              No race conditions found — every operation was properly serialized.
            </span>
          )}
        </div>
      </SectionCard>

      {findings.length > 0 && (
        <div className="space-y-3">
          {findings.map((f, i) => (
            <MoneyFindingCard key={i} finding={f} />
          ))}
        </div>
      )}
    </div>
  );
}

// ── Secondary money-flow checks (M4c) ────────────────────────────────────────

function MoneyFlowGroup({ title, hint, onAdd, addLabel, children }) {
  return (
    <div className="rounded-lg p-3" style={{ background: "rgba(0,0,0,0.2)", border: "1px solid rgba(234,179,8,0.14)" }}>
      <div className="mb-2">
        <div className="text-[12px] font-bold text-yellow-200/90">{title}</div>
        {hint ? <div className="text-[11px] text-slate-500">{hint}</div> : null}
      </div>
      <div className="space-y-3">{children}</div>
      <button
        type="button"
        onClick={onAdd}
        className="mt-3 inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium text-yellow-300 hover:text-yellow-200"
        style={{ border: "1px solid rgba(234,179,8,0.3)" }}
      >
        <Plus size={13} /> {addLabel}
      </button>
    </div>
  );
}

function OpRowShell({ index, onRemove, canRemove, children }) {
  return (
    <div className="rounded-lg p-3" style={{ background: "rgba(2,6,16,0.5)", border: "1px solid rgba(255,255,255,0.06)" }}>
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Operation {index + 1}</span>
        <button type="button" onClick={onRemove} disabled={!canRemove}
          className="text-slate-500 hover:text-red-400 disabled:opacity-30" aria-label="Remove operation">
          <Trash2 size={14} />
        </button>
      </div>
      {children}
    </div>
  );
}

function MethodPathRow({ method, path, onChange, pathPlaceholder }) {
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-[110px_1fr]">
      <select
        value={method}
        onChange={(e) => onChange({ method: e.target.value })}
        className="rounded-lg px-2 py-2 text-sm text-slate-200"
        style={{ background: "rgba(2,6,16,0.6)", border: "1px solid rgba(255,255,255,0.1)" }}
        aria-label="Method"
      >
        {["POST", "PUT", "PATCH"].map((m) => <option key={m} value={m}>{m}</option>)}
      </select>
      <TextInput value={path} onChange={(e) => onChange({ path: e.target.value })}
        placeholder={pathPlaceholder} autoComplete="off" spellCheck={false} />
    </div>
  );
}

function BodyField({ value, onChange, label = "Valid request body (JSON)" }) {
  return (
    <div className="mt-2">
      <span className="mb-1 block text-[11px] text-slate-500">{label}</span>
      <textarea
        value={value}
        onChange={(e) => onChange({ bodyText: e.target.value })}
        rows={2}
        spellCheck={false}
        placeholder={'{ "amount": 100 }'}
        className="w-full rounded-lg px-3 py-2 font-mono text-xs text-slate-200"
        style={{ background: "rgba(2,6,16,0.6)", border: "1px solid rgba(255,255,255,0.1)" }}
      />
    </div>
  );
}

const AMOUNT_VARIANTS = ["negative", "zero", "huge", "string", "precision"];

function AmountOpRow({ op, index, onChange, onRemove, canRemove }) {
  const variants = op.variants || {};
  return (
    <OpRowShell index={index} onRemove={onRemove} canRemove={canRemove}>
      <MethodPathRow method={op.method} path={op.path} onChange={onChange} pathPlaceholder="/payments/transfer" />
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-[11px] text-slate-500">Amount field (dot-path)</span>
          <TextInput value={op.amountField} onChange={(e) => onChange({ amountField: e.target.value })}
            placeholder="amount" autoComplete="off" spellCheck={false} />
        </label>
        <div>
          <span className="mb-1 block text-[11px] text-slate-500">Variants to try</span>
          <div className="flex flex-wrap gap-2">
            {AMOUNT_VARIANTS.map((v) => (
              <label key={v} className="inline-flex items-center gap-1.5 text-[11px] text-slate-300">
                <input
                  type="checkbox"
                  checked={variants[v] !== false}
                  onChange={(e) => onChange({ variants: { ...variants, [v]: e.target.checked } })}
                  className="h-3.5 w-3.5 accent-yellow-500"
                />
                {v}
              </label>
            ))}
          </div>
        </div>
      </div>
      <BodyField value={op.bodyText} onChange={onChange} label="Valid request body (JSON) — the amount is tampered from here" />
    </OpRowShell>
  );
}

function IdempotencyOpRow({ op, index, onChange, onRemove, canRemove }) {
  return (
    <OpRowShell index={index} onRemove={onRemove} canRemove={canRemove}>
      <MethodPathRow method={op.method} path={op.path} onChange={onChange} pathPlaceholder="/payments/charge" />
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
        <label className="block">
          <span className="mb-1 block text-[11px] text-slate-500">Idempotency header (optional)</span>
          <TextInput value={op.idempotencyHeader} onChange={(e) => onChange({ idempotencyHeader: e.target.value })}
            placeholder="Idempotency-Key" autoComplete="off" spellCheck={false} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] text-slate-500">Resource id field (optional)</span>
          <TextInput value={op.idField} onChange={(e) => onChange({ idField: e.target.value })}
            placeholder="id" autoComplete="off" spellCheck={false} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] text-slate-500">Replays</span>
          <TextInput type="number" min="2" max="6" value={op.replays}
            onChange={(e) => onChange({ replays: e.target.value })} />
        </label>
      </div>
      <BodyField value={op.bodyText} onChange={onChange} label="Request body (JSON) — replayed identically" />
    </OpRowShell>
  );
}

function MoneyScanReport({ result, title, icon, filename, emptyText, meta, findingCard, onRescan }) {
  const Icon = icon;
  const FindingCard = findingCard;
  const summary = result.summary || {};
  const order = ["critical", "high", "medium", "low", "info"];
  const findings = [...(result.findings || [])].sort(
    (a, b) => order.indexOf(a.severity) - order.indexOf(b.severity)
  );
  const downloadJson = () => {
    try {
      const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch { /* best-effort */ }
  };
  return (
    <div className="space-y-5">
      <SectionCard>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-lg font-bold text-white">
              <Icon size={18} className="text-yellow-300" /> {title}
            </h2>
            <p className="mt-1 text-xs text-slate-500">{meta}</p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={downloadJson}
              className="rounded-lg px-3 py-2 text-xs font-medium text-slate-300 hover:text-white"
              style={{ border: "1px solid rgba(255,255,255,0.12)" }}>
              Export JSON
            </button>
            <button type="button" onClick={onRescan}
              className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-950"
              style={{ background: "linear-gradient(90deg,#22d3ee,#2dd4bf)" }}>
              Run again
            </button>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {order.map((sev) =>
            summary[sev] ? (
              <span key={sev} className="rounded-full px-3 py-1 text-xs font-semibold"
                style={{ color: SEVERITY[sev].color, background: SEVERITY[sev].bg, border: `1px solid ${SEVERITY[sev].border}` }}>
                {summary[sev]} {SEVERITY[sev].label}
              </span>
            ) : null
          )}
          {findings.length === 0 && <span className="text-sm text-emerald-300">{emptyText}</span>}
        </div>
      </SectionCard>
      {findings.length > 0 && (
        <div className="space-y-3">
          {findings.map((f, i) => <FindingCard key={i} finding={f} />)}
        </div>
      )}
    </div>
  );
}

function MoneyCardShell({ finding, children }) {
  return (
    <div className="rounded-xl p-4" style={{ background: "rgba(2,6,16,0.55)", border: "1px solid rgba(255,255,255,0.07)" }}>
      <div className="mb-2 flex items-start justify-between gap-3">
        <h4 className="text-sm font-bold text-white">{finding.title}</h4>
        <SeverityPill severity={finding.severity} />
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px]">
        <span className="rounded px-1.5 py-0.5 font-mono text-yellow-200/90" style={{ background: "rgba(234,179,8,0.1)" }}>{finding.endpoint}</span>
      </div>
      <p className="mb-3 text-xs leading-relaxed text-slate-400">{finding.description}</p>
      {children}
      <div className="mt-3 flex items-start gap-2 text-xs text-emerald-200/80">
        <CheckCircle2 size={13} className="mt-0.5 flex-shrink-0 text-emerald-400" />
        <span><span className="font-semibold text-emerald-300">Fix: </span>{finding.remediation}</span>
      </div>
      <div className="mt-2 text-[10px] uppercase tracking-wider text-slate-600">{finding.owasp}</div>
    </div>
  );
}

function AmountFindingCard({ finding }) {
  const ev = finding.evidence || {};
  return (
    <MoneyCardShell finding={finding}>
      <div className="space-y-1 rounded-lg p-3 font-mono text-[11px] text-slate-300"
        style={{ background: "rgba(0,0,0,0.35)", border: "1px solid rgba(255,255,255,0.06)" }}>
        <div className="break-all text-yellow-200/90">{ev.request}</div>
        <div className="text-slate-500">sent value: {ev.sent_value} · baseline HTTP {ev.baseline_status} → variant HTTP {ev.variant_status}</div>
        {ev.note && <div className="break-all text-slate-400">{ev.note}</div>}
      </div>
    </MoneyCardShell>
  );
}

function IdempotencyFindingCard({ finding }) {
  const ev = finding.evidence || {};
  const breakdown = ev.status_breakdown || {};
  return (
    <MoneyCardShell finding={finding}>
      <div className="space-y-1 rounded-lg p-3 font-mono text-[11px] text-slate-300"
        style={{ background: "rgba(0,0,0,0.35)", border: "1px solid rgba(255,255,255,0.06)" }}>
        <div className="break-all text-yellow-200/90">{ev.request}</div>
        <div className="text-slate-500">
          {ev.success_count}/{ev.replays} replays succeeded · {ev.distinct_resources} distinct resource(s)
          {ev.idempotency_header ? ` · key: ${ev.idempotency_header}` : " · no idempotency key"}
        </div>
        {Object.keys(breakdown).length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {Object.entries(breakdown).map(([code, n]) => (
              <span key={code} className="rounded px-1.5 py-0.5 text-slate-300" style={{ background: "rgba(255,255,255,0.05)" }}>
                {n}× {code}
              </span>
            ))}
          </div>
        )}
        {ev.note && <div className="break-all pt-1 text-slate-400">{ev.note}</div>}
      </div>
    </MoneyCardShell>
  );
}

function AmountReport({ result, onRescan }) {
  const tested = (result.operations_tested || []).length;
  const n = (result.findings || []).length;
  const meta = `${tested} operation${tested === 1 ? "" : "s"} tested · ${result.checks_passed}/${result.checks_total} validated · ${n} finding${n === 1 ? "" : "s"} · ${String(result.environment || "").toUpperCase()}`;
  return (
    <MoneyScanReport
      result={result} title="Amount validation scan" icon={Coins}
      filename="flasqo-shield-amount-report.json"
      emptyText="No amount-validation gaps — tampered amounts were rejected."
      meta={meta} findingCard={AmountFindingCard} onRescan={onRescan}
    />
  );
}

function IdempotencyReport({ result, onRescan }) {
  const tested = (result.operations_tested || []).length;
  const n = (result.findings || []).length;
  const meta = `${tested} operation${tested === 1 ? "" : "s"} tested · ${result.checks_passed}/${result.checks_total} idempotent · ${n} finding${n === 1 ? "" : "s"} · ${String(result.environment || "").toUpperCase()}`;
  return (
    <MoneyScanReport
      result={result} title="Idempotency / replay scan" icon={FileText}
      filename="flasqo-shield-idempotency-report.json"
      emptyText="No double-charge on replay — the endpoint is idempotent."
      meta={meta} findingCard={IdempotencyFindingCard} onRescan={onRescan}
    />
  );
}

// ── Mass assignment (API3) ───────────────────────────────────────────────────

function MassAssignOpRow({ op, index, onChange, onRemove, canRemove }) {
  return (
    <OpRowShell index={index} onRemove={onRemove} canRemove={canRemove}>
      <label className="block">
        <span className="mb-1 block text-[11px] text-slate-500">Create endpoint (POST collection path)</span>
        <TextInput value={op.collectionPath} onChange={(e) => onChange({ collectionPath: e.target.value })}
          placeholder="/users" autoComplete="off" spellCheck={false} />
      </label>
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-[11px] text-slate-500">Read-back template (optional)</span>
          <TextInput value={op.objectTemplate} onChange={(e) => onChange({ objectTemplate: e.target.value })}
            placeholder={"/users/{id}"} autoComplete="off" spellCheck={false} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] text-slate-500">Extra fields (optional, comma-separated)</span>
          <TextInput value={op.extraFieldsText} onChange={(e) => onChange({ extraFieldsText: e.target.value })}
            placeholder="internal_flag, tier" autoComplete="off" spellCheck={false} />
        </label>
      </div>
      <div className="mt-2">
        <span className="mb-1 block text-[11px] text-slate-500">Valid create body (JSON) — sensitive fields are injected on top</span>
        <textarea value={op.createBodyText} onChange={(e) => onChange({ createBodyText: e.target.value })}
          rows={2} spellCheck={false} placeholder={'{ "name": "test", "email": "t@example.com" }'}
          className="w-full rounded-lg px-3 py-2 font-mono text-xs text-slate-200"
          style={{ background: "rgba(2,6,16,0.6)", border: "1px solid rgba(255,255,255,0.1)" }} />
      </div>
    </OpRowShell>
  );
}

function MassAssignFindingCard({ finding }) {
  const ev = finding.evidence || {};
  return (
    <MoneyCardShell finding={finding}>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px]">
        <span className="rounded px-1.5 py-0.5 font-mono text-violet-200/90"
              style={{ background: "rgba(139,92,246,0.14)" }}>{ev.field}</span>
        <span className="text-slate-400">
          {ev.detection === "persisted" ? "persisted (read-back confirmed)" : "reflected in response"}
        </span>
      </div>
      <div className="space-y-1 rounded-lg p-3 font-mono text-[11px] text-slate-300"
           style={{ background: "rgba(0,0,0,0.35)", border: "1px solid rgba(255,255,255,0.06)" }}>
        <div className="break-all text-violet-200/90">{ev.request}</div>
        <div className="text-slate-500">sent {ev.field}={ev.sent_value} · create HTTP {ev.create_status}</div>
        {ev.note && <div className="break-all text-slate-400">{ev.note}</div>}
      </div>
    </MoneyCardShell>
  );
}

function MassAssignReport({ result, onRescan }) {
  const tested = (result.operations_tested || []).length;
  const n = (result.findings || []).length;
  const meta = `${tested} endpoint${tested === 1 ? "" : "s"} tested · ${result.checks_passed}/${result.checks_total} clean · ${n} finding${n === 1 ? "" : "s"} · ${String(result.environment || "").toUpperCase()}`;
  return (
    <MoneyScanReport
      result={result} title="Mass assignment scan (API3)" icon={KeyRound}
      filename="flasqo-shield-mass-assignment-report.json"
      emptyText="No mass-assignment gaps — injected sensitive fields were not bound."
      meta={meta} findingCard={MassAssignFindingCard} onRescan={onRescan}
    />
  );
}

// ── Broken authentication (API2) ─────────────────────────────────────────────

function AuthEpRow({ ep, index, onChange, onRemove, canRemove }) {
  return (
    <OpRowShell index={index} onRemove={onRemove} canRemove={canRemove}>
      <div className="flex gap-2">
        <select
          value={ep.method || "GET"}
          onChange={(e) => onChange({ method: e.target.value })}
          className="rounded-lg px-2 py-2 text-sm text-slate-200"
          style={{ background: "rgba(2,6,16,0.6)", border: "1px solid rgba(255,255,255,0.1)" }}
          aria-label="Method"
        >
          {["GET", "HEAD"].map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
        <TextInput
          value={ep.path}
          onChange={(e) => onChange({ path: e.target.value })}
          placeholder="/api/me"
          autoComplete="off"
          spellCheck={false}
        />
      </div>
      <p className="mt-1 text-[11px] text-slate-500">
        A protected endpoint that should require authentication (read-only probe).
      </p>
    </OpRowShell>
  );
}

function AuthFindingCard({ finding }) {
  const ev = finding.evidence || {};
  return (
    <MoneyCardShell finding={finding}>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px]">
        <span className="rounded px-1.5 py-0.5 font-mono text-emerald-200/90"
              style={{ background: "rgba(16,185,129,0.14)" }}>{ev.variant}</span>
        {ev.object_match && (
          <span className="text-slate-400">same object as the authenticated baseline</span>
        )}
      </div>
      <div className="space-y-1 rounded-lg p-3 font-mono text-[11px] text-slate-300"
           style={{ background: "rgba(0,0,0,0.35)", border: "1px solid rgba(255,255,255,0.06)" }}>
        <div className="break-all text-emerald-200/90">{ev.request}</div>
        <div className="text-slate-500">authenticated HTTP {ev.baseline_status} → variant HTTP {ev.variant_status}</div>
        {ev.note && <div className="break-all text-slate-400">{ev.note}</div>}
      </div>
    </MoneyCardShell>
  );
}

function AuthReport({ result, onRescan }) {
  const tested = (result.endpoints_tested || []).length;
  const n = (result.findings || []).length;
  const meta = `${tested} endpoint${tested === 1 ? "" : "s"} tested · ${result.checks_passed}/${result.checks_total} enforced · ${n} finding${n === 1 ? "" : "s"} · ${String(result.environment || "").toUpperCase()}`;
  return (
    <MoneyScanReport
      result={result} title="Authentication scan (API2)" icon={Lock}
      filename="flasqo-shield-auth-report.json"
      emptyText="No broken-authentication gaps — every endpoint rejected missing and invalid credentials."
      meta={meta} findingCard={AuthFindingCard} onRescan={onRescan}
    />
  );
}

// ── Unrestricted resource consumption (API4) ─────────────────────────────────

function RateOpRow({ op, index, onChange, onRemove, canRemove }) {
  return (
    <OpRowShell index={index} onRemove={onRemove} canRemove={canRemove}>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
        <label className="block">
          <span className="mb-1 block text-[11px] text-slate-500">Endpoint to burst (GET)</span>
          <TextInput value={op.path} onChange={(e) => onChange({ path: e.target.value })}
            placeholder="/api/items" autoComplete="off" spellCheck={false} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] text-slate-500">Burst (max 50)</span>
          <TextInput type="number" min={2} max={50} value={op.burst}
            onChange={(e) => onChange({ burst: e.target.value })}
            className="w-24" />
        </label>
      </div>
    </OpRowShell>
  );
}

function PageOpRow({ op, index, onChange, onRemove, canRemove }) {
  return (
    <OpRowShell index={index} onRemove={onRemove} canRemove={canRemove}>
      <label className="block">
        <span className="mb-1 block text-[11px] text-slate-500">Collection endpoint (GET list)</span>
        <TextInput value={op.collectionPath} onChange={(e) => onChange({ collectionPath: e.target.value })}
          placeholder="/api/items" autoComplete="off" spellCheck={false} />
      </label>
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-[11px] text-slate-500">Page-size param</span>
          <TextInput value={op.limitParam} onChange={(e) => onChange({ limitParam: e.target.value })}
            placeholder="limit" autoComplete="off" spellCheck={false} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] text-slate-500">Large value to request</span>
          <TextInput type="number" min={1000} value={op.hugeValue}
            onChange={(e) => onChange({ hugeValue: e.target.value })} />
        </label>
      </div>
    </OpRowShell>
  );
}

function ResourceFindingCard({ finding }) {
  const ev = finding.evidence || {};
  const breakdown = ev.status_breakdown || {};
  return (
    <MoneyCardShell finding={finding}>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px]">
        <span className="rounded px-1.5 py-0.5 font-mono text-orange-200/90"
              style={{ background: "rgba(249,115,22,0.14)" }}>
          {finding.check === "pagination" ? "pagination" : "rate limit"}
        </span>
      </div>
      <div className="space-y-1 rounded-lg p-3 font-mono text-[11px] text-slate-300"
           style={{ background: "rgba(0,0,0,0.35)", border: "1px solid rgba(255,255,255,0.06)" }}>
        <div className="break-all text-orange-200/90">{ev.request}</div>
        {ev.detail && <div className="break-all text-slate-400">{ev.detail}</div>}
        {Object.keys(breakdown).length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {Object.entries(breakdown).map(([code, n]) => (
              <span key={code} className="rounded px-1.5 py-0.5 text-slate-300" style={{ background: "rgba(255,255,255,0.05)" }}>
                {n}× {code}
              </span>
            ))}
          </div>
        )}
      </div>
    </MoneyCardShell>
  );
}

function ResourceReport({ result, onRescan }) {
  const tested = (result.operations_tested || []).length;
  const n = (result.findings || []).length;
  const meta = `${tested} operation${tested === 1 ? "" : "s"} tested · ${result.checks_passed}/${result.checks_total} limited · ${n} finding${n === 1 ? "" : "s"} · ${String(result.environment || "").toUpperCase()}`;
  return (
    <MoneyScanReport
      result={result} title="Resource consumption scan (API4)" icon={Gauge}
      filename="flasqo-shield-resource-report.json"
      emptyText="No resource-consumption gaps — endpoints were rate-limited and page sizes were capped."
      meta={meta} findingCard={ResourceFindingCard} onRescan={onRescan}
    />
  );
}

// ── Broken function level authorization (API5) ───────────────────────────────

function BflaOpRow({ op, index, allowDestructive, onChange, onRemove, canRemove }) {
  const isWrite = !["GET", "HEAD"].includes((op.method || "GET").toUpperCase());
  return (
    <OpRowShell index={index} onRemove={onRemove} canRemove={canRemove}>
      <div className="flex gap-2">
        <select
          value={op.method || "GET"}
          onChange={(e) => onChange({ method: e.target.value })}
          className="rounded-lg px-2 py-2 text-sm text-slate-200"
          style={{ background: "rgba(2,6,16,0.6)", border: "1px solid rgba(255,255,255,0.1)" }}
          aria-label="Method"
        >
          {["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"].map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
        <TextInput
          value={op.path}
          onChange={(e) => onChange({ path: e.target.value })}
          placeholder="/admin/users"
          autoComplete="off"
          spellCheck={false}
        />
      </div>
      {isWrite && (
        <>
          <div className="mt-2">
            <span className="mb-1 block text-[11px] text-slate-500">Body for the write op (JSON, optional)</span>
            <textarea value={op.bodyText} onChange={(e) => onChange({ bodyText: e.target.value })}
              rows={2} spellCheck={false} placeholder={'{ "user_id": 1, "role": "admin" }'}
              className="w-full rounded-lg px-3 py-2 font-mono text-xs text-slate-200"
              style={{ background: "rgba(2,6,16,0.6)", border: "1px solid rgba(255,255,255,0.1)" }} />
          </div>
          {!allowDestructive && (
            <p className="mt-1 text-[11px] text-amber-400/80">
              Write method — runs only with destructive tests enabled on a staging target;
              it executes a real admin action and is not undone.
            </p>
          )}
        </>
      )}
    </OpRowShell>
  );
}

function BflaFindingCard({ finding }) {
  const ev = finding.evidence || {};
  return (
    <MoneyCardShell finding={finding}>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px]">
        <span className="rounded px-1.5 py-0.5 font-mono text-indigo-200/90"
              style={{ background: "rgba(99,102,241,0.14)" }}>{ev.actor_label}</span>
        {ev.object_match && <span className="text-slate-400">same data as the admin baseline</span>}
      </div>
      <div className="space-y-1 rounded-lg p-3 font-mono text-[11px] text-slate-300"
           style={{ background: "rgba(0,0,0,0.35)", border: "1px solid rgba(255,255,255,0.06)" }}>
        <div className="break-all text-indigo-200/90">{ev.request}</div>
        <div className="text-slate-500">
          {ev.admin_status ? `admin HTTP ${ev.admin_status} → ` : ""}actor ({ev.actor_label}) HTTP {ev.actor_status}
        </div>
        {ev.note && <div className="break-all text-slate-400">{ev.note}</div>}
      </div>
    </MoneyCardShell>
  );
}

function BflaReport({ result, onRescan }) {
  const tested = (result.operations_tested || []).length;
  const n = (result.findings || []).length;
  const meta = `${tested} operation${tested === 1 ? "" : "s"} tested · ${result.checks_passed}/${result.checks_total} gated · ${n} finding${n === 1 ? "" : "s"} · ${String(result.environment || "").toUpperCase()}`;
  return (
    <MoneyScanReport
      result={result} title="Function-level authz scan (API5)" icon={UserCog}
      filename="flasqo-shield-bfla-report.json"
      emptyText="No function-level gaps — privileged operations rejected lesser and anonymous callers."
      meta={meta} findingCard={BflaFindingCard} onRescan={onRescan}
    />
  );
}

// ── Server-side request forgery (API7) ───────────────────────────────────────

function SsrfOpRow({ op, index, onChange, onRemove, canRemove }) {
  const loc = op.urlLocation || "body";
  const fieldLabel = loc === "body" ? "Body field (dot-path)" : loc === "query" ? "Query parameter" : "Header name";
  const fieldPlaceholder = loc === "body" ? "url  (or data.callbackUrl)" : loc === "query" ? "target" : "X-Callback-Url";
  return (
    <OpRowShell index={index} onRemove={onRemove} canRemove={canRemove}>
      <div className="flex gap-2">
        <select
          value={op.method || "POST"}
          onChange={(e) => onChange({ method: e.target.value })}
          className="rounded-lg px-2 py-2 text-sm text-slate-200"
          style={{ background: "rgba(2,6,16,0.6)", border: "1px solid rgba(255,255,255,0.1)" }}
          aria-label="Method"
        >
          {["POST", "PUT", "PATCH", "GET", "DELETE"].map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
        <TextInput
          value={op.path}
          onChange={(e) => onChange({ path: e.target.value })}
          placeholder="/webhooks"
          autoComplete="off"
          spellCheck={false}
        />
      </div>
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-[11px] text-slate-500">Where the URL goes</span>
          <select
            value={loc}
            onChange={(e) => onChange({ urlLocation: e.target.value })}
            className="w-full rounded-lg px-2 py-2 text-sm text-slate-200"
            style={{ background: "rgba(2,6,16,0.6)", border: "1px solid rgba(255,255,255,0.1)" }}
          >
            <option value="body">Request body</option>
            <option value="query">Query string</option>
            <option value="header">Header</option>
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] text-slate-500">{fieldLabel}</span>
          <TextInput
            value={op.urlField}
            onChange={(e) => onChange({ urlField: e.target.value })}
            placeholder={fieldPlaceholder}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
      </div>
      {loc === "body" && (
        <div className="mt-2">
          <span className="mb-1 block text-[11px] text-slate-500">Base body (JSON, optional — the URL is injected into it)</span>
          <textarea value={op.bodyText} onChange={(e) => onChange({ bodyText: e.target.value })}
            rows={2} spellCheck={false} placeholder={'{ "event": "ping" }'}
            className="w-full rounded-lg px-3 py-2 font-mono text-xs text-slate-200"
            style={{ background: "rgba(2,6,16,0.6)", border: "1px solid rgba(255,255,255,0.1)" }} />
        </div>
      )}
    </OpRowShell>
  );
}

function SsrfFindingCard({ finding }) {
  const ev = finding.evidence || {};
  const oob = finding.verdict === "ssrf_oob";
  return (
    <MoneyCardShell finding={finding}>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px]">
        <span className="rounded px-1.5 py-0.5 font-mono text-rose-200/90"
              style={{ background: "rgba(244,63,94,0.14)" }}>
          {oob ? "out-of-band confirmed" : "in-band suspected"}
        </span>
        {ev.inject_location && <span className="font-mono text-slate-400">{ev.inject_location}</span>}
      </div>
      <div className="space-y-1 rounded-lg p-3 font-mono text-[11px] text-slate-300"
           style={{ background: "rgba(0,0,0,0.35)", border: "1px solid rgba(255,255,255,0.06)" }}>
        <div className="break-all text-rose-200/90">{ev.request}</div>
        {oob ? (
          <div className="text-slate-500">
            callback received{ev.callback_source ? ` from ${ev.callback_source}` : ""}
            {ev.callback_latency_ms ? ` in ${ev.callback_latency_ms} ms` : ""}
          </div>
        ) : (
          <div className="text-slate-500">
            external probe HTTP {ev.external_status} → internal probe HTTP {ev.internal_status}
          </div>
        )}
        {ev.note && <div className="break-all text-slate-400">{ev.note}</div>}
      </div>
    </MoneyCardShell>
  );
}

function SsrfReport({ result, onRescan }) {
  const tested = (result.operations_tested || []).length;
  const n = (result.findings || []).length;
  const meta = `${tested} operation${tested === 1 ? "" : "s"} tested · ${result.checks_passed}/${result.checks_total} safe · ${n} finding${n === 1 ? "" : "s"} · ${String(result.environment || "").toUpperCase()}`;
  return (
    <MoneyScanReport
      result={result} title="Server-side request forgery scan (API7)" icon={Radio}
      filename="flasqo-shield-ssrf-report.json"
      emptyText="No SSRF — URL-accepting operations did not call back and showed no internal-fetch differential."
      meta={meta} findingCard={SsrfFindingCard} onRescan={onRescan}
    />
  );
}

// ── Improper inventory management (API9) ─────────────────────────────────────

function InvVersionRow({ row, index, onChange, onRemove, canRemove }) {
  return (
    <OpRowShell index={index} onRemove={onRemove} canRemove={canRemove}>
      <TextInput
        value={row.pathTemplate}
        onChange={(e) => onChange({ pathTemplate: e.target.value })}
        placeholder="/{v}/users"
        autoComplete="off"
        spellCheck={false}
      />
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-[11px] text-slate-500">Current version</span>
          <TextInput value={row.current} onChange={(e) => onChange({ current: e.target.value })}
            placeholder="v3" autoComplete="off" spellCheck={false} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] text-slate-500">Known versions (comma-separated)</span>
          <TextInput value={row.known} onChange={(e) => onChange({ known: e.target.value })}
            placeholder="v1, v2, v3" autoComplete="off" spellCheck={false} />
        </label>
      </div>
    </OpRowShell>
  );
}

function InvEndpointRow({ row, index, onChange, onRemove, canRemove }) {
  return (
    <OpRowShell index={index} onRemove={onRemove} canRemove={canRemove}>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-[11px] text-slate-500">Documented paths (one per line)</span>
          <textarea value={row.documented} onChange={(e) => onChange({ documented: e.target.value })}
            rows={3} spellCheck={false} placeholder={"/users\n/orders"}
            className="w-full rounded-lg px-3 py-2 font-mono text-xs text-slate-200"
            style={{ background: "rgba(2,6,16,0.6)", border: "1px solid rgba(255,255,255,0.1)" }} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] text-slate-500">Candidate paths to probe (optional)</span>
          <textarea value={row.candidates} onChange={(e) => onChange({ candidates: e.target.value })}
            rows={3} spellCheck={false} placeholder={"/internal\n/beta\n/legacy"}
            className="w-full rounded-lg px-3 py-2 font-mono text-xs text-slate-200"
            style={{ background: "rgba(2,6,16,0.6)", border: "1px solid rgba(255,255,255,0.1)" }} />
        </label>
      </div>
    </OpRowShell>
  );
}

function InventoryFindingCard({ finding }) {
  const ev = finding.evidence || {};
  return (
    <MoneyCardShell finding={finding}>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px]">
        <span className="rounded px-1.5 py-0.5 font-mono text-teal-200/90"
              style={{ background: "rgba(45,212,191,0.14)" }}>
          {finding.check === "version" ? "version" : "endpoint"}
        </span>
        <span className="font-mono text-slate-400">{finding.verdict}</span>
      </div>
      <div className="space-y-1 rounded-lg p-3 font-mono text-[11px] text-slate-300"
           style={{ background: "rgba(0,0,0,0.35)", border: "1px solid rgba(255,255,255,0.06)" }}>
        <div className="break-all text-teal-200/90">{ev.request}</div>
        <div className="text-slate-500">
          HTTP {ev.status}{ev.control_status ? ` · control HTTP ${ev.control_status}` : ""}
        </div>
        {ev.note && <div className="break-all text-slate-400">{ev.note}</div>}
      </div>
    </MoneyCardShell>
  );
}

function InventoryReport({ result, onRescan }) {
  const tested = (result.probes_tested || []).length;
  const n = (result.findings || []).length;
  const meta = `${tested} inventor${tested === 1 ? "y" : "ies"} checked · ${result.checks_passed}/${result.checks_total} clean · ${n} finding${n === 1 ? "" : "s"} · ${String(result.environment || "").toUpperCase()}`;
  return (
    <MoneyScanReport
      result={result} title="API inventory scan (API9)" icon={Boxes}
      filename="flasqo-shield-inventory-report.json"
      emptyText="No inventory drift — no deprecated/undocumented versions and no shadow endpoints found."
      meta={meta} findingCard={InventoryFindingCard} onRescan={onRescan}
    />
  );
}

// ── Unsafe consumption of third-party APIs (API10) ───────────────────────────

function ConsumeFindingCard({ finding }) {
  const ev = finding.evidence || {};
  const redirect = finding.check === "redirect";
  return (
    <MoneyCardShell finding={finding}>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px]">
        <span className="rounded px-1.5 py-0.5 font-mono text-amber-200/90"
              style={{ background: "rgba(251,191,36,0.14)" }}>
          {redirect ? "redirect followed" : "upstream reflected"}
        </span>
        {ev.inject_location && <span className="font-mono text-slate-400">{ev.inject_location}</span>}
      </div>
      <div className="space-y-1 rounded-lg p-3 font-mono text-[11px] text-slate-300"
           style={{ background: "rgba(0,0,0,0.35)", border: "1px solid rgba(255,255,255,0.06)" }}>
        <div className="break-all text-amber-200/90">{ev.request}</div>
        <div className="text-slate-500">
          target HTTP {ev.target_status}
          {redirect ? " · followed upstream 302" : " · echoed upstream marker"}
        </div>
        {ev.note && <div className="break-all text-slate-400">{ev.note}</div>}
      </div>
    </MoneyCardShell>
  );
}

function ConsumeReport({ result, onRescan }) {
  const tested = (result.operations_tested || []).length;
  const n = (result.findings || []).length;
  const meta = `${tested} operation${tested === 1 ? "" : "s"} tested · ${result.checks_passed}/${result.checks_total} safe · ${n} finding${n === 1 ? "" : "s"} · ${String(result.environment || "").toUpperCase()}`;
  return (
    <MoneyScanReport
      result={result} title="Third-party consumption scan (API10)" icon={Network}
      filename="flasqo-shield-consume-report.json"
      emptyText="No unsafe consumption — upstream redirects were not followed and upstream content was not reflected."
      meta={meta} findingCard={ConsumeFindingCard} onRescan={onRescan}
    />
  );
}

// ── Saved scans (vault) ──────────────────────────────────────────────────────

function VaultPanel({ entries, loading, error, name, setName, onSave, canSave, onRun, onDelete, runningId }) {
  return (
    <SectionCard>
      <div className="mb-1 flex items-center gap-2">
        <Lock size={16} className="text-cyan-300" />
        <h3 className="text-sm font-bold text-white">Saved scans</h3>
      </div>
      <p className="mb-4 text-xs text-slate-400">
        Save this configuration — target and identities, with secrets encrypted on
        the server — and re-run it later without re-entering credentials. Saved
        re-runs are read-only (no destructive tests).
      </p>

      <div className="mb-4 flex gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name this config (e.g. Staging orders API)"
          className="flex-1 rounded-lg px-3 py-2 text-sm text-slate-200"
          style={{ background: "rgba(2,6,16,0.6)", border: "1px solid rgba(255,255,255,0.1)" }}
        />
        <button
          type="button"
          onClick={onSave}
          disabled={!canSave}
          className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-950 disabled:opacity-40"
          style={{ background: "linear-gradient(90deg,#22d3ee,#2dd4bf)" }}
          title={!canSave ? "Enter a name, a valid target, and at least two accounts with credentials" : "Save this config (encrypted)"}
        >
          Save
        </button>
      </div>

      {error && (
        <div className="mb-3 flex items-start gap-2 rounded-lg p-3 text-xs text-red-300"
             style={{ background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.25)" }}>
          <AlertTriangle size={14} className="mt-0.5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <p className="text-xs text-slate-500">Loading saved scans…</p>
      ) : entries.length === 0 ? (
        <p className="text-xs text-slate-500">No saved scans yet.</p>
      ) : (
        <div className="space-y-2">
          {entries.map((e) => (
            <div
              key={e.entry_id}
              className="flex items-center justify-between gap-3 rounded-lg p-3"
              style={{ background: "rgba(2,6,16,0.5)", border: "1px solid rgba(255,255,255,0.06)" }}
            >
              <div className="min-w-0">
                <div className="truncate text-sm font-medium text-white">{e.name}</div>
                <div className="truncate text-[11px] text-slate-500">
                  {e.target} · {(e.identity_labels || []).join(", ")}
                </div>
              </div>
              <div className="flex flex-shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => onRun(e.entry_id)}
                  disabled={runningId === e.entry_id}
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-950 disabled:opacity-50"
                  style={{ background: "linear-gradient(90deg,#22d3ee,#2dd4bf)" }}
                >
                  {runningId === e.entry_id ? (
                    <>
                      <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-slate-900/40 border-t-slate-900" />
                      Running…
                    </>
                  ) : (
                    <>
                      <PlayCircle size={13} /> Run
                    </>
                  )}
                </button>
                <button type="button" onClick={() => onDelete(e.entry_id)}
                        className="text-slate-500 hover:text-red-400" aria-label="Delete saved scan">
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  );
}
