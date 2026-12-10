import { apiFetch } from '../lib/api.js';

// The request model behind the workbench: what a request is, how environment
// variables are filled in, how its checks are evaluated against a response,
// and how it is turned into code. No interface code lives here.

export const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];

export const emptyKV = () => ({ key: '', value: '', enabled: true });

export const newDefinition = () => ({
  method: 'GET',
  url: '',
  params: [emptyKV()],
  headers: [emptyKV()],
  auth: { type: 'none', token: '', username: '', password: '', key: '', value: '', add_to: 'header' },
  body: { mode: 'none', raw: '', content_type: '', urlencoded: [emptyKV()], formdata: [emptyKV()], graphql_query: '', graphql_variables: '' },
  tests: [],
  timeout: 30,
  follow_redirects: true,
  verify_ssl: true,
});

// Fill missing fields on definitions loaded from imports/history
export const normalizeDefinition = (d) => {
  const base = newDefinition();
  const def = { ...base, ...d };
  def.auth = { ...base.auth, ...(d.auth || {}) };
  def.body = { ...base.body, ...(d.body || {}) };
  def.params = (d.params?.length ? d.params : [emptyKV()]);
  def.headers = (d.headers?.length ? d.headers : [emptyKV()]);
  def.body.urlencoded = def.body.urlencoded?.length ? def.body.urlencoded : [emptyKV()];
  def.body.formdata = def.body.formdata?.length ? def.body.formdata : [emptyKV()];
  def.tests = d.tests || [];
  return def;
};

// Replace {{var}} using the active environment
export const substitute = (text, vars) => {
  if (!text) return text;
  return text.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (m, name) => (name in vars ? vars[name] : m));
};

export const applyEnvironment = (def, envVars) => {
  const vars = {};
  (envVars || []).forEach(v => { if (v.enabled && v.key) vars[v.key] = v.value; });
  const sub = (t) => substitute(t, vars);
  return {
    ...def,
    url: sub(def.url),
    params: def.params.map(p => ({ ...p, key: sub(p.key), value: sub(p.value) })),
    headers: def.headers.map(h => ({ ...h, key: sub(h.key), value: sub(h.value) })),
    auth: {
      ...def.auth,
      token: sub(def.auth.token), username: sub(def.auth.username),
      password: sub(def.auth.password), key: sub(def.auth.key), value: sub(def.auth.value),
    },
    body: {
      ...def.body,
      raw: sub(def.body.raw),
      graphql_query: sub(def.body.graphql_query),
      graphql_variables: sub(def.body.graphql_variables),
      urlencoded: def.body.urlencoded.map(p => ({ ...p, key: sub(p.key), value: sub(p.value) })),
      formdata: def.body.formdata.map(p => ({ ...p, key: sub(p.key), value: sub(p.value) })),
    },
  };
};

// The checks a request can carry; evaluateAssertions below runs them.
export const CHECK_TYPES = [
  { id: 'status_equals', label: 'Status is', target: null, value: '200' },
  { id: 'body_contains', label: 'Body contains', target: null, value: 'text' },
  { id: 'json_path_equals', label: 'JSON value equals', target: '$.data.id', value: 'expected value' },
  { id: 'time_below_ms', label: 'Time is under (ms)', target: null, value: '500' },
  { id: 'header_exists', label: 'Header is present', target: 'Content-Type', value: 'value (optional)' },
];

export const getJsonPath = (obj, path) => {
  try {
    return path.replace(/^\$\.?/, '').split(/[.[\]]+/).filter(Boolean)
      .reduce((acc, k) => (acc == null ? undefined : acc[k]), obj);
  } catch { return undefined; }
};

