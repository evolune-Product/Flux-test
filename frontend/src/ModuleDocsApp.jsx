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
    <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-fq-link">
      {children}
    </h2>
  );
}

function BulletList({ items, icon, iconClass }) {
  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-2.5 text-[13px] leading-relaxed text-fq-soft">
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
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-4 sm:px-6 lg:flex-row lg:gap-10 lg:py-10">
        {/* Module picker: a dropdown on small screens, a sidebar on large ones */}
        <div className="lg:hidden">
          <label htmlFor="docs-module" className="mb-1.5 block text-xs font-medium text-fq-muted">
            Page
          </label>
          <select
            id="docs-module"
            value={moduleId}
            onChange={(e) => navigate(`/help/${e.target.value}`)}
            className="w-full rounded border border-fq-line bg-fq-panel px-3 py-2.5 text-[13px] text-fq-text"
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
            <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-fq-muted">
              Docs
            </div>
            <div className="max-h-[calc(100vh-140px)] space-y-4 overflow-y-auto pr-1">
              {MODULE_DOC_GROUPS.map((group) => {
                const single = group.ids.length === 1;
                return (
                  <div key={group.area}>
                    {!single && (
                      <div className="px-3 pb-1 text-[13px] font-semibold text-fq-soft">
                        {group.area}
                      </div>
                    )}
                    <ul className={single ? "" : "ml-3 space-y-0.5 border-l border-fq-line pl-1"}>
                      {group.ids.map((id) => {
                        const active = id === moduleId;
                        const tone = active
                          ? "bg-fq-info-bg font-medium text-fq-link"
                          : single
                            ? "font-semibold text-fq-soft hover:bg-fq-raised hover:text-fq-text"
                            : "text-fq-muted hover:bg-fq-raised hover:text-fq-text";
                        return (
                          <li key={id}>
                            <Link
                              to={`/help/${id}`}
                              aria-current={active ? "page" : undefined}
                              className={`block rounded px-3 py-1.5 text-[13px] transition-colors duration-200 ${tone}`}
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
          <p className="text-[13px] font-medium text-fq-link">How to use</p>
          <h1 className="mt-1 text-[13px] font-semibold text-fq-text sm:text-base">{doc.title}</h1>
          <p className="mt-3 text-[13px] leading-relaxed text-fq-soft">{doc.summary}</p>
          <p className="mt-2 text-[13px] leading-relaxed text-fq-muted">
            <span className="font-medium text-fq-soft">When to use it: </span>
            {doc.whenToUse}
          </p>

          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              to={doc.route}
              className="inline-flex items-center gap-2 rounded bg-fq-action px-4 py-2.5 text-[13px] font-semibold text-fq-on-action transition-colors duration-200 hover:bg-fq-action-hover"
            >
              Open {doc.shortTitle || doc.title}
              <ArrowRight size={15} />
            </Link>
            {doc.guideHref && (
              <a
                href={doc.guideHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded border border-fq-line px-4 py-2.5 text-[13px] font-medium text-fq-soft transition-colors duration-200 hover:border-fq-line-strong hover:text-fq-text"
              >
                <BookOpen size={15} />
                Learn the concepts
              </a>
            )}
          </div>

          <section className="mt-8 rounded border border-fq-line bg-fq-panel p-4">
            <SectionHeading>Before you start</SectionHeading>
            <BulletList items={doc.before} icon={CheckCircle2} iconClass="text-fq-link" />
          </section>

          <section className="mt-8">
            <SectionHeading>Steps</SectionHeading>
            <ol className="space-y-3">
              {doc.steps.map((step, index) => (
                <li
                  key={step.title}
                  className="flex gap-4 rounded border border-fq-line bg-fq-panel p-4"
                >
                  <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full border border-fq-focus bg-fq-info-bg text-[13px] font-semibold text-fq-link">
                    {index + 1}
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-[13px] font-semibold text-fq-text">{step.title}</h3>
                    <p className="mt-1 text-[13px] leading-relaxed text-fq-soft">{step.detail}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <section className="mt-8">
            <SectionHeading>Reading the results</SectionHeading>
            <BulletList items={doc.results} icon={CheckCircle2} iconClass="text-fq-pass" />
          </section>

          {doc.tips?.length > 0 && (
            <section className="mt-8 rounded border border-fq-warn bg-fq-warn-bg p-4">
              <SectionHeading>Tips</SectionHeading>
              <BulletList items={doc.tips} icon={Lightbulb} iconClass="text-fq-warn" />
            </section>
          )}
        </main>
      </div>
    </ModuleLayout>
  );
}
