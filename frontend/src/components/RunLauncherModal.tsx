import { localToday } from '../lib/dates';
import { useLocale } from '../lib/locale';
import React, { useEffect, useMemo, useState } from 'react';
import { ProviderCatalog, UserPreferencesResponse } from '../types';

interface RunLauncherModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStart: (params: {
    ticker: string;
    engine: 'legacy';
    tradeDate: string;
    stepDelay: number;
    provider?: string;
    quickModel?: string;
    deepModel?: string;
    depth?: number;
    analysts?: string[];
    useStub?: boolean;
  }) => Promise<void>;
  isLoading: boolean;
  allowLiveRun: boolean;
}

export const RunLauncherModal: React.FC<RunLauncherModalProps> = ({
  isOpen,
  onClose,
  onStart,
  isLoading,
  allowLiveRun,
}) => {
  const { t } = useLocale();
  const [catalog, setCatalog] = useState<ProviderCatalog | null>(null);
  const [preferences, setPreferences] = useState<UserPreferencesResponse | null>(null);

  const [ticker, setTicker] = useState<string>('NBIS');
  const [tradeDate, setTradeDate] = useState<string>(localToday);
  const [provider, setProvider] = useState<string>('deepseek');
  const [quickModel, setQuickModel] = useState<string>('deepseek-v4-flash');
  const [deepModel, setDeepModel] = useState<string>('deepseek-v4-flash');
  const [stepDelay, setStepDelay] = useState<number>(0.0);
  const [useStub, setUseStub] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Fetch catalog and preferences when opened
  useEffect(() => {
    if (!isOpen) return;

    let mounted = true;
    async function init() {
      try {
        const [catRes, credRes] = await Promise.all([
          fetch('/api/providers'),
          fetch('/api/credentials'),
        ]);

        if (catRes.ok && credRes.ok && mounted) {
          const catData: ProviderCatalog = await catRes.json();
          const credData: UserPreferencesResponse = await credRes.json();

          setCatalog(catData);
          setPreferences(credData);

          if (credData.ticker) setTicker(credData.ticker);
          if (credData.llm_provider) setProvider(credData.llm_provider);
          if (credData.quick_think_llm) setQuickModel(credData.quick_think_llm);
          if (credData.deep_think_llm) setDeepModel(credData.deep_think_llm);
        }
      } catch {
        // Fallback to defaults if backend unavailable
      }
    }

    init();
    return () => {
      mounted = false;
    };
  }, [isOpen]);

  // Compute model choices for selected provider
  const modelChoices = useMemo(() => {
    if (!catalog) return { quick: [], deep: [] };
    const p = provider.toLowerCase();
    const provModels = catalog.provider_model_options?.[p] || catalog.upstream_model_options?.[p];
    return {
      quick: provModels?.quick || [
        ['DeepSeek V4 Flash', 'deepseek-v4-flash'],
        ['Custom model ID', 'custom'],
      ],
      deep: provModels?.deep || [
        ['DeepSeek V4 Pro', 'deepseek-v4-pro'],
        ['DeepSeek V4 Flash', 'deepseek-v4-flash'],
        ['Custom model ID', 'custom'],
      ],
    };
  }, [catalog, provider]);

  // When provider changes, sync default models if not customized
  const handleProviderChange = (newProvider: string) => {
    setProvider(newProvider);
    if (catalog) {
      const p = newProvider.toLowerCase();
      const provModels = catalog.provider_model_options?.[p] || catalog.upstream_model_options?.[p];
      if (provModels?.quick?.[0]) setQuickModel(provModels.quick[0][1]);
      if (provModels?.deep?.[0]) setDeepModel(provModels.deep[0][1]);
    }
  };

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticker.trim()) {
      setErrorMsg('Ticker is required');
      return;
    }
    setErrorMsg(null);
    try {
      const depthVal = preferences?.depth_key && catalog?.depth_options
        ? catalog.depth_options[preferences.depth_key] || 5
        : 5;

      await onStart({
        ticker: ticker.trim().toUpperCase(),
        tradeDate,
        stepDelay,
        engine: 'legacy',
        provider,
        quickModel,
        deepModel,
        depth: depthVal,
        analysts: preferences?.analysts,
        useStub,
      });
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to start run';
      setErrorMsg(msg);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/35 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
    >
      <div className="bg-paper border border-rule rounded-2xl p-7 w-full max-w-lg shadow-2xl font-grotesk">
        <div className="flex justify-between items-baseline mb-5 border-b border-rule pb-3">
          <div>
            <h2 id="modal-title" className="text-base font-serif font-semibold tracking-tight text-ink">
              {t("Classic analysis")}
            </h2>
            <p className="text-xs text-mut mt-0.5">{t("Run the classic multi-agent analyst workflow")}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-semibold text-mut hover:text-ink cursor-pointer bg-transparent border-0"
          >
            {t("Close")}
          </button>
        </div>

        {errorMsg && (
          <div className="mb-4 p-2.5 rounded-lg bg-sell/5 border border-sell/40 text-sell text-xs">
            {t(errorMsg)}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="ticker-input"
                className="block text-xs font-bold tracking-[0.12em] uppercase text-faint mb-1.5"
              >
                {t("Ticker Symbol")}
              </label>
              <input
                id="ticker-input"
                type="text"
                value={ticker}
                onChange={(e) => setTicker(e.target.value)}
                placeholder={t("e.g. AAPL, FORM, NBIS")}
                className="w-full px-3 py-2 rounded-lg border border-rule font-grotesk text-sm text-ink bg-page/60 focus:outline-none focus:border-accent focus:bg-paper"
                required
                data-testid="launcher-ticker"
              />
            </div>

            <div>
              <label
                htmlFor="trade-date-input"
                className="block text-xs font-bold tracking-[0.12em] uppercase text-faint mb-1.5"
              >
                {t("Trade Date")}
              </label>
              <input
                id="trade-date-input"
                type="date"
                value={tradeDate}
                onChange={(e) => setTradeDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-rule font-grotesk text-sm text-ink bg-page/60 focus:outline-none focus:border-accent focus:bg-paper"
                required
                data-testid="launcher-date"
              />
            </div>
          </div>

          {!allowLiveRun && (
            <p className="text-xs text-mut">{t("The classic engine is not installed. Use Stub Run to try the workflow with mock data.")}</p>
          )}
          <div>
            <label
              htmlFor="provider-select"
              className="block text-xs font-bold tracking-[0.12em] uppercase text-faint mb-1.5"
            >
              {t("LLM Provider")}
            </label>
            <select
              id="provider-select"
              value={provider}
              onChange={(e) => handleProviderChange(e.target.value)}
              className="w-full px-3 py-2 border border-rule font-grotesk text-sm text-ink bg-page/50 focus:outline-none focus:border-ink"
              data-testid="launcher-provider"
            >
              {(catalog?.providers || [
                { id: 'deepseek', label: 'TradingAgents · DeepSeek', value: 'deepseek' },
                { id: 'openai', label: 'TradingAgents · OpenAI', value: 'openai' },
              ]).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="quick-model-select"
                className="block text-xs font-bold tracking-[0.12em] uppercase text-faint mb-1.5"
              >
                {t("Quick Model")}
              </label>
              <select
                id="quick-model-select"
                value={quickModel}
                onChange={(e) => setQuickModel(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-rule font-grotesk text-xs text-ink bg-page/60 focus:outline-none focus:border-accent focus:bg-paper"
                data-testid="launcher-quick-model"
              >
                {modelChoices.quick.map(([label, id]) => (
                  <option key={id} value={id}>
                    {t(label)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="deep-model-select"
                className="block text-xs font-bold tracking-[0.12em] uppercase text-faint mb-1.5"
              >
                {t("Deep Model")}
              </label>
              <select
                id="deep-model-select"
                value={deepModel}
                onChange={(e) => setDeepModel(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-rule font-grotesk text-xs text-ink bg-page/60 focus:outline-none focus:border-accent focus:bg-paper"
                data-testid="launcher-deep-model"
              >
                {modelChoices.deep.map(([label, id]) => (
                  <option key={id} value={id}>
                    {t(label)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <div>
              <label
                htmlFor="step-delay-input"
                className="block text-xs font-bold tracking-[0.12em] uppercase text-faint mb-1"
              >
                {t("Step Delay (seconds)")}
              </label>
              <input
                id="step-delay-input"
                type="number"
                step="0.01"
                min="0"
                value={stepDelay}
                onChange={(e) => setStepDelay(parseFloat(e.target.value) || 0)}
                className="w-32 px-2.5 py-1.5 rounded-lg border border-rule font-grotesk text-xs text-ink bg-page/60 focus:outline-none focus:border-accent focus:bg-paper"
                data-testid="launcher-delay"
              />
            </div>

            <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-mut mt-4">
              <input
                type="checkbox"
                checked={useStub}
                onChange={(e) => setUseStub(e.target.checked)}
                className="accent-accent"
                data-testid="launcher-stub-checkbox"
              />
              <span>{t("Stub Run (Mock Data)")}</span>
            </label>
          </div>

          <div className="pt-4 flex justify-end gap-2.5 border-t border-rule">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-semibold border border-rule bg-paper text-mut hover:border-ink/40 hover:text-ink cursor-pointer transition-colors"
            >
              {t("Cancel")}
            </button>
            <button
              type="submit"
              disabled={isLoading || (!allowLiveRun && !useStub)}
              className="px-5 py-2 rounded-lg text-xs font-semibold bg-accent text-paper border border-accent hover:bg-accent-hover cursor-pointer disabled:opacity-50 transition-colors"
              data-testid="launcher-submit"
            >
              {isLoading ? t("Starting...") : t("Start Run")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
