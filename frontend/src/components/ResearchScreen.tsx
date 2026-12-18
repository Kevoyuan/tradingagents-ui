import { localToday } from '../lib/dates';
import { useLocale } from '../lib/locale';
import React, { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeSanitize from 'rehype-sanitize';
import { RunEvent, RunHeader } from '../types';

const EXAMPLES = [
  ['Recent earnings', 'What changed in the latest earnings report, and what drove the changes?'],
  ['Catalysts & risks', 'What upcoming catalysts and downside risks are supported by the available evidence?'],
  ['Check a thesis', 'What evidence supports or challenges the company’s growth thesis?'],
];
const outline = 'desk-button';
const primary = 'desk-button desk-button-primary';
const field = 'desk-field';
const input = 'mt-1 ' + field;
const draftKey = 'tradingagents:research-draft:v1';
type Draft = { ticker: string; question: string; tradeDate: string | null; parent?: { id: string; question: string } };
// A null cutoff follows the current local day; an explicit string (even empty) is kept.
const emptyDraft: Draft = { ticker: '', question: '', tradeDate: null };

function getDraft(): Draft {
  try {
    const saved = JSON.parse(sessionStorage.getItem(draftKey) || 'null');
    if (saved && typeof saved.ticker === 'string' && typeof saved.question === 'string' && (saved.tradeDate === null || typeof saved.tradeDate === 'string')) {
      return {
        ticker: saved.ticker, question: saved.question, tradeDate: saved.tradeDate,
        parent: saved.parent && typeof saved.parent.id === 'string' && typeof saved.parent.question === 'string'
          ? { id: saved.parent.id, question: saved.parent.question } : undefined,
      };
    }
  } catch { /* Storage is optional. */ }
  return emptyDraft;
}
const isActive = (run?: RunHeader | null) => run?.status === 'running' || run?.status === 'pending';
const runPath = (id: string) => '/research/' + encodeURIComponent(id);
const questionOf = (run: RunHeader) => typeof run.config?.question === 'string' ? run.config.question : '';
const when = (run: RunHeader, locale: string) => {
  const date = new Date(run.created_at);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
};
const splitSources = (markdown: string) => {
  // GFM headings at the top level, ignoring fenced code. Preserve source numbering and order.
  let fence: string | null = null;
  let start = -1;
  let finish = markdown.length;
  let offset = 0;
  for (const line of markdown.split('\n')) {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})/);
    if (marker) {
      if (!fence) fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length && !line.trim().slice(marker[1].length).trim()) fence = null;
    } else if (!fence) {
      if (start < 0 && /^ {0,3}#{1,2}\s+Sources\s*#*\s*$/i.test(line)) start = offset + line.length + 1;
      else if (start >= 0 && /^ {0,3}#{1,2}\s+/.test(line)) { finish = offset; break; }
    }
    offset += line.length + 1;
  }
  if (start < 0) return { body: markdown, sources: '' };
  const heading = markdown.lastIndexOf('\n', start - 2) + 1;
  return { body: (markdown.slice(0, heading) + markdown.slice(finish)).trim(), sources: markdown.slice(start, finish).trim() };
};

interface ResearchScreenProps {
  available: boolean | null;
  researchModel?: string;
  researchVersion?: string;
  availabilityError: boolean;
  onboarding?: React.ReactNode;
  header: RunHeader | null;
  selectedId?: string;
  fullReport?: boolean;
  events: RunEvent[];
  elapsed: string;
  busy: boolean;
  cancelling: boolean;
  cancelError: string | null;
  activeAgent: string | null;
  onClassic: () => void;
  onCancel: () => void;
  onNavigate: (path: string) => void;
  onAdoptActive: (id: string) => void;
  onStart: (values: { ticker: string; question: string; tradeDate?: string; parentRunId?: string }) => Promise<unknown>;
}

const Markdown = ({ children }: { children: string }) =>
  <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeSanitize]}>{children}</ReactMarkdown>;

