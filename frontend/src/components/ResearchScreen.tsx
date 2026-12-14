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

const outline = 'border border-rule px-3 py-2 text-sm text-ink hover:border-ink disabled:opacity-50';
const primary = 'border border-ink bg-ink px-4 py-2 text-sm font-semibold text-paper disabled:opacity-50';
const input = 'mt-1 block w-full min-w-0 border border-rule bg-page/50 px-3 py-2 text-sm text-ink focus:border-ink';

interface ResearchScreenProps {
  available: boolean | null;
  availabilityError: boolean;
  header: RunHeader | null;
  events: RunEvent[];
  elapsed: string;
  busy: boolean;
  cancelling: boolean;
  cancelError: string | null;
  activeAgent: string | null;
  onClassic: () => void;
  onCancel: () => void;
  onNavigate: (path: string) => void;
  onStart: (values: { ticker: string; question: string; tradeDate?: string }) => Promise<unknown>;
}

export function ResearchScreen({
  available, availabilityError, header, events, elapsed, busy, cancelling, cancelError, activeAgent,
  onClassic, onCancel, onNavigate, onStart,
}: ResearchScreenProps) {
  const [ticker, setTicker] = useState('');
  const [question, setQuestion] = useState('');
  const [tradeDate, setTradeDate] = useState('');
  const [draftFor, setDraftFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const questionRef = useRef<HTMLTextAreaElement>(null);

  const active = header?.status === 'running' || header?.status === 'pending';
  const showRun = header && (active || draftFor !== header.run_id);
  const result = showRun ? [...events].reverse().find(
    e => e.kind === 'report_section' && e.payload.key === 'research_v1' && typeof e.payload.markdown === 'string',
  ) : undefined;
  const markdown: string | undefined = result?.payload.markdown;
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!markdown) {
      setDownloadUrl(null);
      return;
    }
    const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }));
    setDownloadUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [markdown]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!available || busy || !ticker.trim() || !question.trim()) return;
    setError(null);
    try {
      await onStart({ ticker: ticker.trim().toUpperCase(), question: question.trim(), tradeDate: tradeDate || undefined });
      setDraftFor(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start research.');
    }
  };

  const status = cancelling ? 'Cancellation requested…' : header?.status === 'pending' ? 'Starting research…' :
    header?.status === 'running' ? 'Research in progress' :
    header?.status === 'cancelled' ? 'Research cancelled' :
    header?.status === 'failed' ? (result ? 'Partial research' : 'Research failed') : 'Research complete';
  const runError = [...events].reverse().find(e => e.kind === 'error')?.payload.message ?? header?.error?.message;

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-ink bg-paper px-4 py-4 sm:px-10">
        <span className="text-[13px] font-bold uppercase tracking-[0.15em]">TradingAgents</span>
        <button type="button" className={outline} onClick={onClassic} disabled={active || busy}>Classic mode</button>
      </header>
      <main className="mx-auto w-full max-w-[920px] px-4 py-7 sm:px-10 sm:py-12">
        <div className="mb-2 text-xs font-bold uppercase tracking-[0.15em] text-mut">TradingAgents v1</div>
        <h1 className="mb-2 text-3xl font-semibold tracking-tight sm:text-4xl">Research desk</h1>
        {showRun && header ? (
          <section aria-label="Research run" className="mt-6 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-3 border-y border-rule py-3">
              <div role="status" className="min-w-0 break-words">
                <div className="font-semibold">{status}</div>
                <div className="text-sm text-mut">{header.ticker} · {header.trade_date} · {elapsed}{active && activeAgent ? ` · ${activeAgent}` : ''}</div>
              </div>
              {active ? (
                <button type="button" onClick={onCancel} disabled={cancelling} className={outline}>Cancel research</button>
              ) : (
                <button type="button" className={outline} disabled={busy} onClick={() => {
                  setTicker(header.ticker);
                  setDraftFor(header.run_id);
                  setError(null);
                }}>New research</button>
              )}
            </div>
            {cancelError && <p role="alert" className="mt-3 text-sell">{cancelError}</p>}
            {typeof runError === 'string' && <p role="alert" className="mt-3 break-words text-sell">{runError}</p>}
            {markdown ? (
              <>
                <article className="research-answer mt-6 min-w-0 break-words" aria-labelledby="research-answer-title">
                  <h2 id="research-answer-title" className="mb-3 text-xl font-semibold">{result?.payload.complete === false ? 'Partial answer' : 'Research answer'}</h2>
                  <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeSanitize]}>
                    {markdown}
                  </ReactMarkdown>
                  {!/^## Sources[ \t]*$/m.test(markdown) && (
                    <section className="mt-5">
                      <h3 className="font-semibold">Sources</h3>
                      <p className="text-mut">No source list was returned for this answer.</p>
                    </section>
                  )}
                </article>
                <footer className="mt-6 flex flex-wrap gap-3 border-t border-rule pt-4">
                  {downloadUrl && <a className={outline} href={downloadUrl} download={`${header.ticker}-${header.trade_date}-research.md`}>Download Markdown</a>}
                  <a className={outline} href={`/reports/${encodeURIComponent(header.ticker)}/${encodeURIComponent(header.trade_date)}`}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                      e.preventDefault();
                      onNavigate(e.currentTarget.pathname);
                    }}>View archived report</a>
                </footer>
              </>
            ) : header.status === 'completed' && (
              <a className="mt-4 inline-block underline" href={`/reports/${encodeURIComponent(header.ticker)}/${encodeURIComponent(header.trade_date)}`}>
                Find this run in archived reports
              </a>
            )}
          </section>
        ) : (
          <>
            <p className="mb-6 text-mut">Ask a question about a ticker. Get a research answer with sources, not a buy or sell signal.</p>
            <form onSubmit={submit} className="min-w-0 space-y-4 border border-rule bg-paper p-4 sm:p-6">
              <label className="block font-semibold" htmlFor="research-question">Research question</label>
              <textarea ref={questionRef} id="research-question" className={input} rows={4} maxLength={4000}
                placeholder="What changed in the company’s latest quarter?" value={question} onChange={(e) => setQuestion(e.target.value)} required />
              <div className="flex flex-wrap items-center gap-2" aria-label="Example questions">
                {EXAMPLES.map(([label, sample]) => (
                  <button className={outline} key={label} type="button" onClick={() => {
                    setQuestion(sample);
                    questionRef.current?.focus();
                  }}>{label}</button>
                ))}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm font-semibold">Ticker symbol
                  <input className={input} value={ticker} onChange={(e) => setTicker(e.target.value)}
                    placeholder="e.g. AAPL" autoCapitalize="characters" spellCheck={false} required />
                </label>
                <label className="block text-sm font-semibold">Research cutoff <span className="font-normal text-mut">(optional)</span>
                  <input className={input} type="date" value={tradeDate} onChange={(e) => setTradeDate(e.target.value)} />
                </label>
              </div>
              {error && <p role="alert" className="break-words text-sell">{error}</p>}
              {available !== true && <p role={availabilityError ? 'alert' : 'status'} className="text-sm text-mut">
                {availabilityError ? 'Could not check the research engine. Reload to try again.' : available === null ?
                  'Checking the research engine…' :
                  'TradingAgents v1 is unavailable. Open the UI on localhost with the v1 CLI configured, or use Classic mode.'}
              </p>}
              <button className={primary} type="submit" disabled={!available || busy || !ticker.trim() || !question.trim()}>
                {busy ? 'Starting research…' : 'Start research'}
              </button>
            </form>
          </>
        )}
      </main>
    </>
  );
}
