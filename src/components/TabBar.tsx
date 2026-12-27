import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { resolveThemeMode } from '@/themes';
import {
  Info,
  Sun,
  Moon,
  Repeat,
  Gift,
  Sparkles,
  BookUser,
  Layers,
  Compass,
  Square,
  CornerUpRight,
} from 'lucide-react';
import { useAppStore } from '@/stores/appStore';
import {
  buildPersonalFeatureLibrary,
  FIXED_FEATURE_NAV_ITEMS,
  isSingleInstanceFeatureNav,
  type FeaturePageId,
} from '@/utils/featureNavigation';
import { ConfirmDialog } from './ConfirmDialog';
import {
  getCachedAsterloopUpdateStatus,
  subscribeAsterloopUpdateStatus,
  type AsterloopUpdateStatus,
} from '@/services/asterloopUpdateService';
import { getInterfaceLangKey } from '@/i18n';
import clsx from 'clsx';

export function TabBar({
  orientation = 'horizontal',
}: {
  orientation?: 'horizontal' | 'vertical';
}) {
  const { t } = useTranslation();
  const vertical = orientation === 'vertical';
  const [pendingNavTarget, setPendingNavTarget] = useState<
    { page: FeaturePageId; customKey?: string | null } | null
  >(null);
  const [asterloopUpdate, setAsterloopUpdate] = useState<AsterloopUpdateStatus>(() =>
    getCachedAsterloopUpdateStatus(),
  );
  useEffect(() => {
    return subscribeAsterloopUpdateStatus(() => {
      setAsterloopUpdate(getCachedAsterloopUpdateStatus());
    });
  }, []);
  const {
    instances,
    activeInstanceId,
    theme,
    setTheme,
    setCurrentPage,
    projectInterface,
    resolveI18nText,
    language,
    activeFeaturePage,
    setActiveFeaturePage,
    runningFeaturePage,
    pinnedFeatureKeys,
    unpinFeatureFromRail,
    activeCustomFeatureKey,
    setActiveCustomFeatureKey,
    runningFeatureKey,
    battleEditorDirty,
    setBattleEditorDirty,
    utilityPanel,
    setUtilityPanel,
    toggleUtilityPanel,
    instanceConnectionStatus,
    instanceConnectionError,
    instanceResourceLoaded,
    selectedResource,
  } = useAppStore();

  const hasUpdate = Boolean(
    asterloopUpdate.hasUpdate || asterloopUpdate.stagedVersion,
  );
  const activeInstance = instances.find((i) => i.id === activeInstanceId) ?? instances[0];
  const isAnyRunning = Boolean(activeInstance?.isRunning);

  const toggleTheme = () => {
    const currentMode = resolveThemeMode(theme);
    setTheme(currentMode === 'light' ? 'dark' : 'light');
  };

  const langKey = getInterfaceLangKey(language);
  // MaaFgo 单实例个人导航：上段固定四入口 + 中段可增减独立滚动区 + 下段「更多」+ 底部连接与工具
  if (!isSingleInstanceFeatureNav(projectInterface)) return null;
  const navIcon = (id: 'farming' | 'lottery' | 'fp_ce' | 'account' | 'more') => {
    switch (id) {
      case 'farming':
        return <Repeat className="feature-nav-icon feature-nav-icon--primary" aria-hidden="true" />;
      case 'lottery':
        return <Gift className="feature-nav-icon feature-nav-icon--primary" aria-hidden="true" />;
      case 'fp_ce':
        return <Sparkles className="feature-nav-icon feature-nav-icon--primary" aria-hidden="true" />;
      case 'account':
        return <BookUser className="feature-nav-icon feature-nav-icon--primary" aria-hidden="true" />;
      case 'more':
        return <Layers className="feature-nav-icon" aria-hidden="true" />;
    }
  };

  const library = buildPersonalFeatureLibrary(projectInterface, activeInstance?.selectedTasks ?? []);
  const libraryByKey = new Map(library.map((item) => [item.key, item]));
  const pinnedItems = pinnedFeatureKeys
    .map((key) => libraryByKey.get(key))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  const activeId = activeInstance?.id ?? '';
  const connStatus = activeId ? instanceConnectionStatus[activeId] : undefined;
  const connError = activeId ? instanceConnectionError[activeId] : null;
  const isResourceReady = activeId ? Boolean(instanceResourceLoaded[activeId]) : false;
  const currentResourceName =
    (activeId ? selectedResource[activeId] : undefined) ||
    activeInstance?.resourceName ||
    projectInterface?.resource?.[0]?.name;
  const currentResource = projectInterface?.resource?.find((r) => r.name === currentResourceName);
  const resourceLabel = currentResource
    ? resolveI18nText(currentResource.label, langKey) || currentResource.name
    : '';
  const shortResourceLabel = resourceLabel.replace(/（.*?）|\(.*?\)/g, '').trim() || resourceLabel;

  const savedDev = activeInstance?.savedDevice;
  const deviceDisplay =
    savedDev?.adbDeviceName ||
    savedDev?.windowName ||
    savedDev?.playcoverAddress ||
    savedDev?.iosUdid ||
    savedDev?.wlrSocketPath ||
    (savedDev?.gamescopeDisplayNo !== undefined
      ? `gamescope-${savedDev.gamescopeDisplayNo}`
      : '');

  const connVisualState: 'connected' | 'connecting' | 'error' | 'disconnected' = connError
    ? 'error'
    : connStatus === 'Connected'
      ? 'connected'
      : connStatus === 'Connecting'
        ? 'connecting'
        : 'disconnected';

  const connPrimaryText =
    connVisualState === 'connected'
      ? isResourceReady
        ? '已连接'
        : '已连设备'
      : connVisualState === 'connecting'
        ? '连接中...'
        : connVisualState === 'error'
          ? '连接异常'
          : '未连接';

  const connSecondaryText = deviceDisplay
    ? shortResourceLabel
      ? `${deviceDisplay} · ${shortResourceLabel}`
      : deviceDisplay
    : shortResourceLabel
      ? `${shortResourceLabel} · 点击选择设备`
      : '点击配置设备与区服';

  const handleSelectFeaturePage = (targetId: Exclude<FeaturePageId, 'custom'>) => {
    if (targetId === activeFeaturePage) return;
    if (activeFeaturePage === 'farming' && battleEditorDirty) {
      setPendingNavTarget({ page: targetId });
      return;
    }
    setActiveFeaturePage(targetId);
  };

  const handleSelectCustomFeature = (featureKey: string) => {
    if (activeFeaturePage === 'custom' && activeCustomFeatureKey === featureKey) return;
    if (activeFeaturePage === 'farming' && battleEditorDirty) {
      setPendingNavTarget({ page: 'custom', customKey: featureKey });
      return;
    }
    setActiveCustomFeatureKey(featureKey);
  };

  const connTooltip = connError
    ? `连接异常：${connError}（点击打开连接设置）`
    : `${connPrimaryText} · ${connSecondaryText}（点击打开连接设置）`;

  return (
    <div
      data-skin-slot="tabs"
      data-orientation={orientation}
      data-feature-nav="true"
      className="flex items-center h-10 bg-bg-secondary border-b border-border select-none"
    >
      {vertical && (
        <div className="mg-rail-brand" data-testid="rail-brand">
          <img
            src="/asterloop-icon.svg"
            alt="星回 Asterloop"
            className="w-7 h-7 rounded-[7px] shrink-0 shadow-sm"
          />
          <div className="min-w-0 leading-tight">
            <div className="mg-rail-brand__title truncate">星回</div>
            <div className="text-[10.5px] font-medium tracking-wide text-white/55 truncate">
              Asterloop
            </div>
          </div>
        </div>
      )}

      <div
        id="tab-bar-area"
        data-skin-slot="tabs-list"
        role="tablist"
        aria-orientation={vertical ? 'vertical' : 'horizontal'}
        className="flex-1 flex flex-col min-h-0"
      >
        {/* 上段：固定四入口（视觉层级强化，不可移除） */}
        <div className="mg-rail-primary-group shrink-0" data-testid="rail-primary-list">
          {FIXED_FEATURE_NAV_ITEMS.map((item) => {
            const isActive = activeFeaturePage === item.id;
            const isPageRunning = isAnyRunning && runningFeaturePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-current={isActive ? 'page' : undefined}
                data-skin-slot="tab"
                data-feature-page={item.id}
                data-active={isActive}
                onClick={() => handleSelectFeaturePage(item.id)}
                className={clsx(
                  'feature-nav-item feature-nav-item--primary flex items-center gap-3 px-3 cursor-pointer transition-colors',
                  isActive ? 'font-semibold' : 'font-medium',
                )}
              >
                {navIcon(item.id)}
                <span className="feature-nav-label flex-1 text-left truncate">{item.label}</span>
                {isPageRunning && (
                  <span
                    className="w-2 h-2 rounded-full bg-accent task-running-indicator shrink-0"
                    title="运行中"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* 中段：从「更多」加入的可增减功能独立滚动区 */}
        <div className="mg-rail-pinned-section" data-testid="rail-pinned-list">
          {pinnedItems.map((item) => {
            const isActive =
              activeFeaturePage === 'custom' && activeCustomFeatureKey === item.key;
            const isItemRunning = isAnyRunning && runningFeatureKey === item.key;
            return (
              <div
                key={item.key}
                className="mg-rail-pinned-row group"
                data-testid={`rail-pinned-${item.key}`}
                data-active={isActive}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  aria-current={isActive ? 'page' : undefined}
                  data-skin-slot="tab"
                  data-custom-feature={item.key}
                  data-active={isActive}
                  onClick={() => handleSelectCustomFeature(item.key)}
                  className="feature-nav-item feature-nav-item--pinned flex items-center gap-2.5 flex-1 min-w-0 cursor-pointer"
                >
                  <Compass className="feature-nav-icon feature-nav-icon--pinned" aria-hidden="true" />
                  <span className="feature-nav-label flex-1 text-left truncate">{item.label}</span>
                </button>

                {isItemRunning ? (
                  <button
                    type="button"
                    data-testid={`rail-stop-${item.key}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      document.dispatchEvent(
                        new CustomEvent('mxu-stop-tasks', { detail: { source: 'button' } }),
                      );
                    }}
                    className="mg-rail-stop-btn"
                    title={`停止「${item.label}」`}
                    aria-label={`停止 ${item.label}`}
                  >
                    <Square className="w-3 h-3 fill-current" />
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid={`rail-unpin-${item.key}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      unpinFeatureFromRail(item.key);
                    }}
                    className="mg-rail-unpin-btn"
                    title="移回更多"
                    aria-label={`将 ${item.label} 移回更多`}
                  >
                    <CornerUpRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* 固定可达的「更多」管理入口，视觉上与可移除功能项区分 */}
        <div className="mg-rail-more-wrap shrink-0">
          <button
            type="button"
            role="tab"
            aria-selected={activeFeaturePage === 'more'}
            aria-current={activeFeaturePage === 'more' ? 'page' : undefined}
            data-skin-slot="tab"
            data-feature-page="more"
            data-active={activeFeaturePage === 'more'}
            onClick={() => handleSelectFeaturePage('more')}
            className="feature-nav-item feature-nav-item--more flex items-center gap-2.5 px-3 cursor-pointer transition-colors"
          >
            {navIcon('more')}
            <span className="feature-nav-label flex-1 text-left truncate">更多</span>
          </button>
        </div>
      </div>

      {/* 左侧栏下部：简洁设备连接状态入口（位于底部工具区上方，点击按需打开连接设置） */}
      {vertical && (
        <div data-skin-slot="nav-connection-wrap" className="w-full shrink-0">
          <button
            type="button"
            data-testid="nav-connection-btn"
            data-skin-slot="nav-connection"
            data-connection-state={connVisualState}
            data-active={utilityPanel === 'connection'}
            aria-expanded={utilityPanel === 'connection'}
            onClick={() => toggleUtilityPanel('connection')}
            className="feature-nav-connection"
            title={connTooltip}
          >
            <span className="feature-nav-connection__row">
              <span className="feature-nav-connection__dot" aria-hidden="true" />
              <span className="feature-nav-connection__status">{connPrimaryText}</span>
            </span>
            <span className="feature-nav-connection__detail">{connSecondaryText}</span>
          </button>
        </div>
      )}

      <div data-skin-slot="tabs-tools" className="flex items-center gap-1 px-2">
        <button
          type="button"
          data-testid="nav-theme-btn"
          onClick={toggleTheme}
          className="p-2 rounded-md hover:bg-bg-hover transition-colors cursor-pointer"
          title={
            resolveThemeMode(theme) === 'light'
              ? t('settings.themeDark')
              : t('settings.themeLight')
          }
        >
          {resolveThemeMode(theme) === 'light' ? (
            <Moon className="w-4 h-4 text-text-secondary" />
          ) : (
            <Sun className="w-4 h-4 text-text-secondary" />
          )}
        </button>

        <button
          type="button"
          data-testid="nav-settings-btn"
          onClick={() => {
            setUtilityPanel(null);
            setCurrentPage('settings');
          }}
          className="relative p-2 rounded-md hover:bg-bg-hover transition-colors cursor-pointer"
          aria-label={t(hasUpdate ? 'info.updateAvailable' : 'info.title')}
          title={t('info.title')}
        >
          <Info className="w-4 h-4 text-text-secondary" />
          {hasUpdate && <span data-testid="info-update-dot" className="absolute top-1 right-1 h-2 w-2 rounded-full bg-red-500" />}
        </button>
      </div>

      {/* 应用内编辑器存在未保存修改时，切换功能页前二次确认 */}
      <ConfirmDialog
        open={pendingNavTarget !== null}
        title="编队编辑器有未保存修改"
        message="当前方案修改尚未保存，离开「重复刷取」将丢弃未保存内容。"
        confirmText="放弃并切换"
        cancelText="留在此页"
        destructive
        onConfirm={() => {
          if (pendingNavTarget) {
            setBattleEditorDirty(false);
            if (pendingNavTarget.page === 'custom' && pendingNavTarget.customKey) {
              setActiveCustomFeatureKey(pendingNavTarget.customKey);
            } else {
              setActiveFeaturePage(pendingNavTarget.page);
            }
          }
          setPendingNavTarget(null);
        }}
        onCancel={() => setPendingNavTarget(null)}
      />
    </div>
  );
}