export const evaluateAssertions = (tests, response) => {
  return (tests || []).filter(t => t.enabled).map(t => {
    let passed = false, actual = '';
    try {
      if (t.type === 'status_equals') {
        actual = String(response.status ?? '');
        passed = actual === String(t.value).trim();
      } else if (t.type === 'body_contains') {
        actual = '(body)';
        passed = (response.body || '').includes(t.value);
      } else if (t.type === 'json_path_equals') {
        const parsed = JSON.parse(response.body || 'null');
        const v = getJsonPath(parsed, t.target);
        actual = v === undefined ? '(missing)' : (typeof v === 'object' ? JSON.stringify(v) : String(v));
        passed = actual === String(t.value).trim();
      } else if (t.type === 'time_below_ms') {
        actual = `${response.time_ms} ms`;
        passed = response.time_ms < parseFloat(t.value);
      } else if (t.type === 'header_exists') {
        const h = (response.headers || []).find(x => x.key.toLowerCase() === t.target.toLowerCase());
        actual = h ? h.value : '(missing)';
        passed = !!h && (t.value === '' || h.value === t.value);
      }
    } catch (e) {
      actual = `error: ${e.message}`;
    }
    return { ...t, passed, actual };
  });
};

export const formatBytes = (n) => {
  if (n == null) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
};

// ─────────────────────────────────────────────
// Code snippet generation (Postman-style) — client-side, multi-language
// ─────────────────────────────────────────────

export const collectHeaders = (d) => {
  const h = {};
  d.headers.filter(x => x.enabled && x.key).forEach(x => { h[x.key] = x.value; });
  if (d.auth.type === 'bearer' && d.auth.token) h['Authorization'] = `Bearer ${d.auth.token}`;
  if (d.auth.type === 'apikey' && d.auth.key && d.auth.add_to === 'header') h[d.auth.key] = d.auth.value || '';
  if (['json', 'graphql'].includes(d.body.mode)) h['Content-Type'] = h['Content-Type'] || 'application/json';
  return h;
};

export const fullUrl = (d) => {
  const qs = d.params.filter(p => p.enabled && p.key).map(p => `${encodeURIComponent(p.key)}=${encodeURIComponent(p.value)}`).join('&');
  let u = d.url;
  if (d.auth.type === 'apikey' && d.auth.key && d.auth.add_to === 'query') {
    u += (u.includes('?') ? '&' : '?') + `${encodeURIComponent(d.auth.key)}=${encodeURIComponent(d.auth.value || '')}`;
  }
  return qs ? u + (u.includes('?') ? '&' : '?') + qs : u;
};

export const bodyString = (d) => {
  if (d.body.mode === 'json' || d.body.mode === 'raw') return d.body.raw || '';
  if (d.body.mode === 'graphql') {
    let vars = {};
    try { vars = JSON.parse(d.body.graphql_variables || '{}'); } catch { /* ignore */ }
    return JSON.stringify({ query: d.body.graphql_query || '', variables: vars });
  }
  if (d.body.mode === 'urlencoded') return d.body.urlencoded.filter(p => p.enabled && p.key).map(p => `${encodeURIComponent(p.key)}=${encodeURIComponent(p.value)}`).join('&');
  return '';
};

