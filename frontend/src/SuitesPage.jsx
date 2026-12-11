import { useNavigate } from 'react-router-dom';
import { SUITES } from './DesktopShell.jsx';

// App-style launcher for all test suites (replaces the marketing landing grid in desktop mode).
export default function SuitesPage() {
  const navigate = useNavigate();
  return (
    <div className="h-full overflow-y-auto bg-fq-app text-fq-soft">
      <div className="max-w-5xl mx-auto px-4 py-10">
        <h1 className="text-[13px] font-semibold text-fq-text">Test Suites</h1>
        <p className="text-fq-muted mt-1 text-[13px] mb-8">Pick a testing approach. Each suite runs locally against your API.</p>
        <div className="grid grid-cols-3 gap-3">
          {SUITES.map(s => (
            <button key={s.path} onClick={() => navigate(s.path)}
              className="group text-left p-4 rounded bg-fq-panel border border-fq-line hover:border-fq-line-strong transition-colors">
              <s.icon size={22} className={`${s.color} mb-3`} />
              <h3 className="font-medium text-fq-text text-[13px]">{s.label}</h3>
              <p className="text-xs text-fq-muted mt-1">{s.desc}</p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
