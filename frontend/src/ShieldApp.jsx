import React, { useState, useMemo, useCallback, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  ShieldCheck, ShieldAlert, Lock, Globe, Users, FileSearch,
  PlayCircle, FileText, CheckCircle2, AlertTriangle,
  Eye, EyeOff, Plus, Trash2, ArrowRight, Info, Zap, Coins, KeyRound, Gauge, UserCog, Radio, Boxes, Network,
} from "lucide-react";
// Every Shield backend call goes through apiFetch so the Bearer token is
// attached automatically and never hardcoded.
import { apiFetch } from "./lib/api.js";
import Page from "./shell/Page.jsx";
import { useShellSidebar } from "./shell/ShellContext";
import { Badge, Tabs } from "./ui";
import ShieldFullReportPanel from "./components/ShieldFullReportPanel.jsx";

/*
 * ShieldApp — Flasqo Shield (M1 shell + M2 engine)
 * ────────────────────────────────────────────────────────────────────────────
 * The API security tester. Four setup pages (target, ownership, test accounts,
 * scope and consent), then one page per OWASP API Top 10 check holding that
 * check's run button, what it still needs, its settings and its findings, and
 * a full report across every check run. The shell sidebar is the navigator.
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
 *  - Every scan is gated behind ownership verification and consent. A check's
 *    run button stays disabled until what it needs is in place, and the page
 *    lists what is missing. The server is the real gate; this mirrors it.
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
      className={`rounded-md border border-fq-line bg-fq-panel p-4 ${className}`}
    >
      {children}
    </div>
  );
}

function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold tracking-wide text-fq-soft">
        {label}
      </span>
      {children}
      {hint ? <span className="mt-1 block text-[11px] text-fq-muted">{hint}</span> : null}
    </label>
  );
}

function TextInput(props) {
  return (
    <input
      {...props}
      className={`h-8 w-full rounded border border-fq-line-strong bg-fq-app px-2.5 text-[13px] text-fq-text placeholder:text-fq-disabled outline-none focus:border-fq-focus ${props.className || ""}`}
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
        className="h-8 w-full rounded border border-fq-line-strong bg-fq-app px-2.5 pr-9 text-[13px] text-fq-text placeholder:text-fq-disabled outline-none focus:border-fq-focus"
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-fq-muted hover:text-fq-soft"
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

/** Shield's navigator, in the shell sidebar: the setup pages, the ten checks with what each found, and the full report. */
function CoverageList({ status, target, verified, view, onOpen, setupDone, hasReport }) {
  const row = (active) =>
    `flex w-full items-start gap-2 rounded px-1.5 py-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-fq-focus ${
      active ? "bg-fq-selected" : "hover:bg-fq-raised"}`;
  const heading = "px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wide text-fq-muted";
  return (
    <nav aria-label="Shield" className="flex h-full flex-col font-fq text-[13px] text-fq-text">
      <div className="border-b border-fq-line px-3 py-2.5">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-fq-muted">Target</div>
        <div className="mt-1 truncate font-fq-mono text-xs" title={target || undefined}>{target || "Not set"}</div>
        <div className={`mt-1 flex items-center gap-1.5 text-xs ${verified ? "text-fq-pass" : "text-fq-muted"}`}>
          {verified ? <CheckCircle2 size={12} /> : <Lock size={12} />}
          {verified ? "Ownership verified" : "Ownership not verified"}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className={heading}>Setup</div>
        <ul className="px-1.5" data-testid="shield-setup">
          {STEPS.map((step) => (
            <li key={step.id}>
              <button type="button" aria-current={view === step.id ? "page" : undefined} onClick={() => onOpen(step.id)} className={row(view === step.id)}>
                <span className="mt-0.5 flex w-4 flex-shrink-0 justify-center">
                  {setupDone[step.id]
                    ? <CheckCircle2 size={13} className="text-fq-pass" aria-label="Done" />
                    : <step.icon size={13} className="text-fq-muted" aria-hidden="true" />}
                </span>
                <span className="min-w-0 flex-1 text-xs leading-snug">{step.label}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className={heading}>OWASP API Top 10</div>
        <ul className="px-1.5 pb-2" data-testid="shield-coverage">
          {SHIELD_COVERAGE.map((item) => {
            const st = status[item.code];
            return (
              <li key={item.code}>
                <button type="button" title={item.note} aria-current={view === item.code ? "page" : undefined} onClick={() => onOpen(item.code)} className={row(view === item.code)}>
                  <span className="mt-px w-10 flex-shrink-0 font-fq-mono text-[11px] text-fq-shield">{item.code}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs leading-snug">{item.name}</span>
                    <span className={`block text-[11px] leading-snug ${!st ? "text-fq-muted" : st.findings ? "text-fq-fail" : "text-fq-pass"}`}>
                      {!st ? "Not run" : st.findings ? `${st.findings} finding${st.findings === 1 ? "" : "s"}` : "No findings"}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <ul className="border-t border-fq-line px-1.5 py-1.5">
          <li>
            <button type="button" aria-current={view === "report" ? "page" : undefined} onClick={() => onOpen("report")} className={row(view === "report")}>
              <span className="mt-0.5 flex w-4 flex-shrink-0 justify-center"><FileText size={13} className="text-fq-muted" aria-hidden="true" /></span>
              <span className="min-w-0 flex-1 text-xs leading-snug">
                Full report
                <span className="block text-[11px] text-fq-muted">{hasReport ? "Export or share" : "Nothing run yet"}</span>
              </span>
            </button>
          </li>
        </ul>
      </div>
      <p className="border-t border-fq-line px-3 py-2 text-[11px] leading-relaxed text-fq-muted">
        Every finding is backed by proof. No response bodies or credentials are stored.
      </p>
    </nav>
  );
}

// ── Setup pages ───────────────────────────────────────────────────────────

const STEPS = [
  { id: "target", label: "Target", icon: Globe },
  { id: "ownership", label: "Ownership", icon: ShieldCheck },
  { id: "accounts", label: "Test accounts", icon: Users },
  { id: "scope", label: "Scope & consent", icon: Lock },
];

// ── Main component ───────────────────────────────────────────────────────────

export default function ShieldApp({ user }) {
  const sidebarElement = useShellSidebar();
  // Which page is open: a setup page (STEPS), a check ("API1"…"API10") or "report".
  const [view, setView] = useState("target");
  const [scanTab, setScanTab] = useState("config");   // findings | config, within a check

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

  const current = { id: view };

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
      setScanTab("findings");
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
      setScanTab("findings");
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
      setScanTab("findings");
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
        setScanTab("findings");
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
        setScanTab("findings");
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
      setScanTab("findings");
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
      setScanTab("findings");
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
      setScanTab("findings");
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
      setScanTab("findings");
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
      setScanTab("findings");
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
      setScanTab("findings");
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
      setScanTab("findings");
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
      setScanTab("findings");
    } catch (e) {
      setScanError(e.message || "The saved scan could not be run.");
    } finally {
      setVaultRunningId(null);
    }
  }, []);

  // Load saved scans when the page that lists them (API1) opens.
  useEffect(() => {
    if (current.id === "API1") loadVault();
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
      <div className="flex min-h-[var(--fq-page-h)] items-center justify-center bg-fq-app font-fq text-[13px] text-fq-muted">
        <div className="text-center">
          <ShieldAlert size={28} className="mx-auto mb-3 text-fq-muted" />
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

  // What each of the ten checks has found so far, for the sidebar.
  const tally = (...results) => {
    const ran = results.filter(Boolean);
    return ran.length ? { findings: ran.reduce((n, r) => n + (r.findings?.length || 0), 0) } : null;
  };
  const coverageStatus = {
    API1: tally(bolaResult), API2: tally(authResult), API3: tally(massResult), API4: tally(resourceResult),
    API5: tally(bflaResult), API6: tally(moneyResult, amountResult, idemResult), API7: tally(ssrfResult),
    API8: tally(result), API9: tally(inventoryResult), API10: tally(consumeResult),
  };

  // ── One page per check ────────────────────────────────────────────────────
  // Each entry holds that check's run buttons, settings and findings. The
  // buttons carry the same enabling conditions as before; the server enforces
  // every gate again whatever the page shows.
  const credCount = accounts.filter((a) => a.secret.trim()).length;
  const need = {
    target: { label: "Target", ok: targetInfo.ok, go: "target" },
    owner: { label: "Ownership verified", ok: ownershipConfirmed, go: "ownership" },
    one: { label: "A test account", ok: credCount >= 1, go: "accounts" },
    two: { label: "Two test accounts", ok: credCount >= 2, go: "accounts" },
    consent: { label: "Consent", ok: consent, go: "scope" },
    staging: { label: "Not production", ok: environment !== "production", go: "scope" },
    destructive: { label: "Destructive tests allowed", ok: allowDestructive, go: "scope" },
  };
  const here = (label, ok) => ({ label, ok, go: "config" });
  const rescan = () => setScanTab("config");
  const scanViews = {
    API1: {
      safety: "Read tests are safe anywhere; write tests need destructive tests on a non-production target",
      needs: [need.target, need.owner, need.two, need.consent],
      results: [bolaResult],
      runs: (<>
              <button
                type="button"
                onClick={runBolaScan}
                disabled={
                  scanning || !consent || !targetInfo.ok || !ownershipConfirmed ||
                  accounts.filter((a) => a.secret.trim()).length < 2
                }
                className="inline-flex h-8 w-full items-center gap-2 rounded border px-3 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 border-fq-line-strong bg-fq-raised text-fq-text hover:bg-fq-selected"
                title={
                  !ownershipConfirmed ? "Verify ownership first (Ownership step)"
                  : accounts.filter((a) => a.secret.trim()).length < 2 ? "Add at least two accounts with credentials"
                  : !consent ? "Consent required (Scope & consent step)"
                  : "Run the multi-identity authorization (BOLA/IDOR) scan"
                }
              >
                {scanning && scanKind === "bola" ? (
                  <>
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-fq-line-strong border-t-fq-text" aria-hidden="true" />
                    Scanning…
                  </>
                ) : (
                  <>
                    <Users size={14} /> Run authorization scan (BOLA)
                  </>
                )}
              </button>
      </>),
      config: (<>
        {allowDestructive && environment !== "production" ? (
          <div className="mb-4">
                <label className="mb-1 block text-xs font-medium text-fq-muted">
                  Create bodies for write tests (JSON, keyed by collection path)
                </label>
                <textarea
                  value={mutationBodiesText}
                  onChange={(e) => setMutationBodiesText(e.target.value)}
                  rows={4}
                  spellCheck={false}
                  placeholder={'{\n  "/api/orders": { "item": "test", "amount": 1 },\n  "/accounts/{accountId}/cards": { "pan": "4111111111111111" }\n}'}
                  className="bg-fq-app border border-fq-line-strong w-full rounded px-2.5 py-2 font-fq-mono text-xs text-fq-text"
                />
                <p className="mt-1 text-[11px] text-fq-muted">
                  Needed to run write/delete BOLA: the sample body used to create
                  the throwaway object. Without it, only read-side tests run. For a
                  nested resource, key the body by its templated collection path
                  (e.g. <span className="font-fq-mono">/accounts/{"{accountId}"}/cards</span>).
                </p>
          </div>
        ) : (
          <p className="mb-4 text-xs leading-relaxed text-fq-muted">
            Read-side tests need no settings. To add write and delete tests, allow destructive tests under
            Scope &amp; consent on a non-production target.
          </p>
        )}
      </>),
      extra: (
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
      ),
      findings: bolaResult && <BolaReport result={bolaResult} onRescan={rescan} />,
    },
    API2: {
      safety: "Read-only; safe in any environment",
      needs: [need.target, need.owner, need.one, need.consent, here("A protected endpoint", authEps.some((e) => e.path.trim()))],
      results: [authResult],
      runs: (<>
              <button
                type="button"
                onClick={runAuthScan}
                disabled={
                  scanning || !consent || !targetInfo.ok || !ownershipConfirmed ||
                  accounts.filter((a) => a.secret.trim()).length < 1 ||
                  authEps.filter((e) => e.path.trim()).length < 1
                }
                className="inline-flex h-8 w-full items-center gap-2 rounded border px-3 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 border-fq-line-strong bg-fq-raised text-fq-text hover:bg-fq-selected"
                title={
                  !ownershipConfirmed ? "Verify ownership first (Ownership step)"
                  : accounts.filter((a) => a.secret.trim()).length < 1 ? "Add an account credential (Accounts step)"
                  : authEps.filter((e) => e.path.trim()).length < 1 ? "Add a protected endpoint (Scope & consent)"
                  : "Run the broken-authentication (API2) scan"
                }
              >
                {scanning && scanKind === "auth" ? (
                  <>
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-fq-line-strong border-t-fq-text" aria-hidden="true" />
                    Scanning…
                  </>
                ) : (
                  <>
                    <Lock size={14} /> Run authentication scan
                  </>
                )}
              </button>
      </>),
      config: (<>
            <div
              className="mb-4 rounded border border-fq-line bg-fq-raised p-3"
            >
              <div className="mb-2 flex items-center gap-2">
                <Lock size={14} className="text-fq-pass" />
                <div>
                  <div className="text-[12px] font-semibold text-fq-soft">Broken authentication (API2)</div>
                  <div className="text-[11px] text-fq-muted">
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
                className="border border-fq-line-strong mt-3 inline-flex h-[26px] items-center gap-1.5 rounded px-2.5 text-xs text-fq-text hover:bg-fq-raised"
              >
                <Plus size={13} /> Add protected endpoint
              </button>
            </div>
      </>),
      findings: authResult && <AuthReport result={authResult} onRescan={rescan} />,
    },
    API3: {
      safety: "Creates throwaway objects; needs destructive tests on a non-production target",
      needs: [need.target, need.owner, need.one, need.consent, need.staging, need.destructive,
        here("A collection to test", massOps.some((o) => o.collectionPath.trim()))],
      results: [massResult],
      runs: (<>
              <button
                type="button"
                onClick={runMassAssignScan}
                disabled={
                  scanning || !consent || !allowDestructive || environment === "production" ||
                  !targetInfo.ok || !ownershipConfirmed ||
                  accounts.filter((a) => a.secret.trim()).length < 1 ||
                  massOps.filter((o) => o.collectionPath.trim()).length < 1
                }
                className="inline-flex h-8 w-full items-center gap-2 rounded border px-3 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 border-fq-line-strong bg-fq-raised text-fq-text hover:bg-fq-selected"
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
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-fq-line-strong border-t-fq-text" aria-hidden="true" />
                    Scanning…
                  </>
                ) : (
                  <>
                    <KeyRound size={14} /> Run mass-assignment scan
                  </>
                )}
              </button>
      </>),
      config: allowDestructive && environment !== "production" ? (<>
                <div className="bg-fq-app border border-fq-line mt-4 rounded p-3">
                  <div className="mb-2">
                    <div className="text-[12px] font-semibold text-fq-soft">Mass assignment (API3)</div>
                    <div className="text-[11px] text-fq-muted">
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
                    className="border border-fq-line-strong mt-3 inline-flex h-[26px] items-center gap-1.5 rounded px-2.5 text-xs text-fq-text hover:bg-fq-raised"
                  >
                    <Plus size={13} /> Add create endpoint
                  </button>
                </div>
      </>) : (
        <p className="text-xs leading-relaxed text-fq-muted">
          This scan creates throwaway objects, so its settings appear once destructive tests are allowed under
          Scope &amp; consent on a non-production target.
        </p>
      ),
      findings: massResult && <MassAssignReport result={massResult} onRescan={rescan} />,
    },
    API4: {
      safety: "Bursts traffic; not allowed on production",
      needs: [need.target, need.owner, need.one, need.consent, need.staging,
        here("An endpoint or collection", rateOps.some((o) => o.path.trim()) || pageOps.some((o) => o.collectionPath.trim()))],
      results: [resourceResult],
      runs: (<>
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
                className="inline-flex h-8 w-full items-center gap-2 rounded border px-3 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 border-fq-line-strong bg-fq-raised text-fq-text hover:bg-fq-selected"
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
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-fq-line-strong border-t-fq-text" aria-hidden="true" />
                    Scanning…
                  </>
                ) : (
                  <>
                    <Gauge size={14} /> Run resource-consumption scan
                  </>
                )}
              </button>
      </>),
      config: (<>
            {environment !== "production" && (
              <div
                className="mb-4 rounded border border-fq-line bg-fq-raised p-3"
              >
                <div className="mb-2 flex items-center gap-2">
                  <Gauge size={14} className="text-fq-warn" />
                  <div>
                    <div className="text-[12px] font-semibold text-fq-soft">Resource consumption (API4)</div>
                    <div className="text-[11px] text-fq-muted">
                      Staging only. Fires a small, capped burst to check for missing rate
                      limiting, and requests a huge page size to check for a missing
                      pagination cap. Read-only; disabled on production.
                    </div>
                  </div>
                </div>

                <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-fq-muted">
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
                  className="border border-fq-line-strong mt-2 inline-flex h-[26px] items-center gap-1.5 rounded px-2.5 text-xs text-fq-text hover:bg-fq-raised"
                >
                  <Plus size={13} /> Add rate-limit endpoint
                </button>

                <div className="mb-1 mt-4 text-[11px] font-semibold uppercase tracking-wide text-fq-muted">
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
                  className="border border-fq-line-strong mt-2 inline-flex h-[26px] items-center gap-1.5 rounded px-2.5 text-xs text-fq-text hover:bg-fq-raised"
                >
                  <Plus size={13} /> Add pagination collection
                </button>
              </div>
            )}
        {environment === "production" && (<p className="text-xs leading-relaxed text-fq-muted">Not available on production targets. Switch the environment under Scope &amp; consent to configure it.</p>)}
      </>),
      findings: resourceResult && <ResourceReport result={resourceResult} onRescan={rescan} />,
    },
    API5: {
      safety: "Read operations are safe anywhere; write operations need destructive tests",
      needs: [need.target, need.owner, need.consent, here("A privileged operation", bflaOps.some((o) => o.path.trim())),
        here("A lesser identity", bflaIncludeUnauth || accounts.some((a) => a.secret.trim() && (a.label || a.role) !== bflaAdminLabel))],
      results: [bflaResult],
      runs: (<>
              <button
                type="button"
                onClick={runBflaScan}
                disabled={
                  scanning || !consent || !targetInfo.ok || !ownershipConfirmed ||
                  bflaOps.filter((o) => o.path.trim()).length < 1 ||
                  (accounts.filter((a) => a.secret.trim() && (a.label || a.role) !== bflaAdminLabel).length < 1 &&
                   !bflaIncludeUnauth)
                }
                className="inline-flex h-8 w-full items-center gap-2 rounded border px-3 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 border-fq-line-strong bg-fq-raised text-fq-text hover:bg-fq-selected"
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
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-fq-line-strong border-t-fq-text" aria-hidden="true" />
                    Scanning…
                  </>
                ) : (
                  <>
                    <UserCog size={14} /> Run function-level authz scan
                  </>
                )}
              </button>
      </>),
      config: (<>
            <div
              className="mb-4 rounded border border-fq-line bg-fq-raised p-3"
            >
              <div className="mb-2 flex items-center gap-2">
                <UserCog size={14} className="text-fq-soft" />
                <div>
                  <div className="text-[12px] font-semibold text-fq-soft">Function-level authz (API5)</div>
                  <div className="text-[11px] text-fq-muted">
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
                  <span className="mb-1 block text-[11px] text-fq-muted">Admin baseline account (optional)</span>
                  <select
                    value={bflaAdminLabel}
                    onChange={(e) => setBflaAdminLabel(e.target.value)}
                    className="bg-fq-app border border-fq-line-strong w-full h-8 rounded px-2 text-[13px] text-fq-text"
                  >
                    <option value="">None</option>
                    {accounts.filter((a) => a.secret.trim()).map((a, i) => (
                      <option key={i} value={a.label || a.role}>{a.label || a.role}</option>
                    ))}
                  </select>
                </label>
                <label className="flex items-end gap-2 pb-2 text-[13px] text-fq-soft">
                  <input
                    type="checkbox"
                    checked={bflaIncludeUnauth}
                    onChange={(e) => setBflaIncludeUnauth(e.target.checked)}
                    className="h-4 w-4 accent-[var(--fq-action)]"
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
                className="border border-fq-line-strong mt-3 inline-flex h-[26px] items-center gap-1.5 rounded px-2.5 text-xs text-fq-text hover:bg-fq-raised"
              >
                <Plus size={13} /> Add privileged operation
              </button>
            </div>
      </>),
      findings: bflaResult && <BflaReport result={bflaResult} onRescan={rescan} />,
    },
    API6: {
      safety: "Sends concurrent and repeated payments; not allowed on production",
      needs: [need.target, need.owner, need.one, need.consent, need.staging, here("Money-flow tests enabled", moneyFlowConsent),
        here("An operation", operations.some((o) => o.path.trim()) || amountOps.some((o) => o.path.trim()) || idemOps.some((o) => o.path.trim()))],
      results: [moneyResult, amountResult, idemResult],
      runs: (<>
              <button
                type="button"
                onClick={runRaceScan}
                disabled={
                  scanning || !consent || !moneyFlowConsent || environment === "production" ||
                  !targetInfo.ok || !ownershipConfirmed ||
                  accounts.filter((a) => a.secret.trim()).length < 1 ||
                  operations.filter((o) => o.path.trim()).length < 1
                }
                className="inline-flex h-8 w-full items-center gap-2 rounded border px-3 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 border-fq-line-strong bg-fq-raised text-fq-text hover:bg-fq-selected"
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
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-fq-line-strong border-t-fq-text" aria-hidden="true" />
                    Scanning…
                  </>
                ) : (
                  <>
                    <Zap size={14} /> Run money-flow scan (race)
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={runAmountScan}
                disabled={
                  scanning || !consent || !moneyFlowConsent || environment === "production" ||
                  !targetInfo.ok || !ownershipConfirmed ||
                  accounts.filter((a) => a.secret.trim()).length < 1 ||
                  amountOps.filter((o) => o.path.trim()).length < 1
                }
                className="inline-flex h-8 w-full items-center gap-2 rounded border px-3 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 border-fq-line-strong bg-fq-raised text-fq-text hover:bg-fq-selected"
                title="Run the negative / malformed amount validation scan"
              >
                {scanning && scanKind === "amount" ? (
                  <>
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-fq-line-strong border-t-fq-text" aria-hidden="true" />
                    Scanning…
                  </>
                ) : (
                  <>
                    <Coins size={14} /> Run amount scan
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
                className="inline-flex h-8 w-full items-center gap-2 rounded border px-3 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 border-fq-line-strong bg-fq-raised text-fq-text hover:bg-fq-selected"
                title="Run the idempotency-key replay (double-charge) scan"
              >
                {scanning && scanKind === "idempotency" ? (
                  <>
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-fq-line-strong border-t-fq-text" aria-hidden="true" />
                    Scanning…
                  </>
                ) : (
                  <>
                    <FileText size={14} /> Run idempotency scan
                  </>
                )}
              </button>
      </>),
      config: (<>
            <div
              className={`mb-4 rounded p-3 border ${moneyFlowConsent ? "border-fq-warn bg-fq-warn-bg" : "border-fq-line"} ${environment === "production" ? "opacity-50" : ""}`}
            >
              <label className="flex cursor-pointer items-start gap-2.5 text-[13px]">
                <input
                  type="checkbox"
                  checked={moneyFlowConsent}
                  disabled={environment === "production"}
                  onChange={(e) => setMoneyFlowConsent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[var(--fq-action)]"
                />
                <span className="text-fq-soft">
                  Enable money-flow tests (race / double-spend).
                  <span className="block text-[11px] text-fq-muted">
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
                <p className="mt-2 text-[11px] text-fq-muted">
                  Money-flow tests are disabled on production targets.
                </p>
              )}
            </div>
      </>),
      findings: (moneyResult || amountResult || idemResult) && (
        <div className="space-y-6">
          {moneyResult && <MoneyReport result={moneyResult} onRescan={rescan} />}
          {amountResult && <AmountReport result={amountResult} onRescan={rescan} />}
          {idemResult && <IdempotencyReport result={idemResult} onRescan={rescan} />}
        </div>
      ),
    },
    API7: {
      safety: "Makes the target send outbound requests; not allowed on production",
      needs: [need.target, need.owner, need.consent, need.staging, here("SSRF tests enabled", ssrfConsent),
        here("An operation", ssrfOps.some((o) => o.path.trim()))],
      results: [ssrfResult],
      runs: (<>
              <button
                type="button"
                onClick={runSsrfScan}
                disabled={
                  scanning || !consent || !targetInfo.ok || !ownershipConfirmed ||
                  !ssrfConsent || environment === "production" ||
                  ssrfOps.filter((o) => o.path.trim()).length < 1
                }
                className="inline-flex h-8 w-full items-center gap-2 rounded border px-3 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 border-fq-line-strong bg-fq-raised text-fq-text hover:bg-fq-selected"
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
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-fq-line-strong border-t-fq-text" aria-hidden="true" />
                    Scanning…
                  </>
                ) : (
                  <>
                    <Radio size={14} /> Run SSRF scan
                  </>
                )}
              </button>
      </>),
      config: (<>
            {environment !== "production" && (
              <div
                className={`mb-4 rounded p-3 border ${ssrfConsent ? "border-fq-warn bg-fq-warn-bg" : "border-fq-line"}`}
              >
                <label className="flex cursor-pointer items-start gap-2.5 text-[13px]">
                  <input
                    type="checkbox"
                    checked={ssrfConsent}
                    onChange={(e) => setSsrfConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[var(--fq-action)]"
                  />
                  <span className="text-fq-soft">
                    Enable SSRF tests (server-side request forgery).
                    <span className="block text-[11px] text-fq-muted">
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
                      <Radio size={14} className="text-fq-soft" />
                      <div className="text-[12px] font-semibold text-fq-soft">URL-accepting operations (API7)</div>
                    </div>
                    <label className="mb-3 flex items-center gap-2 text-xs text-fq-muted">
                      <input
                        type="checkbox"
                        checked={ssrfIncludeInband}
                        onChange={(e) => setSsrfIncludeInband(e.target.checked)}
                        className="h-4 w-4 accent-[var(--fq-action)]"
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
                      className="border border-fq-line-strong mt-3 inline-flex h-[26px] items-center gap-1.5 rounded px-2.5 text-xs text-fq-text hover:bg-fq-raised"
                    >
                      <Plus size={13} /> Add URL-accepting operation
                    </button>
                  </div>
                )}
              </div>
            )}
        {environment === "production" && (<p className="text-xs leading-relaxed text-fq-muted">Not available on production targets. Switch the environment under Scope &amp; consent to configure it.</p>)}
      </>),
      findings: ssrfResult && <SsrfReport result={ssrfResult} onRescan={rescan} />,
    },
    API8: {
      safety: "Read-only; safe in any environment",
      needs: [need.target, need.consent],
      results: [result],
      runs: (<>
            <button
              type="button"
              onClick={runScan}
              disabled={scanning || !consent || !targetInfo.ok}
              className="inline-flex h-8 w-full items-center gap-2 rounded border px-3 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 border-transparent bg-fq-action font-semibold text-fq-on-action hover:bg-fq-action-hover"
              title={!consent ? "Consent required (Scope & consent step)" : "Run configuration scan"}
            >
              {scanning && scanKind === "config" ? (
                <>
                  <span
                    className="h-4 w-4 animate-spin rounded-full border-2 border-fq-on-action/40 border-t-fq-on-action"
                    aria-hidden="true"
                  />
                  Scanning…
                </>
              ) : (
                <>
                  <PlayCircle size={14} /> Run configuration scan
                </>
              )}
            </button>
      </>),
      config: (
        <p className="text-xs leading-relaxed text-fq-muted">
          No settings. This scan reads response headers, CORS behaviour, server banners and common debug paths.
        </p>
      ),
      findings: result && <ScanReport result={result} onRescan={rescan} />,
    },
    API9: {
      safety: "Read-only; safe in any environment",
      needs: [need.target, need.owner, need.consent,
        here("A version or endpoint inventory", invVersions.some((v) => v.pathTemplate.trim() && v.current.trim())
          || invEndpoints.some((e) => e.documented.trim() || e.candidates.trim()))],
      results: [inventoryResult],
      runs: (<>
              <button
                type="button"
                onClick={runInventoryScan}
                disabled={
                  scanning || !consent || !targetInfo.ok || !ownershipConfirmed ||
                  (invVersions.filter((v) => v.pathTemplate.trim() && v.current.trim()).length < 1 &&
                   invEndpoints.filter((e) => e.documented.trim() || e.candidates.trim()).length < 1)
                }
                className="inline-flex h-8 w-full items-center gap-2 rounded border px-3 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 border-fq-line-strong bg-fq-raised text-fq-text hover:bg-fq-selected"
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
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-fq-line-strong border-t-fq-text" aria-hidden="true" />
                    Scanning…
                  </>
                ) : (
                  <>
                    <Boxes size={14} /> Run inventory scan
                  </>
                )}
              </button>
      </>),
      config: (<>
            <div
              className="mb-4 rounded border border-fq-line bg-fq-raised p-3"
            >
              <div className="mb-2 flex items-center gap-2">
                <Boxes size={14} className="text-fq-soft" />
                <div>
                  <div className="text-[12px] font-semibold text-fq-soft">API inventory (API9)</div>
                  <div className="text-[11px] text-fq-muted">
                    Read-only. Finds deprecated or undocumented API versions still
                    reachable, and endpoints that answer but appear in no spec
                    (shadow/zombie routes). A control probe suppresses servers that
                    answer every path.
                  </div>
                </div>
              </div>

              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-fq-muted">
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
                className="border border-fq-line-strong mt-2 inline-flex h-[26px] items-center gap-1.5 rounded px-2.5 text-xs text-fq-text hover:bg-fq-raised"
              >
                <Plus size={13} /> Add version inventory
              </button>

              <div className="mb-1 mt-4 text-[11px] font-semibold uppercase tracking-wide text-fq-muted">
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
                className="border border-fq-line-strong mt-2 inline-flex h-[26px] items-center gap-1.5 rounded px-2.5 text-xs text-fq-text hover:bg-fq-raised"
              >
                <Plus size={13} /> Add endpoint inventory
              </button>
            </div>
      </>),
      findings: inventoryResult && <InventoryReport result={inventoryResult} onRescan={rescan} />,
    },
    API10: {
      safety: "Makes the target call an upstream Flasqo hosts; not allowed on production",
      needs: [need.target, need.owner, need.consent, need.staging, here("Third-party tests enabled", consumeConsent),
        here("An operation", consumeOps.some((o) => o.path.trim()))],
      results: [consumeResult],
      runs: (<>
              <button
                type="button"
                onClick={runConsumeScan}
                disabled={
                  scanning || !consent || !targetInfo.ok || !ownershipConfirmed ||
                  !consumeConsent || environment === "production" ||
                  consumeOps.filter((o) => o.path.trim()).length < 1
                }
                className="inline-flex h-8 w-full items-center gap-2 rounded border px-3 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 border-fq-line-strong bg-fq-raised text-fq-text hover:bg-fq-selected"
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
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-fq-line-strong border-t-fq-text" aria-hidden="true" />
                    Scanning…
                  </>
                ) : (
                  <>
                    <Network size={14} /> Run third-party consumption scan
                  </>
                )}
              </button>
      </>),
      config: (<>
            {environment !== "production" && (
              <div
                className={`mb-4 rounded p-3 border ${consumeConsent ? "border-fq-warn bg-fq-warn-bg" : "border-fq-line"}`}
              >
                <label className="flex cursor-pointer items-start gap-2.5 text-[13px]">
                  <input
                    type="checkbox"
                    checked={consumeConsent}
                    onChange={(e) => setConsumeConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[var(--fq-action)]"
                  />
                  <span className="text-fq-soft">
                    Enable third-party consumption tests (API10).
                    <span className="block text-[11px] text-fq-muted">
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
                      <Network size={14} className="text-fq-warn" />
                      <div className="text-[12px] font-semibold text-fq-soft">URL-ingesting operations (API10)</div>
                    </div>
                    <div className="mb-3 flex flex-wrap gap-4 text-xs text-fq-muted">
                      <label className="flex items-center gap-2">
                        <input type="checkbox" checked={consumeRedirect}
                          onChange={(e) => setConsumeRedirect(e.target.checked)}
                          className="h-4 w-4 accent-[var(--fq-action)]" />
                        <span>Blind redirect-following</span>
                      </label>
                      <label className="flex items-center gap-2">
                        <input type="checkbox" checked={consumeReflection}
                          onChange={(e) => setConsumeReflection(e.target.checked)}
                          className="h-4 w-4 accent-[var(--fq-action)]" />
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
                      className="border border-fq-line-strong mt-3 inline-flex h-[26px] items-center gap-1.5 rounded px-2.5 text-xs text-fq-text hover:bg-fq-raised"
                    >
                      <Plus size={13} /> Add URL-ingesting operation
                    </button>
                  </div>
                )}
              </div>
            )}
        {environment === "production" && (<p className="text-xs leading-relaxed text-fq-muted">Not available on production targets. Switch the environment under Scope &amp; consent to configure it.</p>)}
      </>),
      findings: consumeResult && <ConsumeReport result={consumeResult} onRescan={rescan} />,
    },
  };
  const activeScan = scanViews[view] ? { ...SHIELD_COVERAGE.find((c) => c.code === view), ...scanViews[view] } : null;
  const anyResult = Object.values(scanViews).some((v) => v.results.some(Boolean));
  const setupDone = {
    target: targetInfo.ok, ownership: ownershipConfirmed, accounts: credCount >= 2, scope: consent,
  };
  const setupIndex = STEPS.findIndex((s) => s.id === view);
  const openView = (id) => {
    setView(id);
    setScanError("");
    if (scanViews[id]) setScanTab(scanViews[id].results.some(Boolean) ? "findings" : "config");
  };

  return (
    <Page
      title="Shield"
      subtitle="API security tester · OWASP API Top 10"
      width="max-w-6xl"
      actions={<Badge tone="info">Preview</Badge>}
    >
      {sidebarElement && createPortal(
        <CoverageList status={coverageStatus} target={targetInfo.ok ? target : ""} verified={ownershipConfirmed}
          view={view} onOpen={openView} setupDone={setupDone} hasReport={anyResult} />,
        sidebarElement,
      )}
        {/* Shown in the page when the sidebar is hidden or the screen is narrow */}
        <div className={`mb-4 ${sidebarElement ? "lg:hidden" : ""}`}>
          <label htmlFor="shield-view" className="mb-1 block text-xs font-medium text-fq-muted">Section</label>
          <select
            id="shield-view"
            value={view}
            onChange={(e) => openView(e.target.value)}
            className="h-8 w-full max-w-sm rounded border border-fq-line-strong bg-fq-app px-2 text-[13px] text-fq-text"
          >
            <optgroup label="Setup">
              {STEPS.map((s) => <option key={s.id} value={s.id}>{s.label}{setupDone[s.id] ? " ✓" : ""}</option>)}
            </optgroup>
            <optgroup label="OWASP API Top 10">
              {SHIELD_COVERAGE.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.name}</option>)}
            </optgroup>
            <option value="report">Full report</option>
          </select>
        </div>

        {/* Setup */}
        {current.id === "target" && (
          <SectionCard>
            <h2 className="mb-1 text-sm font-semibold text-fq-text">Target API</h2>
            <p className="mb-5 text-[13px] text-fq-muted">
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
                <div className="flex items-center gap-2 text-xs text-fq-fail">
                  <AlertTriangle size={13} /> {targetInfo.reason}
                </div>
              )}
              {targetInfo.ok && targetInfo.isPrivate && (
                <div className="flex items-center gap-2 text-xs text-fq-warn">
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
                    className="bg-fq-app border border-dashed border-fq-line-strong flex cursor-pointer items-center gap-2 rounded px-4 py-2.5 text-[13px] text-fq-soft transition-colors hover:text-fq-text"
                  >
                    <FileSearch size={15} className="text-fq-link" />
                    Attach OpenAPI / Postman / HAR…
                    <input
                      type="file"
                      accept=".json,.yaml,.yml,.har,application/json,text/yaml"
                      onChange={onSpecFile}
                      className="hidden"
                    />
                  </label>
                ) : (
                  <div className="bg-fq-info-bg border border-fq-focus flex items-center justify-between gap-3 rounded px-4 py-2.5 text-[13px]">
                    <span className="flex items-center gap-2 truncate text-fq-link">
                      <CheckCircle2 size={14} className="flex-shrink-0 text-fq-pass" />
                      <span className="truncate">{uploadedSpec.name}</span>
                      <span className="bg-fq-info-bg rounded px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-fq-link">{uploadedSpec.kind}</span>
                    </span>
                    <button type="button" onClick={() => setUploadedSpec(null)}
                            className="flex-shrink-0 text-fq-muted hover:text-fq-fail" aria-label="Remove file">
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
            <h2 className="mb-1 text-sm font-semibold text-fq-text">
              Verify you own this target
            </h2>
            <p className="mb-5 text-[13px] text-fq-muted">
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
                  className={`rounded px-4 py-2 text-[13px] font-medium transition-colors border ${verifyMethod === m.id ? "border-fq-focus bg-fq-selected text-fq-text" : "border-fq-line text-fq-muted hover:bg-fq-raised"}`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <div
              className="bg-fq-app border border-fq-line mb-5 space-y-1 rounded p-4 font-fq-mono text-xs text-fq-soft"
            >
              {!challenge ? (
                <span className="text-fq-muted">Issuing your verification token…</span>
              ) : verifyMethod === "dns" ? (
                <>
                  <div className="text-fq-muted">Add this DNS TXT record:</div>
                  <div className="text-fq-link break-all">{challenge.dns.name}</div>
                  <div className="break-all">{challenge.dns.record}</div>
                </>
              ) : (
                <>
                  <div className="text-fq-muted">Publish this file:</div>
                  <div className="text-fq-link break-all">{challenge.file.example_url}</div>
                  <div className="break-all">contents: {challenge.file.content}</div>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={verifyOwnership}
                disabled={verifying || !challenge}
                className="bg-fq-action text-fq-on-action hover:bg-fq-action-hover inline-flex h-8 items-center gap-2 rounded px-3 text-[13px] font-semibold disabled:opacity-40"
              >
                {verifying ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-fq-on-action/40 border-t-fq-on-action" aria-hidden="true" />
                    Verifying…
                  </>
                ) : (
                  "Verify ownership"
                )}
              </button>
              {ownershipConfirmed && (
                <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-fq-pass">
                  <CheckCircle2 size={15} /> Verified
                </span>
              )}
            </div>

            {verifyError && (
              <div
                className="bg-fq-fail-bg border border-fq-fail-line mt-3 flex items-start gap-2 rounded p-3 text-xs text-fq-fail"
              >
                <AlertTriangle size={14} className="mt-0.5 flex-shrink-0" />
                <span>{verifyError}</span>
              </div>
            )}
          </SectionCard>
        )}

        {current.id === "accounts" && (
          <SectionCard>
            <h2 className="mb-1 text-sm font-semibold text-fq-text">Test accounts</h2>
            <p className="mb-2 text-[13px] text-fq-muted">
              Authorization bugs can only be proven with more than one identity.
              Provide at least two accounts, ideally across roles.
            </p>
            <div
              className="bg-fq-pass-bg border border-fq-pass mb-5 flex items-start gap-2 rounded p-3 text-[11px]"
            >
              <Lock size={13} className="mt-0.5 flex-shrink-0 text-fq-pass" />
              <span className="text-fq-pass">
                Secrets stay in this browser tab only. They are never saved to
                local storage or logged. In the full build they are sent once to
                an encrypted vault and cleared from memory.
              </span>
            </div>
            <div className="space-y-3">
              {accounts.map((acc, i) => (
                <div
                  key={i}
                  className="bg-fq-app border border-fq-line grid grid-cols-1 gap-3 rounded p-3 sm:grid-cols-[150px_120px_1fr_auto]"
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
                    className="bg-fq-app border border-fq-line-strong h-8 rounded px-2 text-[13px] text-fq-text"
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
                    className="flex items-center justify-center rounded px-3 text-fq-muted hover:text-fq-fail disabled:opacity-30"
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
              className="border border-fq-focus mt-4 inline-flex items-center gap-2 rounded px-3 py-2 text-[13px] font-medium text-fq-link hover:text-fq-link"
            >
              <Plus size={15} /> Add another role
            </button>
          </SectionCard>
        )}

        {current.id === "scope" && (
          <SectionCard>
            <h2 className="mb-1 text-sm font-semibold text-fq-text">Scope & consent</h2>
            <p className="mb-5 text-[13px] text-fq-muted">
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
                      className={`flex-1 rounded px-4 py-2 text-[13px] font-medium capitalize transition-colors border ${environment === env ? "border-fq-focus bg-fq-selected text-fq-text" : "border-fq-line text-fq-muted hover:bg-fq-raised"}`}
                    >
                      {env}
                    </button>
                  ))}
                </div>
              </Field>
            </div>

            <label
              className={`mb-4 flex cursor-pointer items-start gap-2.5 rounded p-3 text-[13px] border ${allowDestructive ? "border-fq-fail-line bg-fq-fail-bg" : "border-fq-line"} ${environment === "production" ? "opacity-50" : ""}`}
            >
              <input
                type="checkbox"
                checked={allowDestructive}
                disabled={environment === "production"}
                onChange={(e) => setAllowDestructive(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[var(--fq-action)]"
              />
              <span className="text-fq-soft">
                Allow destructive tests (write/delete BOLA).
                <span className="block text-[11px] text-fq-muted">
                  Off by default. Disabled entirely on production targets. Write
                  tests create a throwaway object, try to mutate it as another
                  user, then delete it — only objects the scan creates are touched.
                </span>
              </span>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5 text-[13px] text-fq-soft">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[var(--fq-action)]"
              />
              <span>
                I authorize Flasqo Shield to run security tests against this
                target within the scope above, and confirm I am permitted to do
                so.
              </span>
            </label>
            <p className="mt-4 text-xs leading-relaxed text-fq-muted">
              Settings for each check, and the extra consent some of them need, are on that check&apos;s own page.
            </p>
          </SectionCard>
        )}

        {setupIndex >= 0 && (
          <div className="mt-4 flex items-center justify-between">
            <button
              type="button"
              onClick={() => openView(STEPS[Math.max(setupIndex - 1, 0)].id)}
              disabled={setupIndex === 0}
              className="h-8 rounded border border-fq-line-strong px-3 text-[13px] text-fq-text hover:bg-fq-raised disabled:cursor-not-allowed disabled:opacity-40"
            >
              Back
            </button>
            <button
              type="button"
              onClick={() => openView(setupIndex < STEPS.length - 1 ? STEPS[setupIndex + 1].id : "API1")}
              disabled={!canAdvance}
              className="inline-flex h-8 items-center gap-1.5 rounded bg-fq-action px-3 text-[13px] font-medium text-fq-on-action hover:bg-fq-action-hover disabled:cursor-not-allowed disabled:opacity-40"
            >
              {setupIndex < STEPS.length - 1 ? "Continue" : "Go to the checks"} <ArrowRight size={15} />
            </button>
          </div>
        )}

        {/* One check */}
        {activeScan && (
          <div className="space-y-4" data-testid="shield-scan-view">
            <SectionCard>
              <div className="font-fq-mono text-[11px] text-fq-shield">Shield / {activeScan.code}</div>
              <h2 className="text-sm font-semibold text-fq-text">{activeScan.name}</h2>
              <p className="mt-0.5 text-xs text-fq-muted">{activeScan.note}. {activeScan.safety}.</p>
              <ul aria-label="What this scan needs" className="mt-3 flex flex-wrap gap-1.5" data-testid="shield-needs">
                {activeScan.needs.map((item) => (
                  <li key={item.label}>
                    <button
                      type="button"
                      onClick={() => (item.go === "config" ? setScanTab("config") : openView(item.go))}
                      title={item.ok ? "Done" : item.go === "config" ? "Set this under Configuration" : "Open the setup page for this"}
                      className={`inline-flex h-6 items-center gap-1 rounded-[3px] border px-2 text-xs transition-colors ${item.ok ? "border-fq-line text-fq-soft" : "border-fq-warn bg-fq-warn-bg text-fq-warn"}`}
                    >
                      {item.ok ? <CheckCircle2 size={12} className="text-fq-pass" /> : <Lock size={12} />}
                      {item.label}
                    </button>
                  </li>
                ))}
              </ul>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3" data-testid="shield-run-buttons">
                {activeScan.runs}
              </div>
            {scanError && (
              <div role="alert" className="bg-fq-fail-bg border border-fq-fail-line mt-4 flex max-w-2xl items-start gap-2 rounded p-3 text-xs text-fq-fail">
                <AlertTriangle size={14} className="mt-0.5 flex-shrink-0" />
                <span>{scanError}</span>
              </div>
            )}
            </SectionCard>
            <Tabs
              label="Scan sections"
              value={scanTab}
              onChange={setScanTab}
              tabs={[
                { id: "findings", label: "Findings", count: activeScan.results.some(Boolean) ? activeScan.results.filter(Boolean).reduce((n, r) => n + (r.findings?.length || 0), 0) : undefined },
                { id: "config", label: "Configuration" },
              ]}
            />
            {scanTab === "findings" ? (
              activeScan.findings || (
                <SectionCard className="text-center">
                  <FileSearch size={26} className="mx-auto mb-2 text-fq-muted" />
                  <p className="mx-auto max-w-md text-[13px] text-fq-muted">
                    Not run yet. Findings appear here after the scan, each with its proof.
                  </p>
                </SectionCard>
              )
            ) : (
              <>
                <SectionCard>{activeScan.config}</SectionCard>
                {activeScan.extra}
              </>
            )}
          </div>
        )}

        {/* Everything found so far, as one report */}
        {view === "report" && (
          !anyResult ? (
            <SectionCard className="text-center">
              <FileSearch size={30} className="mx-auto mb-3 text-fq-muted" />
              <h2 className="mb-1 text-sm font-semibold text-fq-text">Full report</h2>
              <p className="mx-auto max-w-md text-[13px] text-fq-muted">
                Run at least one check. The report combines every check you have run into one document you can export or share.
              </p>
            </SectionCard>
          ) : (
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
          )
        )}
    </Page>
  );
}

// ── Report rendering ─────────────────────────────────────────────────────────

const SEVERITY = {
  critical: { label: "Critical", cls: "border-fq-fail-line bg-fq-fail-bg text-fq-fail" },
  high:     { label: "High",     cls: "border-fq-fail-line bg-fq-fail-bg text-fq-fail" },
  medium:   { label: "Medium",   cls: "border-fq-warn bg-fq-warn-bg text-fq-warn" },
  low:      { label: "Low",      cls: "border-fq-line-strong bg-fq-info-bg text-fq-info" },
  info:     { label: "Info",     cls: "border-fq-line-strong bg-fq-raised text-fq-muted" },
};

function SeverityPill({ severity }) {
  const s = SEVERITY[severity] || SEVERITY.info;
  return (
    <span
      className={`rounded px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide border ${s.cls}`}
    >
      {s.label}
    </span>
  );
}

function FindingCard({ finding }) {
  const ev = finding.evidence || {};
  return (
    <div
      className="bg-fq-app border border-fq-line rounded p-4"
    >
      <div className="mb-2 flex items-start justify-between gap-3">
        <h4 className="text-[13px] font-semibold text-fq-text">{finding.title}</h4>
        <SeverityPill severity={finding.severity} />
      </div>
      <p className="mb-3 text-xs leading-relaxed text-fq-muted">{finding.description}</p>

      <div
        className="bg-fq-app border border-fq-line mb-3 space-y-1 rounded p-3 font-fq-mono text-[11px] text-fq-soft"
      >
        <div className="break-all text-fq-link">{ev.request}</div>
        {ev.response_status != null && (
          <div className="text-fq-muted">→ HTTP {ev.response_status}</div>
        )}
        {ev.detail && <div className="break-all text-fq-muted">{ev.detail}</div>}
      </div>

      <div className="flex items-start gap-2 text-xs text-fq-pass">
        <CheckCircle2 size={13} className="mt-0.5 flex-shrink-0 text-fq-pass" />
        <span><span className="font-semibold text-fq-pass">Fix: </span>{finding.remediation}</span>
      </div>
      <div className="mt-2 text-[10px] uppercase tracking-wider text-fq-muted">{finding.owasp}</div>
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
            <h2 className="text-sm font-semibold text-fq-text">Configuration scan report</h2>
            <p className="mt-1 break-all text-xs text-fq-muted">{result.target}</p>
            <p className="mt-1 text-xs text-fq-muted">
              {result.checks_passed}/{result.checks_total} checks passed ·{" "}
              {findings.length} finding{findings.length === 1 ? "" : "s"}
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={downloadJson}
              className="border border-fq-line-strong inline-flex h-[26px] items-center rounded px-2.5 text-xs text-fq-text hover:bg-fq-raised"
            >
              Export JSON
            </button>
            <button
              type="button"
              onClick={onRescan}
              className="bg-fq-action text-fq-on-action hover:bg-fq-action-hover inline-flex h-[26px] items-center rounded px-2.5 text-xs font-semibold"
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
                className={`rounded px-3 py-1 text-xs font-semibold border ${SEVERITY[sev].cls}`}
              >
                {summary[sev]} {SEVERITY[sev].label}
              </span>
            ) : null
          )}
          {findings.length === 0 && (
            <span className="text-[13px] text-fq-pass">No misconfigurations found. Clean.</span>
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
      className="bg-fq-app border border-fq-line rounded p-4"
    >
      <div className="mb-2 flex items-start justify-between gap-3">
        <h4 className="text-[13px] font-semibold text-fq-text">{finding.title}</h4>
        <SeverityPill severity={finding.severity} />
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px]">
        <span className="bg-fq-info-bg rounded px-1.5 py-0.5 font-fq-mono text-fq-link">{finding.endpoint}</span>
        <span className="text-fq-muted">
          <span className="text-fq-soft">{finding.owner_label}</span>
          <span className="mx-1 text-fq-muted">→</span>
          <span className="text-fq-warn">{finding.actor_label}</span>
        </span>
      </div>
      <p className="mb-3 text-xs leading-relaxed text-fq-muted">{finding.description}</p>

      <div
        className="bg-fq-app border border-fq-line mb-3 space-y-1 rounded p-3 font-fq-mono text-[11px] text-fq-soft"
      >
        <div className="break-all text-fq-link">{ev.request}</div>
        <div className="text-fq-muted">
          owner HTTP {ev.owner_status} → actor HTTP {ev.actor_status}
          {ev.object_match ? "  · same object returned" : ""}
        </div>
        {ev.note && <div className="break-all text-fq-muted">{ev.note}</div>}
      </div>

      <div className="flex items-start gap-2 text-xs text-fq-pass">
        <CheckCircle2 size={13} className="mt-0.5 flex-shrink-0 text-fq-pass" />
        <span><span className="font-semibold text-fq-pass">Fix: </span>{finding.remediation}</span>
      </div>
      <div className="mt-2 text-[10px] uppercase tracking-wider text-fq-muted">{finding.owasp}</div>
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
            <h2 className="flex items-center gap-2 text-[13px] font-semibold text-fq-text">
              <Users size={18} className="text-fq-link" /> Authorization scan (BOLA / IDOR)
            </h2>
            <p className="mt-1 text-xs text-fq-muted">
              {result.discovered} object endpoint{result.discovered === 1 ? "" : "s"} discovered ·{" "}
              {(result.tested_endpoints || []).length} tested ·{" "}
              {result.checks_passed}/{result.checks_total} checks passed ·{" "}
              {findings.length} finding{findings.length === 1 ? "" : "s"}
            </p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={downloadJson}
              className="border border-fq-line-strong inline-flex h-[26px] items-center rounded px-2.5 text-xs text-fq-text hover:bg-fq-raised">
              Export JSON
            </button>
            <button type="button" onClick={onRescan}
              className="bg-fq-action text-fq-on-action hover:bg-fq-action-hover inline-flex h-[26px] items-center rounded px-2.5 text-xs font-semibold">
              Run again
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {order.map((sev) =>
            summary[sev] ? (
              <span key={sev} className={`rounded px-3 py-1 text-xs font-semibold border ${SEVERITY[sev].cls}`}>
                {summary[sev]} {SEVERITY[sev].label}
              </span>
            ) : null
          )}
          {findings.length === 0 && (
            <span className="text-[13px] text-fq-pass">
              No authorization breaks found across the tested objects.
            </span>
          )}
          {result.discovered === 0 && (
            <span className="text-xs text-fq-muted">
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
      className="bg-fq-app border border-fq-line rounded p-3"
    >
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-fq-muted">
          Operation {index + 1}
        </span>
        <button
          type="button"
          onClick={onRemove}
          disabled={!canRemove}
          className="text-fq-muted hover:text-fq-fail disabled:opacity-30"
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
          className="bg-fq-app border border-fq-line-strong h-8 rounded px-2 text-[13px] text-fq-text"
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
          <span className="mb-1 block text-[11px] text-fq-muted">Concurrency</span>
          <TextInput
            type="number" min="2" max="30"
            value={op.concurrency}
            onChange={(e) => onChange({ concurrency: e.target.value })}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] text-fq-muted">Max allowed successes</span>
          <TextInput
            type="number" min="0"
            value={op.expectedMax}
            onChange={(e) => onChange({ expectedMax: e.target.value })}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] text-fq-muted">Success marker (optional)</span>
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
        <span className="mb-1 block text-[11px] text-fq-muted">Request body (JSON, optional)</span>
        <textarea
          value={op.bodyText}
          onChange={(e) => onChange({ bodyText: e.target.value })}
          rows={2}
          spellCheck={false}
          placeholder={'{ "amount": 100 }'}
          className="bg-fq-app border border-fq-line-strong w-full rounded px-2.5 py-2 font-fq-mono text-xs text-fq-text"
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
      className="bg-fq-app border border-fq-line rounded p-4"
    >
      <div className="mb-2 flex items-start justify-between gap-3">
        <h4 className="text-[13px] font-semibold text-fq-text">{finding.title}</h4>
        <SeverityPill severity={finding.severity} />
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px]">
        <span className="bg-fq-warn-bg rounded px-1.5 py-0.5 font-fq-mono text-fq-warn">{finding.endpoint}</span>
        {ev.concurrency != null && (
          <span className="text-fq-muted">{ev.concurrency}× concurrent</span>
        )}
      </div>
      <p className="mb-3 text-xs leading-relaxed text-fq-muted">{finding.description}</p>

      <div
        className="bg-fq-app border border-fq-line mb-3 space-y-1 rounded p-3 font-fq-mono text-[11px] text-fq-soft"
      >
        <div className="break-all text-fq-warn">{ev.request}</div>
        <div className="text-fq-muted">
          {ev.success_count} succeeded · at most {ev.expected_max_successes} should have
        </div>
        {Object.keys(breakdown).length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {Object.entries(breakdown).map(([code, n]) => (
              <span key={code} className="bg-fq-raised rounded px-1.5 py-0.5 text-fq-soft">
                {n}× {code}
              </span>
            ))}
          </div>
        )}
        {ev.note && <div className="break-all pt-1 text-fq-muted">{ev.note}</div>}
      </div>

      <div className="flex items-start gap-2 text-xs text-fq-pass">
        <CheckCircle2 size={13} className="mt-0.5 flex-shrink-0 text-fq-pass" />
        <span><span className="font-semibold text-fq-pass">Fix: </span>{finding.remediation}</span>
      </div>
      <div className="mt-2 text-[10px] uppercase tracking-wider text-fq-muted">{finding.owasp}</div>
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
            <h2 className="flex items-center gap-2 text-[13px] font-semibold text-fq-text">
              <Coins size={18} className="text-fq-warn" /> Money-flow scan (race / double-spend)
            </h2>
            <p className="mt-1 text-xs text-fq-muted">
              {opsTested} operation{opsTested === 1 ? "" : "s"} tested ·{" "}
              {result.checks_passed}/{result.checks_total} resisted the race ·{" "}
              {findings.length} finding{findings.length === 1 ? "" : "s"} ·{" "}
              <span className="uppercase tracking-wide">{result.environment}</span>
            </p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={downloadJson}
              className="border border-fq-line-strong inline-flex h-[26px] items-center rounded px-2.5 text-xs text-fq-text hover:bg-fq-raised">
              Export JSON
            </button>
            <button type="button" onClick={onRescan}
              className="bg-fq-action text-fq-on-action hover:bg-fq-action-hover inline-flex h-[26px] items-center rounded px-2.5 text-xs font-semibold">
              Run again
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {order.map((sev) =>
            summary[sev] ? (
              <span key={sev} className={`rounded px-3 py-1 text-xs font-semibold border ${SEVERITY[sev].cls}`}>
                {summary[sev]} {SEVERITY[sev].label}
              </span>
            ) : null
          )}
          {findings.length === 0 && (
            <span className="text-[13px] text-fq-pass">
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
    <div className="bg-fq-app border border-fq-warn rounded p-3">
      <div className="mb-2">
        <div className="text-[12px] font-semibold text-fq-warn">{title}</div>
        {hint ? <div className="text-[11px] text-fq-muted">{hint}</div> : null}
      </div>
      <div className="space-y-3">{children}</div>
      <button
        type="button"
        onClick={onAdd}
        className="border border-fq-warn mt-3 inline-flex items-center gap-2 rounded px-3 py-1.5 text-xs font-medium text-fq-warn hover:text-fq-warn"
      >
        <Plus size={13} /> {addLabel}
      </button>
    </div>
  );
}

