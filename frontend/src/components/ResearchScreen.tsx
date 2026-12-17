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
const outline = 'rounded-md border border-rule bg-[var(--desk-paper)] px-3 py-2 text-sm text-ink hover:border-[var(--desk-accent)] disabled:opacity-50';
const primary = 'rounded-md border border-[var(--desk-accent)] bg-[var(--desk-accent)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';
const field = 'block w-full min-w-0 rounded-md border border-rule bg-white px-3 py-2 text-sm text-ink focus:border-[var(--desk-accent)]';
const input = 'mt-1 ' + field;
const card = 'min-w-0 rounded-xl border border-rule bg-[var(--desk-paper)] p-4 sm:p-5';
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
  availabilityError: boolean;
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
  available, availabilityError, header, selectedId, fullReport, events, elapsed, busy, cancelling,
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
  const start = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!available || busy || slotBusy || !draft.ticker.trim() || !draft.question.trim()) return;
    setError(null);
    try {
      await onStart({ ticker: draft.ticker.trim().toUpperCase(), question: draft.question.trim(),
        tradeDate: (draft.tradeDate ?? localToday()) || undefined, parentRunId: draft.parent?.id });
      setDraft(old => ({ ...old, question: '', parent: undefined }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start research.');
    }
  };
  const prefill = (useContext: boolean) => {
    if (!run) return;
    setDraft({ ticker: run.ticker, tradeDate: run.trade_date, question: useContext ? '' : questionOf(run),
      parent: useContext ? { id: run.run_id, question: questionOf(run) } : undefined });
    setError(null);
    questionRef.current?.focus();
  };
  const link = (to: string) => (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    setHistoryOpen(false);
    onNavigate(to);
  };
  const status = cancelling && selectedIsCurrent ? 'Cancellation requested…' : run?.status === 'pending' ? 'Starting research…' :
    run?.status === 'running' ? 'Research in progress' : run?.status === 'cancelled' ? 'Research cancelled' :
    run?.status === 'failed' ? (partial ? 'Partial research' : 'Research failed') : 'Research complete';
  const runError = [...currentEvents].reverse().find(e => e.kind === 'error')?.payload.message ?? run?.error?.message;
  const toolbar = (
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-rule bg-[var(--desk-paper)] px-3 py-3 sm:px-7">
      <span className="text-sm font-bold tracking-widest text-[var(--desk-accent)]">TRADINGAGENTS</span>
      <div className="flex gap-2">
        {fullReport && <a className={outline} href={runId ? runPath(runId) : '/'} onClick={link(runId ? runPath(runId) : '/')}>{t("← Back to research")}</a>}
        {!fullReport && <button type="button" className={outline + ' lg:hidden'} aria-expanded={historyOpen}
          aria-controls="research-history" onClick={() => setHistoryOpen(v => !v)}>{historyOpen ? t("Hide history") : t("History")}</button>}
        <button type="button" className={outline} onClick={onClassic} disabled={slotBusy || busy}>{t("Classic mode")}</button>
      </div>
    </header>
  );
  const sourcePanel = sections && (
    <section id="research-sources" ref={evidenceRef} tabIndex={-1}
      className={card + ' research-answer mt-4 scroll-mt-3 break-words'}>
      <h2 className="mt-0 font-semibold">{t("Sources")}</h2>
      {sections.sources ? <Markdown>{sections.sources}</Markdown> : <p className="text-sm text-mut">{t("No source list was returned for this answer.")}</p>}
    </section>
  );
  const answer = (
    <section aria-label={t("Research run")} className={card + ' mt-4'}>
      {run && <>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 break-words" role="status">
            <div className="font-semibold">{t(status)}</div>
            <div className="text-sm text-mut">{run.ticker} {t("· Cutoff")} {run.trade_date}
              {selectedIsCurrent && active && ` · ${elapsed}${activeAgent ? ' · ' + activeAgent : ''}`}</div>
          </div>
          {active && selectedIsCurrent && <button type="button" onClick={onCancel} disabled={cancelling} className={outline}>{t("Cancel research")}</button>}
        </div>
        {questionOf(run) && <p className="mt-3 break-words font-semibold">{questionOf(run)}</p>}
        {selectedIsCurrent && cancelError && <p role="alert" className="mt-3 text-sell">{t(cancelError)}</p>}
        {typeof runError === 'string' && <p role="alert" className="mt-3 break-words text-sell">{t(runError)}</p>}
        {sections && <article className="research-answer mt-4 min-w-0 break-words border-t border-rule pt-3" aria-labelledby="research-answer-title">
          <h2 id="research-answer-title" className="text-xl">{partial ? t("Partial answer") : t("Research answer")}</h2>
          <Markdown>{sections.body}</Markdown>
        </article>}
        {sections && <div className="mt-4 flex flex-wrap gap-2">
          <a className={outline} href="#research-sources" onClick={e => {
            e.preventDefault();
            evidenceRef.current?.focus();
            evidenceRef.current?.scrollIntoView({ block: 'nearest' });
          }}>{t("Check evidence")}</a>
          {downloadUrl && <a className={outline} href={downloadUrl} download={`${run.ticker}-${run.trade_date}-research.md`}>{t("Download Markdown")}</a>}
          {!fullReport && <a className={outline} href={runPath(run.run_id) + '/report'} onClick={link(runPath(run.run_id) + '/report')}>{t("View archived report")}</a>}
        </div>}
        {!fullReport && !active && <div className="mt-4 flex flex-wrap gap-2">
          {hasCompleteAnswer && <button type="button" className={outline} onClick={() => prefill(true)}>{t("Follow up")}</button>}
          <button type="button" className={outline} onClick={() => prefill(false)}>{t("Rerun")}</button>
          <button type="button" className={outline} onClick={() => {
            setDraft({ ...emptyDraft, ticker: run.ticker });
            questionRef.current?.focus();
          }}>{t("New research")}</button>
        </div>}
        {!markdown && !active && archiveError?.id === run.run_id &&
          <p className="mt-3 text-sm text-mut">{t(archiveError.message)}</p>}
        {!fullReport && currentEvents.length > 0 && <details className="mt-4 border-t border-rule pt-3 text-sm">
          <summary className="cursor-pointer">{t("Run activity")}</summary>
          <ol className="mt-2 space-y-1">
            {currentEvents.filter(event => event.kind === 'agent_status').slice(-20).map(event =>
              <li key={event.seq}>{String(event.payload.agent || event.agent || 'Agent')} · {t(String(event.payload.status || ''))}</li>)}
          </ol>
        </details>}
      </>}
      {!run && <p className="text-sm text-mut">{t(detailError || 'Loading research…')}</p>}
    </section>
  );

  return (
    <div className="min-w-0 grow bg-[var(--desk-bg)] [--desk-accent:#226044] [--desk-bg:#f4f3ef] [--desk-paper:#fbfaf7]">
      {toolbar}
      {fullReport ? (
        <main data-testid="research-full-report" className="mx-auto w-full max-w-[1080px] px-3 py-5 sm:px-8">
          <h1 className="text-3xl font-semibold tracking-tight">{t("Research report")}</h1>
          {answer}
          {sourcePanel}
        </main>
      ) : (
        <div className="mx-auto grid min-w-0 max-w-[1500px] lg:grid-cols-[220px_minmax(0,1fr)]">
          <aside id="research-history" aria-label={t("Research history")}
            className={(historyOpen ? 'block' : 'hidden') + ' min-w-0 border-b border-rule p-3 lg:block lg:border-b-0 lg:border-r lg:p-4'}>
            <h2 className="font-semibold">{t("Research history")}</h2>
            <input aria-label={t("Search by ticker or question")} className={input} value={search}
              onChange={e => setSearch(e.target.value)} placeholder={t("Search ticker or question")} />
            {historyError && <p className="mt-2 text-sm text-mut">{t("Research history unavailable.")}</p>}
            <ul className="mt-3 grid gap-2">
              {rows.map(r => <li key={r.run_id}>
                <a aria-current={r.run_id === runId ? 'page' : undefined}
                  className={outline + ' block break-words aria-[current=page]:border-[var(--desk-accent)] aria-[current=page]:bg-[#e7efe8]'}
                  href={runPath(r.run_id)} onClick={link(runPath(r.run_id))}>
                  <span className="block font-mono text-xs font-semibold">{r.ticker} · {r.trade_date}</span>
                  <span className="mt-1 block">{questionOf(r) || t('Research') + ' ' + r.run_id}</span>
                  <span className="mt-1 block text-xs text-mut">{when(r, locale)} · {t(r.status)}</span>
                </a>
              </li>)}
            </ul>
            {!rows.length && !historyError && <p className="mt-2 text-sm text-mut">{search ? t("No matching runs.") : t("No research runs yet.")}</p>}
            <a className="mt-4 inline-block text-sm underline" href="/reports" onClick={link('/reports')}>{t("Browse complete archive")}</a>
          </aside>
          <main className="mx-auto w-full min-w-0 max-w-[1200px] px-3 py-5 sm:px-8">
            <div className="text-xs font-bold tracking-widest text-mut">TRADINGAGENTS V1</div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{t("Research desk")}</h1>
            {!run && !selectedId && <p className="mt-2 text-sm text-mut">{t("Ask about a ticker, check the evidence, then continue your research.")}</p>}
            {activeHeader && (!selectedIsCurrent || activeHeader.run_id !== runId) && <button type="button" className={outline + ' mt-3'}
              onClick={() => onAdoptActive(activeHeader.run_id)}>{t("Return to active run ·")} {activeHeader.ticker}</button>}
            <div className={sections ? 'grid min-w-0 gap-x-4 xl:grid-cols-[minmax(0,1fr)_230px]' : 'min-w-0'}>
            {(run || selectedId) && <div className="min-w-0 xl:col-start-1">{answer}</div>}
            {sourcePanel && <div className="min-w-0 xl:col-start-2 xl:row-start-1 xl:row-span-2">{sourcePanel}</div>}
            <form onSubmit={start} className={card + ' mt-4 space-y-3 xl:col-start-1'} aria-label={t("Research composer")}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="font-semibold" htmlFor="research-question">{t("Research question")}</label>
                {draft.parent && <button type="button" className={outline} onClick={() => setDraft(old => ({ ...old, parent: undefined }))}>{t("Clear context")}</button>}
              </div>
              {draft.parent && <p className="break-words text-sm text-mut">{t("Using run")} {draft.parent.id} {t("as context:")} {draft.parent.question}</p>}
              <textarea ref={questionRef} id="research-question" className={input} rows={3} maxLength={4000} required
                placeholder={t("What changed in the company’s latest quarter?")} value={draft.question}
                onChange={e => setDraft(old => ({ ...old, question: e.target.value }))} />
              {!run && <div className="flex flex-wrap gap-2" aria-label={t("Example questions")}>
                {EXAMPLES.map(([label, sample]) => <button className={outline} key={label} type="button" onClick={() => {
                  setDraft(old => ({ ...old, question: t(sample) }));
                  questionRef.current?.focus();
                }}>{t(label)}</button>)}
              </div>}
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm font-semibold">{t("Ticker symbol")}
                  <input className={input} value={draft.ticker} maxLength={24} readOnly={Boolean(draft.parent)}
                    onChange={e => setDraft(old => ({ ...old, ticker: e.target.value }))}
                    placeholder={t("e.g. AAPL")} autoCapitalize="characters" spellCheck={false} required />
                </label>
                <div>
                  <label htmlFor="research-cutoff" className="block text-sm font-semibold">
                    {t("Research cutoff")} <span className="font-normal text-mut">{t("(optional)")}</span>
                  </label>
                  <div className="mt-1 flex items-stretch gap-2">
                    <input id="research-cutoff" className={field} type="date"
                      value={draft.tradeDate ?? localToday()} readOnly={Boolean(draft.parent)}
                      onChange={e => setDraft(old => ({ ...old, tradeDate: e.target.value }))} />
                    <button className={outline + ' shrink-0'} type="button" disabled={Boolean(draft.parent)}
                      onClick={() => setDraft(old => ({ ...old, tradeDate: localToday() }))}>{t("Today")}</button>
                  </div>
                </div>
              </div>
              {error && <p role="alert" className="break-words text-sm text-sell">{t(error)}</p>}
              {available !== true && <p role={availabilityError ? 'alert' : 'status'} className="text-sm text-mut">
                {availabilityError ? t("Could not check the research engine. Reload to try again.") : available === null ?
                  t("Checking the research engine…") :
                  t("TradingAgents v1 is unavailable. Open the UI on localhost with the v1 CLI configured, or use Classic mode.")}
              </p>}
              <button className={primary} type="submit" disabled={!available || busy || slotBusy || !draft.ticker.trim() || !draft.question.trim()}>
                {busy ? t("Starting research…") : slotBusy ? t("Research already running") : t("Start research")}
              </button>
            </form>
            </div>
          </main>
        </div>
      )}
    </div>
  );
}
