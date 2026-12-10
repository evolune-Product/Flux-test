import React, { useState } from 'react';
import {
  Badge, Button, Field, IconButton, Input, MethodTag, Modal, Select,
  Table, TD, TH, THead, TR, Tabs, Textarea, ThemeToggle,
} from './ui';
import { Settings } from 'lucide-react';

// Internal reference page (/ui-kit): every shared part in the current theme.
// Use it to check a token or component change in dark and light before a
// page that depends on it is touched.

const TABS = [
  { id: 'params', label: 'Params' },
  { id: 'headers', label: 'Headers', count: 6 },
  { id: 'body', label: 'Body' },
  { id: 'tests', label: 'Tests', count: 8 },
];

const SWATCHES = [
  'app', 'panel', 'raised', 'selected', 'line', 'line-strong',
  'text', 'soft', 'muted', 'action', 'focus',
  'pass', 'warn', 'fail', 'put', 'shield',
];

function Section({ title, children }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-fq-muted">{title}</h2>
      {children}
    </section>
  );
}

export default function UiKitApp() {
  const [tab, setTab] = useState('body');
  const [open, setOpen] = useState(false);

  return (
    <div className="min-h-[var(--fq-page-h)] bg-fq-app font-fq text-[13px] text-fq-text">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-fq-line px-6 py-3">
        <div>
          <h1 className="text-base font-semibold">Flasqo interface kit</h1>
          <p className="text-xs text-fq-muted">Shared parts and colours. Switch the theme to check both.</p>
        </div>
        <ThemeToggle />
      </header>

      <main className="mx-auto grid max-w-6xl grid-cols-1 gap-8 px-6 py-6 lg:grid-cols-2">
        <Section title="Colours">
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
            {SWATCHES.map((name) => (
              <div key={name}>
                <div className="h-10 rounded border border-fq-line-strong" style={{ background: `var(--fq-${name})` }} />
                <div className="mt-1 font-fq-mono text-[11px] text-fq-muted">{name}</div>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Buttons">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary">Send</Button>
            <Button>Generate tests</Button>
            <Button variant="outline">Save</Button>
            <Button variant="ghost">Cancel</Button>
            <Button variant="danger">Delete</Button>
            <Button disabled>Disabled</Button>
            <Button variant="outline" size="sm">Compact</Button>
            <IconButton label="Settings"><Settings size={16} /></IconButton>
          </div>
        </Section>

        <Section title="Fields">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Base URL" hint="The address every request starts with.">
              <Input mono defaultValue="https://api.example.com" />
            </Field>
            <Field label="Callback URL" error="Enter a full URL starting with https://">
              <Input mono defaultValue="not a url" />
            </Field>
            <Field label="Environment">
              <Select defaultValue="staging">
                <option value="staging">Staging</option>
                <option value="production">Production</option>
              </Select>
            </Field>
            <Field label="Disabled">
              <Input disabled defaultValue="Cannot be changed" />
            </Field>
            <Field label="Request body" className="sm:col-span-2">
              <Textarea mono rows={3} defaultValue={'{\n  "amount": 2500\n}'} />
            </Field>
          </div>
        </Section>

        <Section title="Tabs, method tags and status">
          <Tabs label="Request sections" tabs={TABS} value={tab} onChange={setTab} />
          <div className="flex flex-wrap items-center gap-4">
            {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => <MethodTag key={m} method={m} />)}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="pass">Passed</Badge>
            <Badge tone="fail">Failed</Badge>
            <Badge tone="warn">Potential</Badge>
            <Badge tone="info">Running</Badge>
            <Badge>Not run</Badge>
          </div>
        </Section>

        <Section title="Table">
          <Table>
            <THead>
              <tr><TH>Test</TH><TH>Kind</TH><TH>Result</TH><TH align="right">Time</TH></tr>
            </THead>
            <tbody>
              <TR><TD>Valid transfer returns 200</TD><TD muted>Functional</TD><TD><Badge tone="pass">Passed</Badge></TD><TD align="right" mono>184 ms</TD></TR>
              <TR tone="fail"><TD>Same idempotency key is not charged twice</TD><TD muted>Money flow</TD><TD><Badge tone="fail">Failed</Badge></TD><TD align="right" mono>212 ms</TD></TR>
              <TR><TD>Missing token returns 401</TD><TD muted>Auth</TD><TD><Badge tone="pass">Passed</Badge></TD><TD align="right" mono>61 ms</TD></TR>
            </tbody>
          </Table>
        </Section>

        <Section title="Dialog">
          <div><Button onClick={() => setOpen(true)}>Open dialog</Button></div>
          <Modal
            open={open}
            onClose={() => setOpen(false)}
            title="Delete this collection?"
            footer={<><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button variant="danger" onClick={() => setOpen(false)}>Delete</Button></>}
          >
            <p className="text-fq-soft">Its 12 requests and their saved tests are removed for everyone in the workspace.</p>
          </Modal>
        </Section>
      </main>
    </div>
  );
}