function OpRowShell({ index, onRemove, canRemove, children }) {
  return (
    <div className="bg-fq-app border border-fq-line rounded p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-fq-muted">Operation {index + 1}</span>
        <button type="button" onClick={onRemove} disabled={!canRemove}
          className="text-fq-muted hover:text-fq-fail disabled:opacity-30" aria-label="Remove operation">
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
        className="bg-fq-app border border-fq-line-strong h-8 rounded px-2 text-[13px] text-fq-text"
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
      <span className="mb-1 block text-[11px] text-fq-muted">{label}</span>
      <textarea
        value={value}
        onChange={(e) => onChange({ bodyText: e.target.value })}
        rows={2}
        spellCheck={false}
        placeholder={'{ "amount": 100 }'}
        className="bg-fq-app border border-fq-line-strong w-full rounded px-2.5 py-2 font-fq-mono text-xs text-fq-text"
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
          <span className="mb-1 block text-[11px] text-fq-muted">Amount field (dot-path)</span>
          <TextInput value={op.amountField} onChange={(e) => onChange({ amountField: e.target.value })}
            placeholder="amount" autoComplete="off" spellCheck={false} />
        </label>
        <div>
          <span className="mb-1 block text-[11px] text-fq-muted">Variants to try</span>
          <div className="flex flex-wrap gap-2">
            {AMOUNT_VARIANTS.map((v) => (
              <label key={v} className="inline-flex items-center gap-1.5 text-[11px] text-fq-soft">
                <input
                  type="checkbox"
                  checked={variants[v] !== false}
                  onChange={(e) => onChange({ variants: { ...variants, [v]: e.target.checked } })}
                  className="h-3.5 w-3.5 accent-[var(--fq-action)]"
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
          <span className="mb-1 block text-[11px] text-fq-muted">Idempotency header (optional)</span>
          <TextInput value={op.idempotencyHeader} onChange={(e) => onChange({ idempotencyHeader: e.target.value })}
            placeholder="Idempotency-Key" autoComplete="off" spellCheck={false} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] text-fq-muted">Resource id field (optional)</span>
          <TextInput value={op.idField} onChange={(e) => onChange({ idField: e.target.value })}
            placeholder="id" autoComplete="off" spellCheck={false} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] text-fq-muted">Replays</span>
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
            <h2 className="flex items-center gap-2 text-[13px] font-semibold text-fq-text">
              <Icon size={18} className="text-fq-warn" /> {title}
            </h2>
            <p className="mt-1 text-xs text-fq-muted">{meta}</p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={downloadJson}
              className="border border-fq-line-strong inline-flex h-[26px] items-center rounded px-2.5 text-xs text-fq-text hover:bg-fq-raised">
              Export JSON
            </button>
            <button type="button" onClick={onRescan}
              className="bg-fq-action text-fq-on-action hover:bg-fq-action-hover inline-flex h-[26px] items-center rounded px-2.5 text-xs font-semibold">
              Run again
            </button>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {order.map((sev) =>
            summary[sev] ? (
              <span key={sev} className={`rounded px-3 py-1 text-xs font-semibold border ${SEVERITY[sev].cls}`}>
                {summary[sev]} {SEVERITY[sev].label}
              </span>
            ) : null
          )}
          {findings.length === 0 && <span className="text-[13px] text-fq-pass">{emptyText}</span>}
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
    <div className="bg-fq-app border border-fq-line rounded p-4">
      <div className="mb-2 flex items-start justify-between gap-3">
        <h4 className="text-[13px] font-semibold text-fq-text">{finding.title}</h4>
        <SeverityPill severity={finding.severity} />
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px]">
        <span className="bg-fq-warn-bg rounded px-1.5 py-0.5 font-fq-mono text-fq-warn">{finding.endpoint}</span>
      </div>
      <p className="mb-3 text-xs leading-relaxed text-fq-muted">{finding.description}</p>
      {children}
      <div className="mt-3 flex items-start gap-2 text-xs text-fq-pass">
        <CheckCircle2 size={13} className="mt-0.5 flex-shrink-0 text-fq-pass" />
        <span><span className="font-semibold text-fq-pass">Fix: </span>{finding.remediation}</span>
      </div>
      <div className="mt-2 text-[10px] uppercase tracking-wider text-fq-muted">{finding.owasp}</div>
    </div>
  );
}

