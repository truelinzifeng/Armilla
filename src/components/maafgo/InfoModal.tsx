import { useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { save } from '@tauri-apps/plugin-dialog';
import { exists, readFile, writeFile } from '@tauri-apps/plugin-fs';
import { openPath } from '@tauri-apps/plugin-opener';
import {
  checkAsterloopUpdateNow,
  fetchAsterloopUpdateStatus,
  getCachedAsterloopUpdateStatus,
  requestAsterloopRelaunchAndUpdate,
  setAsterloopAutoUpdateEnabled,
  subscribeAsterloopUpdateStatus,
} from '@/services/asterloopUpdateService';
import { fetchBugReportState, openBugDiagnosticsDir } from '@/services/bugReportService';
import { useAppStore } from '@/stores/appStore';
import { getDataPath, getDebugDir, isTauri, openDirectory } from '@/utils/paths';

export interface InfoModalProps {
  open: boolean;
  onClose: () => void;
}

/**
 * 顶栏 `i` 居中轻量「信息」弹窗（对应规格 T16 / T18）：
 * - 严禁出现语言或主题切换控件（永久锁死浅色白金画廊态与中文界面）；
 * - 仅收纳 6 项核心能力：
 *   1. 版本与更新检查（含自动检查开关与待安装重启按钮）；
 *   2. 资源版本 + 本地数据 / 日志目录直达；
 *   3. 关闭时最小化到托盘；
 *   4. 多开检测；
 *   5. 自动清理运行日志；
 *   6. Armilla-bug.log 查看与导出。
 */
export function InfoModal({ open, onClose }: InfoModalProps) {
  const { t } = useTranslation();
  const update = useSyncExternalStore(
    subscribeAsterloopUpdateStatus,
    getCachedAsterloopUpdateStatus,
  );
  const [notice, setNotice] = useState('');

  const resource = useAppStore((s) => s.projectInterface?.version);
  const activeInstanceId = useAppStore((s) => s.getActiveInstance()?.id ?? '');
  const loaded = useAppStore((s) => Boolean(s.instanceResourceLoaded[activeInstanceId]));
  const minimizeToTray = useAppStore((s) => s.minimizeToTray);
  const singleInstance = useAppStore((s) => s.singleInstance);
  const autoClearLogs = useAppStore((s) => s.autoClearLogsOnLaunch);

  const desktop = isTauri();
  const busy = ['checking', 'downloading', 'verifying'].includes(update.state);

  useEffect(() => {
    if (!open) return;
    setNotice('');
    void fetchAsterloopUpdateStatus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  async function perform(fn: () => Promise<unknown> | void) {
    setNotice('');
    try {
      await fn();
    } catch {
      setNotice(t('info.failed'));
    }
  }

  async function handleBugLog(exportCopy: boolean) {
    const { logFilePath } = await fetchBugReportState();
    if (!logFilePath || !(await exists(logFilePath))) {
      setNotice(t('info.noLog'));
      if (!exportCopy) await openBugDiagnosticsDir();
      return;
    }
    if (!exportCopy) {
      await openPath(logFilePath);
      return;
    }
    const targetPath = await save({
      defaultPath: 'Armilla-bug.log',
      filters: [{ name: 'Log', extensions: ['log'] }],
    });
    if (targetPath && targetPath.toLowerCase() !== logFilePath.toLowerCase()) {
      await writeFile(targetPath, await readFile(logFilePath));
      setNotice(t('info.saved'));
    }
  }

  const actions = useAppStore.getState();

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal"
        style={{ maxWidth: 440 }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="armilla-info-modal-title"
        data-testid="about-asterloop"
      >
        <div className="modal__head">
          <strong id="armilla-info-modal-title" style={{ fontSize: 14, color: 'var(--ink-1)' }}>
            {t('info.title')}
          </strong>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {notice && (
              <span role="status" style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                {notice}
              </span>
            )}
            <button
              type="button"
              className="btn btn--sm btn--ghost"
              style={{ width: 26, padding: 0 }}
              aria-label="关闭"
              onClick={onClose}
            >
              ✕
            </button>
          </div>
        </div>

        <div className="modal__body" style={{ gap: 14 }}>
          {/* 1. 版本与更新检查 */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                <strong
                  data-testid="asterloop-current-version"
                  style={{ fontSize: 14, color: 'var(--ink-1)' }}
                >
                  Armilla 穹仪 v{update.currentVersion}
                </strong>
                <span
                  data-testid="asterloop-latest-version"
                  style={{ fontSize: 12, color: 'var(--text-secondary)' }}
                >
                  {t(`info.${update.state}`)}{' '}
                  {update.latestVersion ? `v${update.latestVersion}` : ''}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  data-testid="asterloop-check-update-btn"
                  className="btn btn--sm btn--primary"
                  disabled={busy}
                  onClick={() => void perform(() => checkAsterloopUpdateNow(true))}
                >
                  {t('info.check')}
                </button>
                {update.stagedVersion && (
                  <button
                    type="button"
                    data-testid="asterloop-relaunch-update-btn"
                    className="btn btn--sm"
                    disabled={busy || !update.canApplyNow || Boolean(update.blockReason)}
                    onClick={() => void perform(requestAsterloopRelaunchAndUpdate)}
                  >
                    {t('info.apply')}
                  </button>
                )}
              </div>
            </div>

            {(update.error || update.blockReason || update.lastApplyNote) && (
              <p
                style={{
                  margin: 0,
                  fontSize: 12,
                  color: 'var(--text-secondary)',
                  wordBreak: 'break-word',
                }}
              >
                {update.error || update.blockReason || update.lastApplyNote}
              </p>
            )}

            <div className="param-row" data-testid="asterloop-auto-update-switch">
              <span className="param-row__label">{t('info.auto')}</span>
              <button
                type="button"
                aria-label={t('info.auto')}
                role="switch"
                aria-checked={update.autoUpdate}
                className="switch"
                onClick={() =>
                  void perform(() => setAsterloopAutoUpdateEnabled(!update.autoUpdate))
                }
              />
            </div>
          </div>

          <div className="divider" />

          {/* 2. 资源版本 + 本地数据 / 日志目录 */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              flexWrap: 'wrap',
            }}
          >
            <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              {t(loaded ? 'info.loaded' : 'info.unloaded')}
              {resource ? ` · ${resource}` : ''}
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="btn btn--sm"
                disabled={!desktop}
                onClick={() => void perform(async () => openDirectory(await getDataPath()))}
              >
                {t('info.data')}
              </button>
              <button
                type="button"
                className="btn btn--sm"
                disabled={!desktop}
                onClick={() => void perform(async () => openDirectory(await getDebugDir()))}
              >
                {t('info.logs')}
              </button>
            </div>
          </div>

          <div className="divider" />

          {/* 3~5. 桌面偏好三开关（无语言/主题选项） */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div className="param-row">
              <span className="param-row__label">{t('settings.minimizeToTray')}</span>
              <button
                type="button"
                aria-label={t('settings.minimizeToTray')}
                role="switch"
                aria-checked={minimizeToTray}
                disabled={!desktop}
                className="switch"
                onClick={() => void perform(() => actions.setMinimizeToTray(!minimizeToTray))}
              />
            </div>

            <div className="param-row" title={t('settings.singleInstanceHint')}>
              <span className="param-row__label">{t('settings.singleInstance')}</span>
              <button
                type="button"
                aria-label={t('settings.singleInstance')}
                role="switch"
                aria-checked={singleInstance}
                disabled={!desktop}
                className="switch"
                onClick={() => actions.setSingleInstance(!singleInstance)}
              />
            </div>

            <div className="param-row" title={t('settings.autoClearLogsOnLaunchHint')}>
              <span className="param-row__label">{t('settings.autoClearLogsOnLaunch')}</span>
              <button
                type="button"
                aria-label={t('settings.autoClearLogsOnLaunch')}
                role="switch"
                aria-checked={autoClearLogs}
                className="switch"
                onClick={() => actions.setAutoClearLogsOnLaunch(!autoClearLogs)}
              />
            </div>
          </div>

          <div className="divider" />

          {/* 6. Armilla-bug.log 查看与导出 */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <span style={{ fontSize: 12.5, color: 'var(--ink-2)', fontFamily: 'var(--mono)' }}>
              Armilla-bug.log
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="btn btn--sm"
                disabled={!desktop}
                onClick={() => void perform(() => handleBugLog(false))}
              >
                {t('info.view')}
              </button>
              <button
                type="button"
                className="btn btn--sm"
                disabled={!desktop}
                onClick={() => void perform(() => handleBugLog(true))}
              >
                {t('info.export')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default InfoModal;
