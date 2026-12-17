import React, { useEffect, useState } from 'react';
import { useLocale } from '../lib/locale';

const defaultModels: Record<string, string> = { deepseek: 'deepseek-v4-flash', openai: '', anthropic: '' };

export function DesktopSetupForm({ onSaved }: { onSaved: () => void }) {
  const { t } = useLocale();
  const [provider, setProvider] = useState('deepseek');
  const [model, setModel] = useState(defaultModels.deepseek);
  const [key, setKey] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    fetch('/api/desktop/setup', { signal: abort.signal }).then(async res => {
      if (!res.ok) return;
      const item = await res.json();
      if (abort.signal.aborted || typeof item.model !== 'string' || !item.configured) return;
      const [vendor, ...route] = item.model.split('/');
      if (Object.hasOwn(defaultModels, vendor)) {
        setProvider(vendor);
        setModel(route.join('/'));
      }
    }).catch(() => {});
    return () => abort.abort();
  }, []);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setSaved(false);
    setError(false);
    try {
      const res = await fetch('/api/desktop/setup', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: provider + '/' + model.trim(), api_key: key.trim() }),
      });
      if (!res.ok) throw new Error('setup');
      setKey('');
      setSaved(true);
      onSaved();
    } catch { setError(true); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-semibold">{t('LLM Provider')}
          <select className="desk-field mt-1" value={provider} onChange={e => {
            setProvider(e.target.value);
            setModel(defaultModels[e.target.value]);
          }}>
            <option value="deepseek">DeepSeek</option>
            <option value="openai">OpenAI</option>
            <option value="anthropic">Anthropic</option>
          </select>
        </label>
        <label className="text-sm font-semibold">{t('Model ID')}
          <input className="desk-field mt-1" value={model} autoComplete="off" maxLength={160}
            onChange={e => setModel(e.target.value)} required />
        </label>
      </div>
      <label className="block text-sm font-semibold">{t('Model API key')}
        <input type="password" autoComplete="off" className="desk-field mt-1" value={key} maxLength={1024}
          onChange={e => setKey(e.target.value)} required />
      </label>
      <p className="text-xs text-mut">{t('The key is saved on this Mac and sent only to your model provider during research.')}</p>
      <button type="submit" className="desk-button desk-button-primary" disabled={busy}>{t('Save research setup')}</button>
      {saved && <p role="status">{t('Research setup saved. You can start a real run now.')}</p>}
      {error && <p role="alert">{t('Could not save research setup. Check your model ID and key.')}</p>}
    </form>
  );
}

export function DesktopWelcome({ onDemo, onSaved, busy }: {
  onDemo: () => Promise<void>; onSaved: () => void; busy: boolean;
}) {
  const { t } = useLocale();
  const [error, setError] = useState(false);
  return (
    <section className="desk-composer" aria-label={t('Get started')}>
      <h2 className="desk-composer-title">{t('Get started')}</h2>
      <p className="text-sm text-mut">{t('Try a sample run without an API key, or connect a model for real research.')}</p>
      <div>
        <button type="button" className="desk-button desk-button-primary" disabled={busy}
          onClick={() => { setError(false); void onDemo().catch(() => setError(true)); }}>{t('Try demo')}</button>
      </div>
      {error && <p role="alert">{t('Could not start the demo. Check whether another run is active.')}</p>}
      <details>
        <summary className="cursor-pointer text-sm font-semibold">{t('Set up real research')}</summary>
        <div className="mt-3"><DesktopSetupForm onSaved={onSaved} /></div>
      </details>
    </section>
  );
}