function AmountFindingCard({ finding }) {
  const ev = finding.evidence || {};
  return (
    <MoneyCardShell finding={finding}>
      <div className="bg-fq-app border border-fq-line space-y-1 rounded p-3 font-fq-mono text-[11px] text-fq-soft">
        <div className="break-all text-fq-warn">{ev.request}</div>
        <div className="text-fq-muted">sent value: {ev.sent_value} · baseline HTTP {ev.baseline_status} → variant HTTP {ev.variant_status}</div>
        {ev.note && <div className="break-all text-fq-muted">{ev.note}</div>}
      </div>
    </MoneyCardShell>
  );
}

function IdempotencyFindingCard({ finding }) {
  const ev = finding.evidence || {};
  const breakdown = ev.status_breakdown || {};
  return (
    <MoneyCardShell finding={finding}>
      <div className="bg-fq-app border border-fq-line space-y-1 rounded p-3 font-fq-mono text-[11px] text-fq-soft">
        <div className="break-all text-fq-warn">{ev.request}</div>
        <div className="text-fq-muted">
          {ev.success_count}/{ev.replays} replays succeeded · {ev.distinct_resources} distinct resource(s)
          {ev.idempotency_header ? ` · key: ${ev.idempotency_header}` : " · no idempotency key"}
        </div>
        {Object.keys(breakdown).length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {Object.entries(breakdown).map(([code, n]) => (
              <span key={code} className="bg-fq-raised rounded px-1.5 py-0.5 text-fq-soft">
                {n}× {code}
              </span>
            ))}
          </div>
        )}
        {ev.note && <div className="break-all pt-1 text-fq-muted">{ev.note}</div>}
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
        <span className="mb-1 block text-[11px] text-fq-muted">Create endpoint (POST collection path)</span>
        <TextInput value={op.collectionPath} onChange={(e) => onChange({ collectionPath: e.target.value })}
          placeholder="/users" autoComplete="off" spellCheck={false} />
      </label>
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-[11px] text-fq-muted">Read-back template (optional)</span>
          <TextInput value={op.objectTemplate} onChange={(e) => onChange({ objectTemplate: e.target.value })}
            placeholder={"/users/{id}"} autoComplete="off" spellCheck={false} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] text-fq-muted">Extra fields (optional, comma-separated)</span>
          <TextInput value={op.extraFieldsText} onChange={(e) => onChange({ extraFieldsText: e.target.value })}
            placeholder="internal_flag, tier" autoComplete="off" spellCheck={false} />
        </label>
      </div>
      <div className="mt-2">
        <span className="mb-1 block text-[11px] text-fq-muted">Valid create body (JSON) — sensitive fields are injected on top</span>
        <textarea value={op.createBodyText} onChange={(e) => onChange({ createBodyText: e.target.value })}
          rows={2} spellCheck={false} placeholder={'{ "name": "test", "email": "t@example.com" }'}
          className="bg-fq-app border border-fq-line-strong w-full rounded px-2.5 py-2 font-fq-mono text-xs text-fq-text" />
      </div>
    </OpRowShell>
  );
}

