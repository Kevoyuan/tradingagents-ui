import { useLocale } from '../lib/locale';
import React, { useEffect, useState } from 'react';
import { ReportSummary } from '../types';

interface ReportsIndexScreenProps {
  onNavigate: (path: string) => void;
  /**
   * Changes when the selected run reaches a terminal state.
   *
   * The index was fetched once on mount, so a run started from the Settings
   * drawer (a modal over this screen) finished while the user sat on a list
   * that could not contain it, and the new report looked missing until they
   * navigated away and back.
   */
  refreshKey?: string;
}

export const ReportsIndexScreen: React.FC<ReportsIndexScreenProps> = ({ onNavigate, refreshKey = '' }) => {
  const { t } = useLocale();
  const [reports, setReports] = useState<ReportSummary[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);

    fetch('/api/reports')
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}: Failed to list reports`);
        }
        return res.json();
      })
      .then((data: ReportSummary[]) => {
        setReports(data || []);
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message || String(err));
        setLoading(false);
      });
  }, [refreshKey]);

  return (
    <div className="min-h-screen bg-page flex flex-col font-grotesk" data-testid="reports-index-screen">
      {/* Main Container */}
      <main className="w-full max-w-5xl mx-auto px-4 sm:px-8 lg:px-10 py-8 sm:py-10">
        <div className="border-b border-rule pb-4 mb-7">
          <div className="mb-1.5 text-[11px] font-bold tracking-[0.12em] uppercase text-accent">
            {t(reports.length === 1 ? '{count} REPORT ARCHIVED' : '{count} REPORTS ARCHIVED', { count: reports.length })}
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink m-0">
            {t("Historical Analysis Reports")}
          </h1>
          <p className="text-sm text-mut mt-1.5 m-0">
            {t("Reports discovered in logs archive with extracted verdicts and complete evidence trees.")}
          </p>
        </div>

        {loading && (
          <div className="py-12 text-center text-mut text-xs font-semibold tracking-wider uppercase" data-testid="reports-loading">
            {t("Loading reports index...")}
          </div>
        )}

        {error && (
          <div className="p-4 rounded-xl border border-sell/30 bg-sell/5 text-sell text-sm">
            {t("Failed to load reports:")} {error}
          </div>
        )}

        {!loading && !error && reports.length === 0 && (
          <div className="py-16 px-6 rounded-2xl border border-rule bg-paper text-center text-mut shadow-[var(--shadow-soft)]" data-testid="reports-empty">
            <div className="text-base font-semibold text-ink mb-1">{t("No reports found")}</div>
            <p className="text-xs text-faint max-w-md mx-auto m-0">
              {t("Completed runs automatically save multi-agent analysis reports to the logs directory.")}
            </p>
          </div>
        )}

        {!loading && !error && reports.length > 0 && (
          <div className="rounded-xl border border-rule divide-y divide-rule-2 bg-paper shadow-[var(--shadow-card)] overflow-hidden" data-testid="reports-table">
            <div className="grid grid-cols-[minmax(84px,130px)_minmax(96px,136px)_minmax(0,1fr)_auto] gap-3 px-4 sm:px-5 py-3 bg-nav/75 text-[11px] font-bold tracking-[0.12em] uppercase text-faint select-none">
              <div>{t("Ticker")}</div>
              <div>{t("Trade Date")}</div>
              <div>{t("Verdict Rating")}</div>
              <div className="text-right">{t("Sections")}</div>
            </div>

            {reports.map((rep) => {
              const rating = rep.verdict?.rating;
              let ratingColor = 'text-hold bg-hold/10 border-hold/25';
              if (rating === 'Buy' || rating === 'Overweight') {
                ratingColor = 'text-buy bg-buy/10 border-buy/25';
              } else if (rating === 'Underweight' || rating === 'Sell') {
                ratingColor = 'text-sell bg-sell/10 border-sell/25';
              }
              const href = `/reports/${encodeURIComponent(rep.ticker)}/${encodeURIComponent(rep.trade_date)}`;

              return (
                <a
                  key={`${rep.ticker}-${rep.trade_date}`}
                  href={href}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    onNavigate(href);
                  }}
                  className="grid grid-cols-[minmax(84px,130px)_minmax(96px,136px)_minmax(0,1fr)_auto] gap-3 px-4 sm:px-5 py-3.5 items-center hover:bg-page/70 focus-visible:outline-none focus-visible:bg-accent-soft/50 transition-colors cursor-pointer text-sm no-underline text-inherit"
                  data-testid={`report-row-${rep.ticker}-${rep.trade_date}`}
                >
                  <div>
                    <span className="inline-block px-2 py-0.5 rounded bg-accent-soft text-accent font-mono font-semibold text-xs tracking-wide">
                      {rep.ticker}
                    </span>
                  </div>
                  <div className="text-mut text-xs tracking-wide num font-mono">
                    {rep.trade_date}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    {rating ? (
                      <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold tracking-wider uppercase border ${ratingColor}`}>
                        {t(rating)}
                      </span>
                    ) : (
                      <span className="text-xs text-faint italic">{t("Pending / None")}</span>
                    )}
                    {rep.verdict?.price_target && (
                      <span className="text-xs text-mut num">
                        {t("target:")} {rep.verdict.price_target}
                      </span>
                    )}
                  </div>
                  <div className="text-right text-xs text-accent font-semibold tracking-wide num whitespace-nowrap">
                    {rep.sections_count} {t("sections →")}
                  </div>
                </a>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
};