export const CODE_GENERATORS = {
  'curl': (d) => {
    const url = fullUrl(d); const h = collectHeaders(d); const body = bodyString(d);
    let s = `curl -X ${d.method} '${url}'`;
    Object.entries(h).forEach(([k, v]) => { s += ` \\\n  -H '${k}: ${v}'`; });
    if (d.auth.type === 'basic') s += ` \\\n  -u '${d.auth.username || ''}:${d.auth.password || ''}'`;
    if (body) s += ` \\\n  -d '${body.replace(/'/g, "'\\''")}'`;
    return s;
  },
  'JavaScript — fetch': (d) => {
    const h = collectHeaders(d); const body = bodyString(d);
    if (d.auth.type === 'basic') h['Authorization'] = `Basic \${btoa('${d.auth.username || ''}:${d.auth.password || ''}')}`;
    let bodyLine = '';
    if (body) bodyLine = `,\n  body: ${JSON.stringify(body)}`;
    return `const res = await fetch('${fullUrl(d)}', {\n  method: '${d.method}',\n  headers: ${JSON.stringify(h, null, 2).replace(/\n/g, '\n  ')}${bodyLine}\n});\nconst data = await res.json();\nconsole.log(data);`;
  },
  'Node — axios': (d) => {
    const h = collectHeaders(d); const body = bodyString(d);
    let cfg = `  method: '${d.method.toLowerCase()}',\n  url: '${fullUrl(d)}',\n  headers: ${JSON.stringify(h, null, 2).replace(/\n/g, '\n  ')}`;
    if (d.auth.type === 'basic') cfg += `,\n  auth: { username: '${d.auth.username || ''}', password: '${d.auth.password || ''}' }`;
    if (body) cfg += `,\n  data: ${d.body.mode === 'json' ? (body || '{}') : JSON.stringify(body)}`;
    return `import axios from 'axios';\n\nconst res = await axios({\n${cfg}\n});\nconsole.log(res.data);`;
  },
  'Python — requests': (d) => {
    const h = collectHeaders(d); const body = bodyString(d);
    let lines = [`import requests`, ``, `url = "${fullUrl(d)}"`, `headers = ${JSON.stringify(h, null, 4)}`];
    let call = `requests.${d.method.toLowerCase()}(url, headers=headers`;
    if (d.body.mode === 'json') { lines.push(`payload = ${body || '{}'}`); call += `, json=payload`; }
    else if (body) { lines.push(`payload = ${JSON.stringify(body)}`); call += `, data=payload`; }
    if (d.auth.type === 'basic') call += `, auth=("${d.auth.username || ''}", "${d.auth.password || ''}")`;
    call += `)`;
    lines.push(``, `res = ${call}`, `print(res.status_code, res.text)`);
    return lines.join('\n');
  },
  'Go — net/http': (d) => {
    const h = collectHeaders(d); const body = bodyString(d);
    let s = `package main\n\nimport (\n  "fmt"\n  "io"\n  "net/http"\n  "strings"\n)\n\nfunc main() {\n`;
    s += `  body := strings.NewReader(${JSON.stringify(body)})\n`;
    s += `  req, _ := http.NewRequest("${d.method}", "${fullUrl(d)}", body)\n`;
    Object.entries(h).forEach(([k, v]) => { s += `  req.Header.Set(${JSON.stringify(k)}, ${JSON.stringify(v)})\n`; });
    if (d.auth.type === 'basic') s += `  req.SetBasicAuth("${d.auth.username || ''}", "${d.auth.password || ''}")\n`;
    s += `  res, _ := http.DefaultClient.Do(req)\n  defer res.Body.Close()\n  out, _ := io.ReadAll(res.Body)\n  fmt.Println(res.Status, string(out))\n}`;
    return s;
  },
  'PHP — cURL': (d) => {
    const h = collectHeaders(d); const body = bodyString(d);
    let s = `<?php\n$ch = curl_init('${fullUrl(d)}');\ncurl_setopt($ch, CURLOPT_CUSTOMREQUEST, '${d.method}');\ncurl_setopt($ch, CURLOPT_RETURNTRANSFER, true);\n`;
    const hdrs = Object.entries(h).map(([k, v]) => `'${k}: ${v}'`).join(', ');
    if (hdrs) s += `curl_setopt($ch, CURLOPT_HTTPHEADER, [${hdrs}]);\n`;
    if (body) s += `curl_setopt($ch, CURLOPT_POSTFIELDS, ${JSON.stringify(body)});\n`;
    s += `$response = curl_exec($ch);\ncurl_close($ch);\necho $response;`;
    return s;
  },
  'Java — HttpClient': (d) => {
    const h = collectHeaders(d); const body = bodyString(d);
    let s = `HttpClient client = HttpClient.newHttpClient();\nHttpRequest request = HttpRequest.newBuilder()\n    .uri(URI.create("${fullUrl(d)}"))\n`;
    Object.entries(h).forEach(([k, v]) => { s += `    .header("${k}", "${v}")\n`; });
    const method = d.method === 'GET' ? '.GET()' : `.method("${d.method}", HttpRequest.BodyPublishers.ofString(${JSON.stringify(body)}))`;
    s += `    ${method}\n    .build();\nHttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());\nSystem.out.println(response.body());`;
    return s;
  },
};

export const api = {
  async get(path) { const r = await apiFetch(path); if (!r.ok) throw new Error(await r.text()); return r.json(); },
  async post(path, body) { const r = await apiFetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); if (!r.ok) throw new Error(await r.text()); return r.json(); },
  async put(path, body) { const r = await apiFetch(path, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); if (!r.ok) throw new Error(await r.text()); return r.json(); },
  async del(path) { const r = await apiFetch(path, { method: 'DELETE' }); if (!r.ok) throw new Error(await r.text()); return r.json(); },
};
