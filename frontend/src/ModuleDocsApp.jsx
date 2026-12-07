import React, { useEffect } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { ArrowRight, BookOpen, CheckCircle2, Lightbulb } from "lucide-react";
import ModuleLayout from "./components/ModuleLayout.jsx";
import { MODULE_DOCS, MODULE_DOC_GROUPS, MODULE_DOC_ALIASES } from "./docs/moduleDocs.js";

/**
 * ModuleDocsApp — /help/:moduleId
 * ────────────────────────────────────────────────────────────────────────────
 * The page behind every "Docs" button on the module hub: step-by-step
 * instructions for using one page of the platform. Every page shares this
 * layout; the words live in docs/moduleDocs.js, grouped by hub card (area).
 */

function SectionHeading({ children }) {
  return (
    <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-cyan-300/80">
      {children}
    </h2>
  );
}

function BulletList({ items, icon, iconClass }) {
  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-2.5 text-sm leading-relaxed text-slate-300">
          {React.createElement(icon, {
            size: 16,
            className: `mt-0.5 flex-shrink-0 ${iconClass}`,
          })}
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

export default function ModuleDocsApp({ user, onLogout }) {
  const { moduleId } = useParams();
  const navigate = useNavigate();
  const doc = MODULE_DOCS[moduleId];

  useEffect(() => {
    window.scrollTo(0, 0);
    if (doc) document.title = `How to use ${doc.title} | Flasqo Docs`;
  }, [moduleId, doc]);

  if (!doc) {
    const alias = MODULE_DOC_ALIASES[moduleId];
    return <Navigate to={alias ? `/help/${alias}` : "/"} replace />;
  }

  return (
    <ModuleLayout title="Docs" subtitle={doc.title} user={user} onLogout={onLogout}>
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:flex-row lg:gap-10 lg:py-10">
        {/* Module picker: a dropdown on small screens, a sidebar on large ones */}
        <div className="lg:hidden">
          <label htmlFor="docs-module" className="mb-1.5 block text-xs font-medium text-slate-400">
            Page
          </label>
          <select
            id="docs-module"
            value={moduleId}
            onChange={(e) => navigate(`/help/${e.target.value}`)}
            className="w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2.5 text-sm text-white"
          >
            {MODULE_DOC_GROUPS.map((group) => (
              <optgroup key={group.area} label={group.area}>
                {group.ids.map((id) => (
                  <option key={id} value={id}>
                    {MODULE_DOCS[id].tab || MODULE_DOCS[id].title}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>

        <nav
          aria-label="All module docs"
          className="hidden w-60 flex-shrink-0 lg:block"
        >
          <div className="sticky top-[84px]">
            <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Docs
            </div>
            <div className="max-h-[calc(100vh-140px)] space-y-4 overflow-y-auto pr-1">
              {MODULE_DOC_GROUPS.map((group) => {
                const single = group.ids.length === 1;
                return (
                  <div key={group.area}>
                    {!single && (
                      <div className="px-3 pb-1 text-sm font-semibold text-slate-200">
                        {group.area}
                      </div>
                    )}
                    <ul className={single ? "" : "ml-3 space-y-0.5 border-l border-white/10 pl-1"}>
                      {group.ids.map((id) => {
                        const active = id === moduleId;
                        const tone = active
                          ? "bg-cyan-400/10 font-medium text-cyan-200"
                          : single
                            ? "font-semibold text-slate-200 hover:bg-white/5 hover:text-white"
                            : "text-slate-400 hover:bg-white/5 hover:text-white";
                        return (
                          <li key={id}>
                            <Link
                              to={`/help/${id}`}
                              aria-current={active ? "page" : undefined}
                              className={`block rounded-lg px-3 py-1.5 text-sm transition-colors duration-200 ${tone}`}
                            >
                              {single ? group.area : MODULE_DOCS[id].tab}
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </div>
          </div>
        </nav>

        <main className="min-w-0 flex-1 lg:max-w-3xl">
          <p className="text-sm font-medium text-cyan-300">How to use</p>
          <h1 className="mt-1 text-2xl font-bold text-white sm:text-3xl">{doc.title}</h1>
          <p className="mt-3 text-base leading-relaxed text-slate-300">{doc.summary}</p>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">
            <span className="font-medium text-slate-300">When to use it: </span>
            {doc.whenToUse}
          </p>

          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              to={doc.route}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors duration-200 hover:bg-blue-500"
            >
              Open {doc.shortTitle || doc.title}
              <ArrowRight size={15} />
            </Link>
            {doc.guideHref && (
              <a
                href={doc.guideHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-4 py-2.5 text-sm font-medium text-slate-300 transition-colors duration-200 hover:border-white/25 hover:text-white"
              >
                <BookOpen size={15} />
                Learn the concepts
              </a>
            )}
          </div>

          <section className="mt-8 rounded-xl border border-white/10 bg-slate-900/60 p-5">
            <SectionHeading>Before you start</SectionHeading>
            <BulletList items={doc.before} icon={CheckCircle2} iconClass="text-cyan-400" />
          </section>

          <section className="mt-8">
            <SectionHeading>Steps</SectionHeading>
            <ol className="space-y-3">
              {doc.steps.map((step, index) => (
                <li
                  key={step.title}
                  className="flex gap-4 rounded-xl border border-white/10 bg-slate-900/60 p-4"
                >
                  <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full border border-cyan-400/30 bg-cyan-400/10 text-sm font-semibold text-cyan-200">
                    {index + 1}
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-white">{step.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-slate-300">{step.detail}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <section className="mt-8">
            <SectionHeading>Reading the results</SectionHeading>
            <BulletList items={doc.results} icon={CheckCircle2} iconClass="text-emerald-400" />
          </section>

          {doc.tips?.length > 0 && (
            <section className="mt-8 rounded-xl border border-amber-400/20 bg-amber-400/5 p-5">
              <SectionHeading>Tips</SectionHeading>
              <BulletList items={doc.tips} icon={Lightbulb} iconClass="text-amber-300" />
            </section>
          )}
        </main>
      </div>
    </ModuleLayout>
  );
}