export function ResearchScreen({
  available, researchModel, researchVersion, availabilityError, onboarding, header, selectedId, fullReport, events, elapsed, busy, cancelling,
  cancelError, activeAgent, onClassic, onCancel, onNavigate, onAdoptActive, onStart,
}: ResearchScreenProps) {
  const { t, locale } = useLocale();
  const [draft, setDraft] = useState(getDraft);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<RunHeader[]>([]);
  const [historyError, setHistoryError] = useState(false);
  const [search, setSearch] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [snapshot, setSnapshot] = useState<{ id: string; run: RunHeader | null; error?: string }>();
  const [archived, setArchived] = useState<{ run_id: string; markdown: string; complete: boolean }>();
  const [archiveError, setArchiveError] = useState<{ id: string; message: string }>();
  const [download, setDownload] = useState<{ markdown: string; url: string }>();
  const questionRef = useRef<HTMLTextAreaElement>(null);
  const evidenceRef = useRef<HTMLElement>(null);
  const tickerEditedRef = useRef<boolean>(false);

  useEffect(() => { try { sessionStorage.setItem(draftKey, JSON.stringify(draft)); } catch { /* optional */ } }, [draft]);
  const refreshKey = `${header?.run_id ?? ''}:${header?.status ?? ''}`;
  const hasOtherActiveRun = history.some(item => item.run_id !== header?.run_id && isActive(item));
  useEffect(() => {
    const abort = new AbortController();
    let fetching = false;
    const refresh = async () => {
      if (fetching || abort.signal.aborted) return;
      fetching = true;
      try {
        const res = await fetch('/api/runs', { signal: abort.signal });
        if (!res.ok) throw new Error('History unavailable');
        const rows = await res.json() as RunHeader[];
        if (!abort.signal.aborted) {
          setHistory(rows.filter(row => row.config?.engine === 'research-v1'));
          setHistoryError(false);
        }
      } catch {
        if (!abort.signal.aborted) setHistoryError(true);
      } finally { fetching = false; }
    };
    void refresh();
    // An archived direct link may not be subscribed to the run started in a
    // different tab. Refresh only while such a run could be blocking this draft.
    const timer = hasOtherActiveRun ? window.setInterval(refresh, 1500) : undefined;
    window.addEventListener('focus', refresh);
    return () => {
      abort.abort();
      window.removeEventListener('focus', refresh);
      if (timer !== undefined) window.clearInterval(timer);
    };
  }, [refreshKey, hasOtherActiveRun]);

  const selectedIsCurrent = !selectedId || header?.run_id === selectedId;
  useEffect(() => {
    if (!selectedId || selectedIsCurrent) return;
    const abort = new AbortController();
    fetch('/api/runs/' + encodeURIComponent(selectedId), { signal: abort.signal }).then(async res => {
      if (!res.ok) throw new Error('This research run could not be opened.');
      const run = await res.json() as RunHeader;
      if (run.run_id !== selectedId || run.config?.engine !== 'research-v1') throw new Error('This is not a v1 research run.');
      if (!abort.signal.aborted) setSnapshot({ id: selectedId, run });
    }).catch(err => {
      if (!abort.signal.aborted) setSnapshot({ id: selectedId, run: null, error: err.message });
    });
    return () => abort.abort();
  }, [selectedId, selectedIsCurrent, refreshKey]);

  const run = selectedIsCurrent ? header : snapshot?.id === selectedId ? snapshot.run : null;
  const detailError = selectedId && snapshot?.id === selectedId && !selectedIsCurrent ? snapshot.error : undefined;
  const runId = run?.run_id;
  const active = isActive(run);

  // Default the composer's ticker to the currently viewed run's ticker unless
  // the user explicitly typed a different ticker or locked a follow-up context.
  useEffect(() => {
    const nextTicker = run?.ticker?.trim().toUpperCase();
    if (!nextTicker || tickerEditedRef.current) return;
    setDraft(old => {
      if (old.parent) return old;
      if (old.ticker.trim().toUpperCase() === nextTicker) return old;
      return { ...old, ticker: nextTicker };
    });
  }, [run?.run_id, run?.ticker]);
  const currentEvents = selectedIsCurrent ? events : [];
  const streamResult = runId ? [...currentEvents].reverse().find(e => e.run_id === runId && e.kind === 'report_section' &&
    e.payload.key === 'research_v1' && typeof e.payload.markdown === 'string') : undefined;
  useEffect(() => {
    if (!runId || active || (run?.status !== 'completed' && run?.status !== 'failed') || streamResult) return;
    const abort = new AbortController();
    fetch(`/api/runs/${encodeURIComponent(runId)}/report`, { signal: abort.signal }).then(async res => {
      if (!res.ok) throw new Error(res.status === 404 ? 'No saved answer was found for this run.' : 'The saved answer could not be loaded.');
      const doc = await res.json();
      if (doc.run_id !== runId || typeof doc.markdown !== 'string') throw new Error('The saved answer did not match this run.');
      if (!abort.signal.aborted) setArchived(doc);
    }).catch(err => { if (!abort.signal.aborted) setArchiveError({ id: runId, message: err.message }); });
    return () => abort.abort();
  }, [runId, active, run?.status, streamResult]);

  const stored = runId && archived?.run_id === runId ? archived : null;
  const markdown: string | undefined = streamResult?.payload.markdown ?? stored?.markdown;
  const hasCompleteAnswer = Boolean(markdown) && (streamResult ? streamResult.payload.complete !== false : stored?.complete === true) && run?.status === 'completed';
  const partial = Boolean(markdown) && (streamResult?.payload.complete === false || stored?.complete === false || run?.status === 'failed');
  const sections = markdown ? splitSources(markdown) : null;
  useEffect(() => {
    if (!markdown) return;
    const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }));
    setDownload({ markdown, url });
    return () => URL.revokeObjectURL(url);
  }, [markdown]);
  const downloadUrl = markdown && download?.markdown === markdown ? download.url : null;
  const activeHeader = isActive(header) ? header : history.find(isActive);
  const slotBusy = Boolean(activeHeader);
  const rows = history.filter(r => (r.ticker + ' ' + questionOf(r)).toLowerCase().includes(search.trim().toLowerCase()));
  const dossierGroups = React.useMemo(() => {
    const map = new Map<string, RunHeader[]>();
    for (const r of rows) {
      const key = (r.ticker || '—').toUpperCase();
      const bucket = map.get(key);
      if (bucket) bucket.push(r);
      else map.set(key, [r]);
    }
    return [...map.entries()];
  }, [rows]);
  const start = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!available || busy || slotBusy || !draft.ticker.trim() || !draft.question.trim()) return;
    setError(null);
    try {
      const submittedTicker = draft.ticker.trim().toUpperCase();
      await onStart({ ticker: submittedTicker, question: draft.question.trim(),
        tradeDate: (draft.tradeDate ?? localToday()) || undefined, parentRunId: draft.parent?.id });
      tickerEditedRef.current = false;
      setDraft(old => ({ ...old, ticker: submittedTicker, question: '', parent: undefined }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start research.');
    }
  };
  const prefill = (useContext: boolean) => {
    if (!run) return;
    tickerEditedRef.current = false;
    setDraft({ ticker: run.ticker, tradeDate: run.trade_date, question: useContext ? '' : questionOf(run),
      parent: useContext ? { id: run.run_id, question: questionOf(run) } : undefined });
    setError(null);
    questionRef.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'center' });
    questionRef.current?.focus();
  };
  const link = (to: string) => (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    setHistoryOpen(false);
    onNavigate(to);
  };
  const newResearch = () => {
    if (run) setDraft({ ...emptyDraft, ticker: run.ticker });
    setError(null);
    setHistoryOpen(false);
    questionRef.current?.focus();
  };
  const status = cancelling && selectedIsCurrent ? 'Cancellation requested…' : run?.status === 'pending' ? 'Starting research…' :
    run?.status === 'running' ? 'Research in progress' : run?.status === 'cancelled' ? 'Research cancelled' :
    run?.status === 'failed' ? (partial ? 'Partial research' : 'Research failed') : 'Research complete';
  const runError = [...currentEvents].reverse().find(e => e.kind === 'error')?.payload.message ?? run?.error?.message;
  const classic = <button type="button" className="desk-button desk-button-quiet"
    onClick={onClassic} disabled={slotBusy || busy}>{t("Classic mode")}</button>;
  const sourcePanel = sections && (
    <section id="research-sources" ref={evidenceRef} tabIndex={-1}
      className="desk-evidence research-answer break-words" aria-labelledby="research-source-title">
      <h2 id="research-source-title" className="desk-section-label">{t("Sources")}</h2>
      {sections.sources ? <Markdown>{sections.sources}</Markdown> : <p className="text-sm text-mut">{t("No source list was returned for this answer.")}</p>}
    </section>
  );
  const answer = (
    <section aria-label={t("Research run")} className="desk-run">
      {run && <>
        <div className="desk-run-header">
          <div className="min-w-0 break-words" role="status">
            <div className="desk-run-meta">
              <code className="desk-ticker-pill">{run.ticker}</code>
              <span>{t("· Cutoff")} {run.trade_date}</span>
            </div>
            <div className="desk-run-status" data-status={run.status}>{t(status)}
              {selectedIsCurrent && active && ` · ${elapsed}${activeAgent ? ' · ' + activeAgent : ''}`}
            </div>
          </div>
          {active && selectedIsCurrent && <button type="button" onClick={onCancel} disabled={cancelling} className={outline}>{t("Cancel research")}</button>}
        </div>
        {questionOf(run) && (fullReport
          ? <h2 className="desk-question-title">{questionOf(run)}</h2>
          : <h1 className="desk-question-title">{questionOf(run)}</h1>)}
        {selectedIsCurrent && cancelError && <p role="alert" className="mt-3 text-sell">{t(cancelError)}</p>}
        {typeof runError === 'string' && <p role="alert" className="mt-3 break-words text-sell">{t(runError)}</p>}
        {sections && <article className="desk-reading research-answer" aria-labelledby="research-answer-title">
          <h2 id="research-answer-title" className="desk-section-label">{partial ? t("Partial answer") : t("Research answer")}</h2>
          <Markdown>{sections.body}</Markdown>
        </article>}
        {(sections || (!fullReport && !active)) && (
          <div className="desk-run-footer">
            {!fullReport && !active && (
              <div className="desk-actions">
                {hasCompleteAnswer && <button type="button" className="desk-button desk-button-soft" onClick={() => prefill(true)}>{t("Follow up")}</button>}
                <button type="button" className={outline} onClick={() => prefill(false)}>{t("Rerun")}</button>
                <button type="button" className={outline + ' lg:hidden'} onClick={newResearch}>{t("New research")}</button>
              </div>
            )}
            {sections && (
              <div className="desk-links">
                <a className="desk-text-link" href="#research-sources" onClick={e => {
                  e.preventDefault();
                  evidenceRef.current?.focus();
                  evidenceRef.current?.scrollIntoView({ block: 'nearest' });
                }}>{t("Check evidence")}</a>
                {downloadUrl && <a className="desk-text-link" href={downloadUrl} download={`${run.ticker}-${run.trade_date}-research.md`}>{t("Download Markdown")}</a>}
                {!fullReport && <a className="desk-text-link" href={runPath(run.run_id) + '/report'} onClick={link(runPath(run.run_id) + '/report')}>{t("View archived report")}</a>}
              </div>
            )}
          </div>
        )}
        {!markdown && !active && archiveError?.id === run.run_id &&
          <p className="mt-3 text-sm text-mut">{t(archiveError.message)}</p>}
        {!fullReport && currentEvents.length > 0 && (active ? (
          <section className="mt-5 rounded-lg border border-rule bg-page/70 px-4 py-3 text-sm" aria-label={t("Run activity")}>
            <div className="desk-section-label mb-2">{t("Run activity")}</div>
            <ol className="space-y-1.5 font-mono text-xs text-ink-2">
              {currentEvents.filter(event => event.kind === 'agent_status').slice(-20).map(event => {
                const st = String(event.payload.status || '');
                return (
                  <li key={event.seq} className="flex items-center gap-2">
                    <span className={`inline-block h-1.5 w-1.5 rounded-full ${st === 'running' ? 'bg-accent' : 'bg-faint'}`} aria-hidden="true" />
                    <span className={st === 'running' ? 'font-semibold text-ink' : 'text-mut'}>
                      {String(event.payload.agent || event.agent || 'Agent')} · {t(st)}
                    </span>
                  </li>
                );
              })}
            </ol>
          </section>
        ) : (
          <details className="mt-4 border-t border-rule-2 pt-3 text-sm text-mut">
            <summary className="cursor-pointer font-medium hover:text-ink">{t("Run activity")}</summary>
            <ol className="mt-2 space-y-1 font-mono text-xs">
              {currentEvents.filter(event => event.kind === 'agent_status').slice(-20).map(event =>
                <li key={event.seq}>{String(event.payload.agent || event.agent || 'Agent')} · {t(String(event.payload.status || ''))}</li>)}
            </ol>
          </details>
        ))}
      </>}
      {!run && <p className="text-sm text-mut">{t(detailError || 'Loading research…')}</p>}
    </section>
  );

  return (
    <div className="desk-page">
      {fullReport ? (
        <main data-testid="research-full-report" className="desk-report">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h1 className="desk-section-label">{t("Research report")}</h1>
            <a className={outline} href={runId ? runPath(runId) : '/'}
              onClick={link(runId ? runPath(runId) : '/')}>{t("← Back to research")}</a>
          </div>
          <div className="desk-grid" data-evidence={Boolean(sourcePanel)}>
            <div className="desk-center">{answer}</div>
            {sourcePanel && <div className="desk-side">{sourcePanel}</div>}
          </div>
        </main>
      ) : (
        <div className="desk-workspace">
          <div className="desk-toolbar lg:hidden">
            <button type="button" className={outline} aria-expanded={historyOpen}
              aria-controls="research-history" onClick={() => setHistoryOpen(v => !v)}>{historyOpen ? t("Hide history") : t("History")}</button>
            {classic}
          </div>
          <aside id="research-history" aria-label={t("Research history")}
            className={(historyOpen ? '' : 'hidden ') + 'desk-history'}>
            <button type="button" className="desk-button desk-history-new" onClick={newResearch}>
              <span aria-hidden="true">+</span> {t("New research")}
            </button>
            <h2 className="desk-section-label">{t("Research history")}</h2>
            <input aria-label={t("Search by ticker or question")} className={input} value={search}
              onChange={e => setSearch(e.target.value)} placeholder={t("Search ticker or question")} />
            <div className="desk-history-scroll">
              {historyError && <p className="mt-2 text-sm text-mut">{t("Research history unavailable.")}</p>}
              {dossierGroups.map(([tickerKey, items]) => (
                <div key={tickerKey} className="desk-dossier-group">
                  <div className="desk-dossier-head">
                    <span className="desk-dossier-ticker">{tickerKey}</span>
                    <span className="desk-dossier-count num">{items.length}</span>
                  </div>
                  <ul className="desk-history-list">
                    {items.map(r => <li key={r.run_id}>
                      <a aria-current={r.run_id === runId ? 'page' : undefined}
                        className="desk-history-entry"
                        href={runPath(r.run_id)} onClick={link(runPath(r.run_id))}>
                        <span className="desk-history-question">{questionOf(r) || t('Research') + ' ' + r.run_id}</span>
                        <span className="desk-history-time">{when(r, locale)} · {t(r.status)}</span>
                      </a>
                    </li>)}
                  </ul>
                </div>
              ))}
              {!rows.length && !historyError && <p className="mt-2 text-xs text-faint">{search ? t("No matching runs.") : t("No research runs yet.")}</p>}
            </div>
            <div className="desk-history-footer">
              <a className="desk-archive-link" href="/reports" onClick={link('/reports')}>{t("Browse complete archive")}</a>
              <div className="hidden lg:block">{classic}</div>
            </div>
          </aside>
          <main className="desk-main" data-has-run={Boolean(run || selectedId)}>
            {!(run && questionOf(run)) && !(run || selectedId) && <div className="desk-intro">
              <h1>{t("Research desk")}</h1>
              {!selectedId && <p>{t("Ask about a ticker, check the evidence, then continue your research.")}</p>}
            </div>}
            <div className="desk-grid" data-evidence={Boolean(sourcePanel)}>
              <div className={run || selectedId ? 'desk-stage-col' : 'desk-center'}>
                {!(run && questionOf(run)) && Boolean(run || selectedId) && <div className="desk-intro max-w-[740px] mx-auto w-full">
                  <h1>{t("Research desk")}</h1>
                </div>}
                {activeHeader && (!selectedIsCurrent || activeHeader.run_id !== runId) && (
                  <div className={run || selectedId ? 'max-w-[740px] mx-auto w-full mb-4' : 'mb-4'}>
                    <button type="button" className={outline}
                      onClick={() => onAdoptActive(activeHeader.run_id)}>{t("Return to active run ·")} {activeHeader.ticker}</button>
                  </div>
                )}
                {(run || selectedId) && answer}
                {onboarding || (
                  <div className={run || selectedId ? 'desk-dock-wrap' : ''}>
                    <form onSubmit={start} className="desk-composer" data-compact={Boolean(run || selectedId)} aria-label={t("Research composer")}>
                      <div className="desk-composer-head">
                        <label className="desk-composer-title" htmlFor="research-question">{t("Research question")}</label>
                        <div className="flex items-center gap-2">
                          {researchModel && (
                            <span className="rounded bg-nav px-2 py-0.5 font-mono text-[11px] text-mut" data-testid="research-engine-model">
                              {researchVersion ? `v${researchVersion} · ` : ''}{researchModel}
                            </span>
                          )}
                          {draft.parent && <button type="button" className={outline} onClick={() => setDraft(old => ({ ...old, parent: undefined }))}>{t("Clear context")}</button>}
                        </div>
                      </div>
                      {draft.parent && <p className="desk-context break-words">{t("Using run")} {draft.parent.id} {t("as context:")} {draft.parent.question}</p>}
                      <textarea ref={questionRef} id="research-question" className={field} rows={run ? 2 : 3} maxLength={4000} required
                        placeholder={t("What changed in the company’s latest quarter?")} value={draft.question}
                        onChange={e => setDraft(old => ({ ...old, question: e.target.value }))} />
                      {!run && <div className="flex flex-wrap gap-2" aria-label={t("Example questions")}>
                        {EXAMPLES.map(([label, sample]) => <button className="desk-button desk-example" key={label} type="button" onClick={() => {
                          setDraft(old => ({ ...old, question: t(sample) }));
                          questionRef.current?.focus();
                        }}>{t(label)}</button>)}
                      </div>}
                      <div className="desk-composer-bar">
                        <div className="desk-composer-fields">
                          <div className="desk-field-group desk-field-ticker">
                            <label htmlFor="research-ticker">{t("Ticker symbol")}</label>
                            <input id="research-ticker" className={field + ' desk-ticker-input'} value={draft.ticker} maxLength={24} readOnly={Boolean(draft.parent)}
                              onChange={e => {
                                tickerEditedRef.current = e.target.value.trim().length > 0;
                                setDraft(old => ({ ...old, ticker: e.target.value }));
                              }}
                              placeholder={t("e.g. AAPL")} autoCapitalize="characters" spellCheck={false} required />
                          </div>
                          <div className="desk-field-group desk-field-cutoff">
                            <label htmlFor="research-cutoff">
                              {t("Research cutoff")} <span className="font-normal text-faint">{t("(optional)")}</span>
                            </label>
                            <div className="flex items-stretch gap-2">
                              <input id="research-cutoff" className={field + ' num'} type="date"
                                value={draft.tradeDate ?? localToday()} readOnly={Boolean(draft.parent)}
                                onChange={e => setDraft(old => ({ ...old, tradeDate: e.target.value }))} />
                              <button className={outline + ' shrink-0'} type="button" disabled={Boolean(draft.parent)}
                                onClick={() => setDraft(old => ({ ...old, tradeDate: localToday() }))}>{t("Today")}</button>
                            </div>
                          </div>
                        </div>
                        <div className="desk-composer-footer">
                          <button className={primary} type="submit" disabled={!available || busy || slotBusy || !draft.ticker.trim() || !draft.question.trim()}>
                            {busy ? t("Starting research…") : slotBusy ? t("Research already running") : t("Start research")}
                          </button>
                        </div>
                      </div>
                      {error && <p role="alert" className="break-words text-sm text-sell">{t(error)}</p>}
                      {available !== true && <p role={availabilityError ? 'alert' : 'status'} className="text-sm text-mut">
                        {availabilityError ? t("Could not check the research engine. Reload to try again.") : available === null ?
                          t("Checking the research engine…") :
                          t("TradingAgents v1 is unavailable. Open the UI on localhost with the v1 CLI configured, or use Classic mode.")}
                      </p>}
                    </form>
                  </div>
                )}
              </div>
              {sourcePanel && <div className="desk-side">{sourcePanel}</div>}
            </div>
          </main>
        </div>
      )}
    </div>
  );
}
