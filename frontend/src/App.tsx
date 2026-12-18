import { useLocale } from './lib/locale';
import { localToday } from './lib/dates';
import { DesktopSetupForm, DesktopWelcome } from './components/DesktopSetup';
import React, { useEffect, useMemo, useState } from 'react';
import { TopNavigation } from './components/TopNavigation';
import { Masthead } from './components/Masthead';
import { VerdictBand } from './components/VerdictBand';
import { StageRail } from './components/StageRail';
import { TheRecord } from './components/TheRecord';
import { RightRail } from './components/RightRail';
import { ResearchScreen } from './components/ResearchScreen';
import { RunLauncherModal } from './components/RunLauncherModal';
import { ReportsIndexScreen } from './components/ReportsIndexScreen';
import { ReportDetailScreen } from './components/ReportDetailScreen';
import { SettingsScreen } from './components/SettingsScreen';
import { useRun } from './hooks/useRun';
import { useRunEvents } from './hooks/useRunEvents';
import { AgentInfo, AgentStatus, StageInfo, TeamName, Verdict } from './types';

// Default initial roster of 12 agents
type EngineAvailability = {
  research_v1: boolean;
  legacy: boolean;
  research_auto_update?: boolean;
  desktop_setup?: boolean;
  research_model?: string;
  research_version?: string;
};

const INITIAL_ROSTER: { slug: string; name: string; team: TeamName }[] = [
  { slug: 'market', name: 'Market Analyst', team: 'analyst' },
  { slug: 'social', name: 'Social Analyst', team: 'analyst' },
  { slug: 'news', name: 'News Analyst', team: 'analyst' },
  { slug: 'fundamentals', name: 'Fundamentals Analyst', team: 'analyst' },
  { slug: 'bull_researcher', name: 'Bull Researcher', team: 'research' },
  { slug: 'bear_researcher', name: 'Bear Researcher', team: 'research' },
  { slug: 'research_manager', name: 'Research Manager', team: 'research' },
  { slug: 'trader', name: 'Trader', team: 'trading' },
  { slug: 'aggressive_analyst', name: 'Aggressive Analyst', team: 'risk' },
  { slug: 'neutral_analyst', name: 'Neutral Analyst', team: 'risk' },
  { slug: 'conservative_analyst', name: 'Conservative Analyst', team: 'risk' },
  { slug: 'portfolio_manager', name: 'Portfolio Manager', team: 'portfolio' },
];

