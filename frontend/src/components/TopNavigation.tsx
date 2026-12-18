import React from 'react';
import { LanguageToggle, useLocale } from '../lib/locale';

interface TopNavigationProps {
  currentPath: string;
  onNavigate: (path: string) => void;
}

export function TopNavigation({ currentPath, onNavigate }: TopNavigationProps) {
  const { t } = useLocale();
  const settings = currentPath.startsWith('/settings');
  const reports = currentPath.startsWith('/reports');
  const select = (path: string) => (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onNavigate(path);
  };

  return (
    <header className="app-topbar" data-settings-open={settings}>
      <nav aria-label={t('Main Navigation')}>
        <a className="app-wordmark" href="/" onClick={select('/')} data-testid="nav-monitor"
          aria-current={!settings && !reports ? 'page' : undefined}>
          <span className="app-wordmark-sigil" aria-hidden="true" />
          <span>TradingAgents</span>
        </a>
        <div className="app-nav-actions">
          <a href="/reports" onClick={select('/reports')} data-testid="nav-reports"
            aria-current={reports ? 'page' : undefined}>{t('Reports')}</a>
          <a href="/settings" onClick={select('/settings')} data-testid="nav-settings"
            aria-expanded={settings} aria-controls={settings ? 'app-settings' : undefined}>{t('Settings')}</a>
          {!settings && <LanguageToggle compact className="app-nav-language" />}
        </div>
      </nav>
    </header>
  );
}
