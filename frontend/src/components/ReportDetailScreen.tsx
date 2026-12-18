import { useLocale } from '../lib/locale';
import React, { useEffect, useState } from 'react';
import { ReportDetail } from '../types';
import { ReportVerdictCard } from './ReportVerdictCard';
import { ReportTOC } from './ReportTOC';
import { AgentCollapsibleBlock } from './AgentCollapsibleBlock';
import { ReportExportWidget } from './ReportExportWidget';

interface ReportDetailScreenProps {
  ticker: string;
  date: string;
  onNavigate: (path: string) => void;
  onBack?: () => void;
  onBackLabel?: string;
}

export const ReportDetailScreen: React.FC<ReportDetailScreenProps> = ({
  ticker,
  date,
  onNavigate,
  onBack,
  onBackLabel = 'Reports',
}) => {
  const { t } = useLocale();
  const goBack = onBack ?? (() => onNavigate('/reports'));
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [report, setReport] = useState<ReportDetail | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Track collapsed/open state per agent block
  // Key: `${sectionSlug}-${agentSlug}`
  const [openBlocks, setOpenBlocks] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let cancelled = false;
    setOutlineOpen(false);
    setLoading(true);
    setError(null);

    fetch(`/api/reports/${encodeURIComponent(ticker)}/${encodeURIComponent(date)}`)
      .then(async (res) => {
        if (!res.ok) {
          const errData = await res.json().catch(() => null);
          throw new Error(errData?.detail || `HTTP ${res.status}: Failed to load report`);
        }
        return res.json();
      })
      .then((data: ReportDetail) => {
        if (cancelled) return;
        setReport(data);

        // Initially open all blocks so user can read smoothly, but user can collapse any
        const initialOpen: Record<string, boolean> = {};
        for (const sec of data.sections || []) {
          for (const blk of sec.blocks || []) {
            initialOpen[`${sec.slug}-${blk.slug}`] = true;
          }
        }
        setOpenBlocks(initialOpen);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err.message || String(err));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [ticker, date]);

  const toggleBlock = (sectionSlug: string, agentSlug: string) => {
    const key = `${sectionSlug}-${agentSlug}`;
    setOpenBlocks((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleExpandAll = () => {
    if (!report?.sections) return;
    const next: Record<string, boolean> = {};
    for (const sec of report.sections) {
      for (const blk of sec.blocks) {
        next[`${sec.slug}-${blk.slug}`] = true;
      }
    }
    setOpenBlocks(next);
  };

  const handleCollapseAll = () => {
    if (!report?.sections) return;
    const next: Record<string, boolean> = {};
    for (const sec of report.sections) {
      for (const blk of sec.blocks) {
        next[`${sec.slug}-${blk.slug}`] = false;
      }
    }
    setOpenBlocks(next);
  };

  const handleSelectAgentFromTOC = (sectionSlug: string, agentSlug: string) => {
    const key = `${sectionSlug}-${agentSlug}`;
    if (!openBlocks[key]) {
      setOpenBlocks((prev) => ({ ...prev, [key]: true }));
    }
  };

  if (loading) {
    return (
      <div className="p-12 flex flex-col items-center justify-center min-h-[400px] text-mut" data-testid="report-loading">
        <span className="inline-block w-5 h-5 border-2 border-mut border-t-transparent rounded-full animate-spin mb-3"></span>
        <div className="text-xs font-semibold tracking-[0.13em] uppercase">
          {t("Loading report for")} {ticker} ({date})...
        </div>
      </div>
    );
  }

  if (error || !report) {
    return (
      <div className="p-10" data-testid="report-error">
        <div className="mb-4">
          <button
            type="button"
            onClick={goBack}
            className="text-xs font-semibold tracking-[0.13em] uppercase text-mut hover:text-ink transition-colors bg-transparent border-0 cursor-pointer p-0"
          >
            {t("← Back to")} {t(onBackLabel)}
          </button>
        </div>
        <div className="p-6 border border-sell/40 bg-sell/5 text-sell max-w-2xl">
          <h3 className="text-sm font-bold uppercase tracking-wider mb-2">{t("Report Not Found")}</h3>
          <p className="text-sm m-0">{t(error || "Unable to display report")}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-w-0 min-h-screen bg-page flex flex-col font-grotesk" data-testid="report-screen">
      {/* Top Header / Breadcrumb Bar */}
      <header className="grid min-h-[58px] grid-cols-1 gap-2 border-b border-rule bg-paper px-4 py-2 sm:sticky sm:top-[var(--app-nav-height)] sm:z-30 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center md:px-8">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={goBack}
            className="text-xs font-semibold tracking-[0.1em] uppercase text-mut hover:text-accent transition-colors bg-transparent border-0 cursor-pointer p-0"
            data-testid="back-to-reports"
          >
            ← {t(onBackLabel)}
          </button>
          <span className="text-rule">/</span>
          <h1 className="min-w-0 break-words text-sm font-bold tracking-wider uppercase text-accent m-0 font-mono">
            {ticker} · {date}
          </h1>
        </div>

        {/* Export Widget */}
        <ReportExportWidget key={ticker + "\0" + date} ticker={ticker} date={date} />
      </header>

      {/* Verdict Band (driven by extract_verdict) */}
      <ReportVerdictCard
        verdict={report.verdict || null}
        ticker={ticker}
        tradeDate={date}
      />

      {/* Main Content Layout: Left Sections & Blocks, Right 2-level TOC */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] grow">
        <aside className="min-w-0 lg:order-2 bg-nav/60">
          <button type="button" className="m-4 min-h-11 rounded-lg border border-rule bg-paper px-4 text-sm font-semibold text-accent lg:hidden"
            aria-controls="report-outline" aria-expanded={outlineOpen} data-testid="report-outline-toggle"
            onClick={() => setOutlineOpen(open => !open)}>{outlineOpen ? t("Hide report outline") : t("Show report outline")}</button>
          <div id="report-outline" className={outlineOpen ? 'block' : 'hidden lg:block'}>
            <ReportTOC
              sections={report.sections}
              onSelectAgent={handleSelectAgentFromTOC}
              onExpandAll={handleExpandAll}
              onCollapseAll={handleCollapseAll}
            />
          </div>
        </aside>
        {/* Left Column: Five document sections */}
        <main className="min-w-0 space-y-10 bg-page p-4 sm:p-8 lg:order-1 lg:border-r lg:border-rule lg:p-10">
          {report.sections.map((section) => (
            <section
              key={section.slug}
              id={`section-${section.slug}`}
              className="scroll-mt-32"
              data-testid={`report-section-${section.slug}`}
            >
              {/* Document Section Heading (H2 in document hierarchy) */}
              <div className="flex items-baseline justify-between border-b border-rule pb-2.5 mb-5">
                <h2 className="min-w-0 break-words text-xs font-bold tracking-[0.12em] uppercase text-accent m-0">
                  {section.title}
                </h2>
                <span className="text-xs text-faint tracking-wider font-mono">
                  {section.blocks.length} {section.blocks.length === 1 ? 'AGENT' : 'AGENTS'}
                </span>
              </div>

              {/* Collapsible Agent Blocks */}
              <div className="space-y-4">
                {section.blocks.map((block) => {
                  const key = `${section.slug}-${block.slug}`;
                  const isOpen = !!openBlocks[key];

                  return (
                    <AgentCollapsibleBlock
                      key={block.slug}
                      sectionSlug={section.slug}
                      block={block}
                      isOpen={isOpen}
                      onToggle={() => toggleBlock(section.slug, block.slug)}
                    />
                  );
                })}
              </div>
            </section>
          ))}
        </main>

      </div>
    </div>
  );
};