export const App: React.FC = () => {
  const { t } = useLocale();
  const [currentPath, setCurrentPath] = useState<string>(() => window.location.pathname);

  useEffect(() => {
    const handlePopState = () => {
      setCurrentPath(window.location.pathname);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = (to: string) => {
    window.history.pushState({}, '', to);
    setCurrentPath(to);
  };

  const { runId, setRunId, header, isLoading, startRun, cancelRun, refreshHeader, applyHeaderUpdate } = useRun();
  const isRunActive = header?.status === 'running' || header?.status === 'pending';
  const { events: streamEvents } = useRunEvents(runId, isRunActive);
  const events = useMemo(() => streamEvents.filter((e) => e.run_id === runId), [streamEvents, runId]);

  const [isLauncherOpen, setIsLauncherOpen] = useState(false);
  const [classicMonitor, setClassicMonitor] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.has('runId') || params.has('run');
  });
  const [engines, setEngines] = useState<EngineAvailability | null>(null);
  const [availabilityError, setAvailabilityError] = useState(false);
  const [cancellingRunId, setCancellingRunId] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const cancelling = isRunActive && cancellingRunId !== null && cancellingRunId === runId;

  useEffect(() => {
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = async (retries: number) => {
      try {
        const res = await fetch('/api/engines', { signal: abort.signal });
        if (!res.ok) throw new Error('Engine check failed');
        const status = await res.json() as EngineAvailability;
        if (abort.signal.aborted) return;
        setEngines(status);
        setAvailabilityError(false);
        // A first managed install happens off the startup path.
        if (status.research_auto_update && !status.research_v1 && retries > 0) {
          timer = setTimeout(() => { void refresh(retries - 1); }, 3000);
        }
      } catch {
        if (!abort.signal.aborted) setAvailabilityError(true);
      }
    };
    void refresh(60);
    return () => {
      abort.abort();
      if (timer !== undefined) clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (!isRunActive) setCancellingRunId(null);
  }, [isRunActive, runId]);

  useEffect(() => {
    setCancelError(null);
  }, [runId]);

  useEffect(() => {
    if (!cancelling) return;
    const interval = setInterval(() => { void refreshHeader(); }, 1200);
    return () => clearInterval(interval);
  }, [cancelling, refreshHeader]);

  const requestCancel = async () => {
    if (!runId || cancelling) return;
    setCancellingRunId(runId);
    setCancelError(null);
    try {
      await cancelRun();
    } catch (error) {
      setCancellingRunId(null);
      setCancelError(error instanceof Error ? error.message : 'Could not cancel this run.');
    }
  };
  // Elapsed time is derived from the run's own timestamps, not counted in the
  // browser. The old local counter measured how long the page had been open:
  // opening an in-progress run showed 00:00, refreshing reset it, and a
  // finished run kept ticking up. nowTick only drives a re-render while the
  // run is live.
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  // Dynamic state derived from events
  const [agentsState, setAgentsState] = useState<
    Record<string, { status: AgentStatus; tokens: number; activity?: string; team?: TeamName }>
  >({});
  const [liveVerdict, setLiveVerdict] = useState<Verdict | null>(null);
  const [reportsCount, setReportsCount] = useState<number>(0);
  // Live counters from `stats` events. The run header is fetched once, so
  // reading the panel from header.stats left LLM calls, tool calls and tokens
  // at zero for the whole run even though the events carried real numbers.
  const [liveStats, setLiveStats] = useState<{
    llm_calls: number;
    tool_calls: number;
    tokens_in: number;
    tokens_out: number;
  } | null>(null);
  const [activeAgentSlug, setActiveAgentSlug] = useState<string | null>(null);
  const [tokenHistory, setTokenHistory] = useState<
    { elapsedSec: number; tokensIn: number; tokensOut: number }[]
  >([]);

  // Initialize or reset agent state when runId changes
  useEffect(() => {
    setAgentsState({});
    setLiveVerdict(null);
    setReportsCount(0);
    setLiveStats(null);
    setActiveAgentSlug(null);
    setTokenHistory([]);
  }, [runId]);

  // Tick only while the run is live; once it ends the elapsed value is frozen.
  useEffect(() => {
    if (!header?.started_at || header.completed_at) return;
    if (header.status !== 'running' && header.status !== 'pending') return;
    const interval = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [header?.started_at, header?.completed_at, header?.status]);

  const elapsedSec = useMemo(() => {
    const startedAt = header?.started_at ? Date.parse(header.started_at) : NaN;
    if (!Number.isFinite(startedAt)) return 0;
    const endedAt = header?.completed_at ? Date.parse(header.completed_at) : nowTick;
    if (!Number.isFinite(endedAt)) return 0;
    return Math.max(0, Math.floor((endedAt - startedAt) / 1000));
  }, [header?.started_at, header?.completed_at, nowTick]);

  // Process events to update agent roster, verdict, stats, and stages
  useEffect(() => {
    if (events.length === 0) return;

    let repCount = 0;
    let latestVerdict: Verdict | null = null;
    let currentAgent: string | null = null;
    let currentIn = 0;
    let currentOut = 0;
    let latestStats: {
      llm_calls?: number;
      tool_calls?: number;
      tokens_in?: number;
      tokens_out?: number;
    } | null = null;

    const newAgents: Record<
      string,
      { status: AgentStatus; tokens: number; activity?: string; team?: TeamName }
    > = {};

    for (const e of events) {
      if (e.kind === 'agent_status') {
        const slug = e.payload?.agent || e.agent;
        const status = e.payload?.status as AgentStatus;
        const team = (e.team || e.payload?.team) as TeamName | undefined;
        if (slug) {
          newAgents[slug] = {
            ...(newAgents[slug] || { status: 'pending', tokens: 0 }),
            status: status || 'pending',
            team: team || newAgents[slug]?.team,
          };
          if (status === 'running') {
            currentAgent = slug;
          } else if (currentAgent === slug && status === 'done') {
            currentAgent = null;
          }
        }
      } else if (e.kind === 'agent_message') {
        const slug = e.agent;
        const team = e.team as TeamName | undefined;
        const tokensIn = e.payload?.tokens_in || 0;
        const tokensOut = e.payload?.tokens_out || 0;
        currentIn += tokensIn;
        currentOut += tokensOut;

        if (slug) {
          const prev = newAgents[slug] || { status: 'running', tokens: 0 };
          newAgents[slug] = {
            ...prev,
            tokens: prev.tokens + tokensIn + tokensOut,
            team: team || prev.team,
          };
        }
      } else if (e.kind === 'report_section') {
        if (e.payload?.complete) {
          repCount += 1;
        }
      } else if (e.kind === 'stats') {
        if (e.payload) {
          latestStats = e.payload as {
            llm_calls?: number;
            tool_calls?: number;
            tokens_in?: number;
            tokens_out?: number;
          };
        }
      } else if (e.kind === 'verdict') {
        latestVerdict = e.payload as Verdict;
      } else if (e.kind === 'run_state') {
        const stateStatus = e.payload?.status;
        if (stateStatus === 'completed' || stateStatus === 'cancelled' || stateStatus === 'failed') {
          applyHeaderUpdate({ status: stateStatus, completed_at: e.ts });
        }
      }
    }

    setAgentsState(newAgents);
    setReportsCount(repCount);
    if (latestStats) {
      setLiveStats({
        llm_calls: latestStats.llm_calls ?? 0,
        tool_calls: latestStats.tool_calls ?? 0,
        tokens_in: latestStats.tokens_in ?? 0,
        tokens_out: latestStats.tokens_out ?? 0,
      });
    }
    if (latestVerdict) {
      setLiveVerdict(latestVerdict);
    }
    setActiveAgentSlug(currentAgent);

    // Update token history
    if (currentIn > 0 || currentOut > 0) {
      setTokenHistory((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.tokensIn === currentIn && last.tokensOut === currentOut) {
          return prev;
        }
        return [...prev, { elapsedSec, tokensIn: currentIn, tokensOut: currentOut }];
      });
    }
  }, [events, elapsedSec, applyHeaderUpdate]);

  const isResearchV1 = header?.config?.engine === 'research-v1';
  const showClassic = !!header && !isResearchV1 && (classicMonitor || isRunActive);
  useEffect(() => {
    if (header && !isResearchV1 && isRunActive) setClassicMonitor(true);
  }, [header, isResearchV1, isRunActive]);

  // Aggregate agent info
  const roster: AgentInfo[] = useMemo(() => {
    if (isResearchV1) {
      return Object.entries(agentsState).map(([name, state]) => ({
        slug: name,
        name,
        team: state.team || 'research',
        status: state.status,
        tokens: state.tokens,
        activity: state.activity,
      }));
    }
    return INITIAL_ROSTER.map((item) => {
      const state = agentsState[item.slug];
      return {
        slug: item.slug,
        name: item.name,
        team: item.team,
        status: state?.status || 'pending',
        tokens: state?.tokens || 0,
        activity: state?.activity,
      };
    });
  }, [agentsState, isResearchV1]);

  // Derive five-stage rail
  const stages: StageInfo[] = useMemo(() => {
    const list: { name: string; team: TeamName }[] = [
      { name: 'Analysts', team: 'analyst' },
      { name: 'Research', team: 'research' },
      { name: 'Trading', team: 'trading' },
      { name: 'Risk', team: 'risk' },
      { name: 'Portfolio', team: 'portfolio' },
    ];

    return list.map((stg) => {
      const teamAgents = roster.filter((a) => a.team === stg.team);
      const completed = teamAgents.filter((a) => a.status === 'done').length;
      const isRunning = teamAgents.some((a) => a.status === 'running');
      const isAllDone =
        teamAgents.length > 0 &&
        (completed === teamAgents.length || (header?.status === 'completed' && completed > 0));

      let status: 'done' | 'now' | 'pending' = 'pending';
      if (isAllDone) {
        status = 'done';
      } else if (isRunning) {
        status = 'now';
      }

      return {
        name: stg.name,
        team: stg.team,
        completed,
        total: teamAgents.length,
        status,
      };
    });
  }, [roster]);

  // Format elapsed time
  const elapsedFormatted = useMemo(() => {
    const mins = Math.floor(elapsedSec / 60);
    const secs = elapsedSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }, [elapsedSec]);

  // Active agent display text
  const activeAgentInfo = roster.find((a) => a.slug === activeAgentSlug);
  const activeAgentName = activeAgentInfo ? activeAgentInfo.name : null;

  const currentVerdict = isResearchV1 ? null : liveVerdict || header?.verdict || null;
  const agentsDone = roster.filter((a) => a.status === 'done').length;

  const researchMatch = currentPath.match(/^\/research\/([a-zA-Z0-9_-]+)(\/report)?\/?$/);
  const reportMatch = currentPath.match(/^\/reports\/([^/]+)\/([^/]+)/);
  const isReportsIndex = currentPath === '/reports' || currentPath === '/reports/';
  const isSettings = currentPath === '/settings' || currentPath.startsWith('/settings');

  // The Settings link toggles the drawer without a page reload.
  const navigateFromNav = (to: string) => {
    if (to === '/' && !isRunActive) setClassicMonitor(false);
    if (to === '/settings' && isSettings) {
      navigate('/');
      return;
    }
    navigate(to);
  };

  return (
    <div className="app-shell min-h-screen bg-page font-grotesk antialiased">
      <TopNavigation currentPath={currentPath} onNavigate={navigateFromNav} />

      {/* Screen container */}
      {reportMatch ? (
        <div className="bg-paper min-h-[calc(100dvh-var(--app-nav-height))] flex flex-col">
          <ReportDetailScreen
            ticker={decodeURIComponent(reportMatch[1])}
            date={decodeURIComponent(reportMatch[2])}
            onNavigate={navigate}
          />
        </div>
      ) : isReportsIndex ? (
        <div className="bg-paper min-h-[calc(100dvh-var(--app-nav-height))] flex flex-col">
          {/* Refetch when the run the user is watching finishes, so a report
              written by that run appears without navigating away and back. */}
          <ReportsIndexScreen onNavigate={navigate} refreshKey={`${runId ?? ''}:${header?.status ?? ''}`} />
        </div>
      ) : researchMatch || !showClassic ? (
        <div className="bg-paper min-h-[calc(100dvh-var(--app-nav-height))] min-w-0 flex flex-col">
          <ResearchScreen
            selectedId={researchMatch?.[1]}
            fullReport={Boolean(researchMatch?.[2])}
            available={engines?.research_v1 ?? null}
            researchModel={engines?.research_model}
            researchVersion={engines?.research_version}
            availabilityError={availabilityError}
            onboarding={engines?.desktop_setup && !engines.research_v1 && !researchMatch ? (
              <DesktopWelcome busy={isLoading || isRunActive} onSaved={() => {
                setEngines(previous => previous ? { ...previous, research_v1: true } : previous);
              }} onDemo={async () => {
                const result = await startRun({ ticker: 'AAPL', tradeDate: localToday(), useStub: true, engine: 'legacy' });
                if (result.conflict) throw new Error('busy');
                setClassicMonitor(true);
              }} />
            ) : undefined}
            header={isResearchV1 ? header : null}
            events={events}
            elapsed={elapsedFormatted}
            busy={isLoading}
            cancelling={cancelling}
            cancelError={cancelError}
            activeAgent={activeAgentName}
            onClassic={() => setIsLauncherOpen(true)}
            onCancel={requestCancel}
            onNavigate={navigate}
            onAdoptActive={(id) => { setRunId(id); navigate('/research/' + encodeURIComponent(id)); }}
            onStart={async (params) => {
              const result = await startRun({ ...params, engine: 'research-v1' });
              if (result.conflict) throw new Error('Another research run is active. Your draft was kept.');
              navigate('/research/' + encodeURIComponent(result.run_id));
            }}
          />
        </div>
      ) : (
        <div className="bg-paper min-h-[calc(100dvh-var(--app-nav-height))] flex flex-col">
          {/* Masthead */}
          <Masthead
            header={header}
            elapsedFormatted={elapsedFormatted}
            onStop={requestCancel}
            isCancelling={cancelling}
            onNewRun={() => setIsLauncherOpen(true)}
          />

          {cancelError && <p role="alert" className="px-10 py-2 text-sell">{cancelError}</p>}
          <VerdictBand
            verdict={currentVerdict}
            runStatus={header?.status}
            activeAgent={activeAgentName}
            activeActivity={activeAgentInfo?.activity || 'analyzing signals'}
            agentsDone={agentsDone}
            totalAgents={roster.length}
            reportsDone={reportsCount}
            totalReports={7}
            elapsedFormatted={elapsedFormatted}
          />

          <StageRail stages={stages} />

          {/* Main body split */}
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_364px] grow">
            {/* Left column: The record */}
            <TheRecord events={events} />

            {/* Right column: Right rail */}
            <RightRail
              agents={roster}
              stats={liveStats ?? header?.stats}
              header={header}
              reportsDone={reportsCount}
              totalReports={7}
              elapsedFormatted={elapsedFormatted}
              tokenHistory={tokenHistory}
            />
          </div>

          {!isRunActive && (
            <button type="button" className="self-start px-10 py-3 text-sm underline"
              onClick={() => navigateFromNav('/')}>{t("Back to research")}</button>
          )}
        </div>
      )}

      <RunLauncherModal
        isOpen={isLauncherOpen}
        onClose={() => setIsLauncherOpen(false)}
        onStart={async (params) => {
          await startRun(params);
          setClassicMonitor(true);
        }}
        isLoading={isLoading}
        allowLiveRun={engines?.legacy === true}
      />

      {/* Settings opens as a modal drawer over whatever is behind it, so a
          running analysis stays mounted and visible through the scrim. */}
      {isSettings && <SettingsScreen onNavigate={navigate} onClose={() => navigate('/')}
        researchEngine={engines ? {
          available: engines.research_v1,
          model: engines.research_model,
          version: engines.research_version,
        } : undefined}
        desktopSetup={engines?.desktop_setup ? <DesktopSetupForm onSaved={() => {
          setEngines(previous => previous ? { ...previous, research_v1: true } : previous);
        }} /> : undefined} />}
    </div>
  );
};