function MassAssignFindingCard({ finding }) {
  const ev = finding.evidence || {};
  return (
    <MoneyCardShell finding={finding}>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px]">
        <span className="bg-fq-raised rounded px-1.5 py-0.5 font-fq-mono text-fq-soft">{ev.field}</span>
        <span className="text-fq-muted">
          {ev.detection === "persisted" ? "persisted (read-back confirmed)" : "reflected in response"}
        </span>
      </div>
      <div className="bg-fq-app border border-fq-line space-y-1 rounded p-3 font-fq-mono text-[11px] text-fq-soft">
        <div className="break-all text-fq-soft">{ev.request}</div>
        <div className="text-fq-muted">sent {ev.field}={ev.sent_value} · create HTTP {ev.create_status}</div>
        {ev.note && <div className="break-all text-fq-muted">{ev.note}</div>}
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
          className="bg-fq-app border border-fq-line-strong h-8 rounded px-2 text-[13px] text-fq-text"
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
      <p className="mt-1 text-[11px] text-fq-muted">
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
        <span className="bg-fq-pass-bg rounded px-1.5 py-0.5 font-fq-mono text-fq-pass">{ev.variant}</span>
        {ev.object_match && (
          <span className="text-fq-muted">same object as the authenticated baseline</span>
        )}
      </div>
      <div className="bg-fq-app border border-fq-line space-y-1 rounded p-3 font-fq-mono text-[11px] text-fq-soft">
        <div className="break-all text-fq-pass">{ev.request}</div>
        <div className="text-fq-muted">authenticated HTTP {ev.baseline_status} → variant HTTP {ev.variant_status}</div>
        {ev.note && <div className="break-all text-fq-muted">{ev.note}</div>}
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
          <span className="mb-1 block text-[11px] text-fq-muted">Endpoint to burst (GET)</span>
          <TextInput value={op.path} onChange={(e) => onChange({ path: e.target.value })}
            placeholder="/api/items" autoComplete="off" spellCheck={false} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] text-fq-muted">Burst (max 50)</span>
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
        <span className="mb-1 block text-[11px] text-fq-muted">Collection endpoint (GET list)</span>
        <TextInput value={op.collectionPath} onChange={(e) => onChange({ collectionPath: e.target.value })}
          placeholder="/api/items" autoComplete="off" spellCheck={false} />
      </label>
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-[11px] text-fq-muted">Page-size param</span>
          <TextInput value={op.limitParam} onChange={(e) => onChange({ limitParam: e.target.value })}
            placeholder="limit" autoComplete="off" spellCheck={false} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] text-fq-muted">Large value to request</span>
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
        <span className="bg-fq-warn-bg rounded px-1.5 py-0.5 font-fq-mono text-fq-warn">
          {finding.check === "pagination" ? "pagination" : "rate limit"}
        </span>
      </div>
      <div className="bg-fq-app border border-fq-line space-y-1 rounded p-3 font-fq-mono text-[11px] text-fq-soft">
        <div className="break-all text-fq-warn">{ev.request}</div>
        {ev.detail && <div className="break-all text-fq-muted">{ev.detail}</div>}
        {Object.keys(breakdown).length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {Object.entries(breakdown).map(([code, n]) => (
              <span key={code} className="bg-fq-raised rounded px-1.5 py-0.5 text-fq-soft">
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
          className="bg-fq-app border border-fq-line-strong h-8 rounded px-2 text-[13px] text-fq-text"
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
            <span className="mb-1 block text-[11px] text-fq-muted">Body for the write op (JSON, optional)</span>
            <textarea value={op.bodyText} onChange={(e) => onChange({ bodyText: e.target.value })}
              rows={2} spellCheck={false} placeholder={'{ "user_id": 1, "role": "admin" }'}
              className="bg-fq-app border border-fq-line-strong w-full rounded px-2.5 py-2 font-fq-mono text-xs text-fq-text" />
          </div>
          {!allowDestructive && (
            <p className="mt-1 text-[11px] text-fq-warn">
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
        <span className="bg-fq-raised rounded px-1.5 py-0.5 font-fq-mono text-fq-soft">{ev.actor_label}</span>
        {ev.object_match && <span className="text-fq-muted">same data as the admin baseline</span>}
      </div>
      <div className="bg-fq-app border border-fq-line space-y-1 rounded p-3 font-fq-mono text-[11px] text-fq-soft">
        <div className="break-all text-fq-soft">{ev.request}</div>
        <div className="text-fq-muted">
          {ev.admin_status ? `admin HTTP ${ev.admin_status} → ` : ""}actor ({ev.actor_label}) HTTP {ev.actor_status}
        </div>
        {ev.note && <div className="break-all text-fq-muted">{ev.note}</div>}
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
          className="bg-fq-app border border-fq-line-strong h-8 rounded px-2 text-[13px] text-fq-text"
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
          <span className="mb-1 block text-[11px] text-fq-muted">Where the URL goes</span>
          <select
            value={loc}
            onChange={(e) => onChange({ urlLocation: e.target.value })}
            className="bg-fq-app border border-fq-line-strong w-full h-8 rounded px-2 text-[13px] text-fq-text"
          >
            <option value="body">Request body</option>
            <option value="query">Query string</option>
            <option value="header">Header</option>
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] text-fq-muted">{fieldLabel}</span>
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
          <span className="mb-1 block text-[11px] text-fq-muted">Base body (JSON, optional — the URL is injected into it)</span>
          <textarea value={op.bodyText} onChange={(e) => onChange({ bodyText: e.target.value })}
            rows={2} spellCheck={false} placeholder={'{ "event": "ping" }'}
            className="bg-fq-app border border-fq-line-strong w-full rounded px-2.5 py-2 font-fq-mono text-xs text-fq-text" />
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
        <span className="bg-fq-raised rounded px-1.5 py-0.5 font-fq-mono text-fq-soft">
          {oob ? "out-of-band confirmed" : "in-band suspected"}
        </span>
        {ev.inject_location && <span className="font-fq-mono text-fq-muted">{ev.inject_location}</span>}
      </div>
      <div className="bg-fq-app border border-fq-line space-y-1 rounded p-3 font-fq-mono text-[11px] text-fq-soft">
        <div className="break-all text-fq-soft">{ev.request}</div>
        {oob ? (
          <div className="text-fq-muted">
            callback received{ev.callback_source ? ` from ${ev.callback_source}` : ""}
            {ev.callback_latency_ms ? ` in ${ev.callback_latency_ms} ms` : ""}
          </div>
        ) : (
          <div className="text-fq-muted">
            external probe HTTP {ev.external_status} → internal probe HTTP {ev.internal_status}
          </div>
        )}
        {ev.note && <div className="break-all text-fq-muted">{ev.note}</div>}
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
          <span className="mb-1 block text-[11px] text-fq-muted">Current version</span>
          <TextInput value={row.current} onChange={(e) => onChange({ current: e.target.value })}
            placeholder="v3" autoComplete="off" spellCheck={false} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] text-fq-muted">Known versions (comma-separated)</span>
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
          <span className="mb-1 block text-[11px] text-fq-muted">Documented paths (one per line)</span>
          <textarea value={row.documented} onChange={(e) => onChange({ documented: e.target.value })}
            rows={3} spellCheck={false} placeholder={"/users\n/orders"}
            className="bg-fq-app border border-fq-line-strong w-full rounded px-2.5 py-2 font-fq-mono text-xs text-fq-text" />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] text-fq-muted">Candidate paths to probe (optional)</span>
          <textarea value={row.candidates} onChange={(e) => onChange({ candidates: e.target.value })}
            rows={3} spellCheck={false} placeholder={"/internal\n/beta\n/legacy"}
            className="bg-fq-app border border-fq-line-strong w-full rounded px-2.5 py-2 font-fq-mono text-xs text-fq-text" />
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
        <span className="bg-fq-raised rounded px-1.5 py-0.5 font-fq-mono text-fq-soft">
          {finding.check === "version" ? "version" : "endpoint"}
        </span>
        <span className="font-fq-mono text-fq-muted">{finding.verdict}</span>
      </div>
      <div className="bg-fq-app border border-fq-line space-y-1 rounded p-3 font-fq-mono text-[11px] text-fq-soft">
        <div className="break-all text-fq-soft">{ev.request}</div>
        <div className="text-fq-muted">
          HTTP {ev.status}{ev.control_status ? ` · control HTTP ${ev.control_status}` : ""}
        </div>
        {ev.note && <div className="break-all text-fq-muted">{ev.note}</div>}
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
        <span className="bg-fq-warn-bg rounded px-1.5 py-0.5 font-fq-mono text-fq-warn">
          {redirect ? "redirect followed" : "upstream reflected"}
        </span>
        {ev.inject_location && <span className="font-fq-mono text-fq-muted">{ev.inject_location}</span>}
      </div>
      <div className="bg-fq-app border border-fq-line space-y-1 rounded p-3 font-fq-mono text-[11px] text-fq-soft">
        <div className="break-all text-fq-warn">{ev.request}</div>
        <div className="text-fq-muted">
          target HTTP {ev.target_status}
          {redirect ? " · followed upstream 302" : " · echoed upstream marker"}
        </div>
        {ev.note && <div className="break-all text-fq-muted">{ev.note}</div>}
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
        <Lock size={16} className="text-fq-link" />
        <h3 className="text-[13px] font-semibold text-fq-text">Saved scans</h3>
      </div>
      <p className="mb-4 text-xs text-fq-muted">
        Save this configuration — target and identities, with secrets encrypted on
        the server — and re-run it later without re-entering credentials. Saved
        re-runs are read-only (no destructive tests).
      </p>

      <div className="mb-4 flex gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name this config (e.g. Staging orders API)"
          className="bg-fq-app border border-fq-line-strong h-8 flex-1 rounded px-2.5 text-[13px] text-fq-text"
        />
        <button
          type="button"
          onClick={onSave}
          disabled={!canSave}
          className="bg-fq-action text-fq-on-action hover:bg-fq-action-hover inline-flex h-8 items-center rounded px-3 text-[13px] font-semibold disabled:opacity-40"
          title={!canSave ? "Enter a name, a valid target, and at least two accounts with credentials" : "Save this config (encrypted)"}
        >
          Save
        </button>
      </div>

      {error && (
        <div className="bg-fq-fail-bg border border-fq-fail-line mb-3 flex items-start gap-2 rounded p-3 text-xs text-fq-fail">
          <AlertTriangle size={14} className="mt-0.5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <p className="text-xs text-fq-muted">Loading saved scans…</p>
      ) : entries.length === 0 ? (
        <p className="text-xs text-fq-muted">No saved scans yet.</p>
      ) : (
        <div className="space-y-2">
          {entries.map((e) => (
            <div
              key={e.entry_id}
              className="bg-fq-app border border-fq-line flex items-center justify-between gap-3 rounded p-3"
            >
              <div className="min-w-0">
                <div className="truncate text-[13px] font-medium text-fq-text">{e.name}</div>
                <div className="truncate text-[11px] text-fq-muted">
                  {e.target} · {(e.identity_labels || []).join(", ")}
                </div>
              </div>
              <div className="flex flex-shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => onRun(e.entry_id)}
                  disabled={runningId === e.entry_id}
                  className="bg-fq-action text-fq-on-action hover:bg-fq-action-hover inline-flex h-[26px] items-center gap-1.5 rounded px-2.5 text-xs font-semibold disabled:opacity-50"
                >
                  {runningId === e.entry_id ? (
                    <>
                      <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-fq-on-action/40 border-t-fq-on-action" />
                      Running…
                    </>
                  ) : (
                    <>
                      <PlayCircle size={13} /> Run
                    </>
                  )}
                </button>
                <button type="button" onClick={() => onDelete(e.entry_id)}
                        className="text-fq-muted hover:text-fq-fail" aria-label="Delete saved scan">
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
