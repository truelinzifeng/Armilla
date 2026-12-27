import { useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, FolderOpen } from 'lucide-react';
import { save } from '@tauri-apps/plugin-dialog';
import { exists, readFile, writeFile } from '@tauri-apps/plugin-fs';
import { openPath } from '@tauri-apps/plugin-opener';
import { useAppStore } from '@/stores/appStore';
import { getDataPath, getDebugDir, isTauri, openDirectory } from '@/utils/paths';
import { fetchBugReportState, openBugDiagnosticsDir } from '@/services/bugReportService';
import {
  subscribeAsterloopUpdateStatus,
  getCachedAsterloopUpdateStatus,
  fetchAsterloopUpdateStatus,
  checkAsterloopUpdateNow,
  setAsterloopAutoUpdateEnabled,
  requestAsterloopRelaunchAndUpdate,
} from '@/services/asterloopUpdateService';
import { SwitchButton } from './FormControls';

export function SettingsPage({ onClose }: { onClose?: () => void }) {
  const { t } = useTranslation();
  const update = useSyncExternalStore(
    subscribeAsterloopUpdateStatus,
    getCachedAsterloopUpdateStatus,
  );
  const [notice, setNotice] = useState('');
  const language = useAppStore((s) => s.language);
  const theme = useAppStore((s) => s.theme);
  const resource = useAppStore((s) => s.projectInterface?.version);
  const loaded = useAppStore((s) => s.instanceResourceLoaded[s.getActiveInstance()?.id ?? '']);
  const tray = useAppStore((s) => s.minimizeToTray);
  const single = useAppStore((s) => s.singleInstance);
  const clean = useAppStore((s) => s.autoClearLogsOnLaunch);
  const actions = useAppStore.getState();
  const desktop = isTauri();
  const busy = ['checking', 'downloading', 'verifying'].includes(update.state);
  useEffect(() => {
    void fetchAsterloopUpdateStatus();
  }, []);

  async function perform(fn: () => Promise<unknown> | void) {
    setNotice('');
    try {
      await fn();
    } catch {
      setNotice(t('info.failed'));
    }
  }

  async function bugLog(copy: boolean) {
    const { logFilePath } = await fetchBugReportState();
    if (!logFilePath || !(await exists(logFilePath))) {
      setNotice(t('info.noLog'));
      if (!copy) await openBugDiagnosticsDir();
      return;
    }
    if (!copy) return openPath(logFilePath);
    const path = await save({
      defaultPath: 'Asterloop-bug.log',
      filters: [{ name: 'Log', extensions: ['log'] }],
    });
    if (path && path.toLowerCase() !== logFilePath.toLowerCase()) {
      await writeFile(path, await readFile(logFilePath));
      setNotice(t('info.saved'));
    }
  }

  return (
    <div className="flex-1 min-h-0 overflow-y-auto text-text-primary">
      <div className="mx-auto max-w-3xl space-y-3 px-5 py-4 text-sm">
        <header className="flex items-center gap-3">
          <button
            className="mg-btn mg-btn--ghost"
            aria-label={t('info.back')}
            onClick={onClose ?? (() => actions.setCurrentPage('main'))}
          >
            <ArrowLeft size={18} />
          </button>
          <h1 className="text-lg font-semibold">{t('info.title')}</h1>
          <span role="status" className="ml-auto text-xs text-text-secondary">
            {notice}
          </span>
        </header>
        <section className="mg-card p-4 space-y-3">
          <h2 className="font-semibold">{t('info.version')}</h2>
          <div className="flex items-center gap-2 flex-wrap">
            <strong data-testid="asterloop-current-version">
              Asterloop v{update.currentVersion}
            </strong>
            <span className="text-xs text-text-secondary" data-testid="asterloop-latest-version">
              {t('info.' + update.state)} {update.latestVersion && 'v' + update.latestVersion}
            </span>
            <button
              data-testid="asterloop-check-update-btn"
              className="mg-btn mg-btn--primary ml-auto"
              disabled={busy}
              onClick={() => void perform(() => checkAsterloopUpdateNow(true))}
            >
              {t('info.check')}
            </button>
            {update.stagedVersion && (
              <button
                className="mg-btn"
                data-testid="asterloop-relaunch-update-btn"
                disabled={busy || !update.canApplyNow || !!update.blockReason}
                onClick={() => void perform(requestAsterloopRelaunchAndUpdate)}
              >
                {t('info.apply')}
              </button>
            )}
          </div>
          {(update.error || update.blockReason || update.lastApplyNote) && (
            <p className="text-xs break-words text-text-secondary">
              {update.error || update.blockReason || update.lastApplyNote}
            </p>
          )}
          <div
            className="flex items-center justify-between"
            data-testid="asterloop-auto-update-switch"
          >
            {t('info.auto')}
            <SwitchButton
              value={update.autoUpdate}
              onChange={(v) => void perform(() => setAsterloopAutoUpdateEnabled(v))}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
            <span className="mr-auto text-text-secondary">
              {t(loaded ? 'info.loaded' : 'info.unloaded')} {resource}
            </span>
            <button
              className="mg-btn"
              disabled={!desktop}
              onClick={() => void perform(async () => openDirectory(await getDataPath()))}
            >
              <FolderOpen size={14} />
              {t('info.data')}
            </button>
            <button
              className="mg-btn"
              disabled={!desktop}
              onClick={() => void perform(async () => openDirectory(await getDebugDir()))}
            >
              <FolderOpen size={14} />
              {t('info.logs')}
            </button>
          </div>
        </section>
        <section className="mg-card p-4 space-y-3">
          <h2 className="font-semibold">{t('info.desktop')}</h2>
          <label className="flex justify-between items-center">
            {t('settings.language')}
            <select
              className="mg-select"
              value={language}
              onChange={(e) => actions.setLanguage(e.target.value as typeof language)}
            >
              <option value="system">{t('settings.languageSystem')}</option>
              <option value="zh-CN">简体中文</option>
              <option value="zh-TW">繁體中文</option>
              <option value="en-US">English</option>
              <option value="ja-JP">日本語</option>
              <option value="ko-KR">한국어</option>
            </select>
          </label>
          <label className="flex justify-between items-center">
            {t('settings.theme')}
            <select
              className="mg-select"
              value={theme}
              onChange={(e) => actions.setTheme(e.target.value as typeof theme)}
            >
              <option value="system">{t('info.system')}</option>
              <option value="light">{t('settings.themeLight')}</option>
              <option value="dark">{t('settings.themeDark')}</option>
            </select>
          </label>
          <div className="flex items-center justify-between">
            {t('settings.minimizeToTray')}
            <SwitchButton
              disabled={!desktop}
              value={tray}
              onChange={(v) => void perform(() => actions.setMinimizeToTray(v))}
            />
          </div>
          <div
            className="flex items-center justify-between"
            title={t('settings.singleInstanceHint')}
          >
            {t('settings.singleInstance')}
            <SwitchButton disabled={!desktop} value={single} onChange={actions.setSingleInstance} />
          </div>
          <div
            className="flex items-center justify-between"
            title={t('settings.autoClearLogsOnLaunchHint')}
          >
            {t('settings.autoClearLogsOnLaunch')}
            <SwitchButton value={clean} onChange={actions.setAutoClearLogsOnLaunch} />
          </div>
        </section>
        <section className="mg-card p-4 space-y-3" data-testid="about-asterloop">
          <h2 className="font-semibold">{t('info.about')}</h2>
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-auto">Asterloop-bug.log</span>
            <button
              disabled={!desktop}
              className="mg-btn"
              onClick={() => void perform(() => bugLog(false))}
            >
              {t('info.view')}
            </button>
            <button
              disabled={!desktop}
              className="mg-btn"
              onClick={() => void perform(() => bugLog(true))}
            >
              {t('info.export')}
            </button>
          </div>
          <p className="text-xs text-text-secondary">
            Asterloop v{update.currentVersion} · {t('info.description')}
          </p>
        </section>
      </div>
    </div>
  );
}
