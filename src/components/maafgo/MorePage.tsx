import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useAppStore } from '@/stores/appStore';
import {
  buildCustomFeatureRunPlan,
  CHALDEA_FORMATION_TASK_NAME,
  INTERLUDE_STRENGTHEN_KEY,
  INTERLUDE_TASK_NAME,
  MAP_NAV_TASK_NAME,
  STRENGTHEN_TASK_NAME,
} from '@/utils/featureNavigation';
import {
  buildChaldeaSchemeEdits,
  FARMING_OPT,
  listBattleSchemes,
  readChaldeaScheme,
  resolveGameDataRegion,
  subscribeBattleSchemes,
  type BattleSchemeSummary,
} from '@/services/maafgoFarmingService';
import { taskStartService } from '@/services/taskStartService';
import { isTeapotHiddenForTask, TEAPOT_OPT_KEY } from '@/utils/supportSearchPolicy';
import type { SelectedTask } from '@/types/interface';
import { useTranslation } from 'react-i18next';
import { createDefaultOptionValue } from '@/stores/helpers';
import { OptionEditor, type OptionPresentation } from '@/components/OptionEditor';
import { BattleEditorEmbed } from './BattleEditorEmbed';
import '@/styles/armilla-logistics.css';

const MAIN_STORY_TASK_NAME = '自动主线物语';
const REQUIRED_MORE_TASKS = [
  MAP_NAV_TASK_NAME,
  INTERLUDE_TASK_NAME,
  STRENGTHEN_TASK_NAME,
  MAIN_STORY_TASK_NAME,
  CHALDEA_FORMATION_TASK_NAME,
] as const;

export function MorePage() {
  const { t } = useTranslation();
  const instance = useAppStore((s) => s.getActiveInstance());
  const projectInterface = useAppStore((s) => s.projectInterface);
  const addTaskToInstance = useAppStore((s) => s.addTaskToInstance);
  const toggleTaskEnabled = useAppStore((s) => s.toggleTaskEnabled);
  const setTaskOptionValue = useAppStore((s) => s.setTaskOptionValue);
  const interludeMergePrefs = useAppStore((s) => s.interludeMergePrefs);
  const setInterludeMergePrefs = useAppStore((s) => s.setInterludeMergePrefs);
  const customFeatureNavPrefs = useAppStore((s) => s.customFeatureNavPrefs);
  const setCustomFeatureNavigateFirst = useAppStore((s) => s.setCustomFeatureNavigateFirst);
  const customFeatureNavTaskIds = useAppStore((s) => s.customFeatureNavTaskIds);

  const [schemes, setSchemes] = useState<BattleSchemeSummary[]>([]);
  const [schemesLoading, setSchemesLoading] = useState(false);
  const [trialModalOpen, setTrialModalOpen] = useState(false);
  const [editingTarget, setEditingTarget] = useState<{
    filename: string;
    displayName?: string;
  } | null>(null);

  const region = resolveGameDataRegion(instance?.resourceName);

  // 确保更多功能页所需的底层任务条目存在于当前实例（默认关闭态，仅用于参数编辑与单任务启动）
  useEffect(() => {
    if (!instance || !projectInterface) return;
    for (const taskName of REQUIRED_MORE_TASKS) {
      const exists = useAppStore
        .getState()
        .getActiveInstance()
        ?.selectedTasks.some((t) => t.taskName === taskName);
      if (exists) continue;
      const def = projectInterface.task.find((t) => t.name === taskName);
      if (!def) continue;
      addTaskToInstance(instance.id, def);
      const fresh = useAppStore.getState().getActiveInstance();
      const created = fresh?.selectedTasks.find((t) => t.taskName === taskName);
      if (fresh && created && created.enabled) {
        toggleTaskEnabled(fresh.id, created.id);
      }
    }
  }, [instance, projectInterface, addTaskToInstance, toggleTaskEnabled]);

  // 共享本地方案列表读取与订阅（与周回刷取页同步）
  const refreshSchemes = useCallback(async () => {
    setSchemesLoading(true);
    try {
      const list = await listBattleSchemes();
      setSchemes(list);
    } catch {
      toast.error(t('armilla.schemeError'));
    } finally {
      setSchemesLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void refreshSchemes();
    return subscribeBattleSchemes((next) => {
      setSchemes(next);
    });
  }, [refreshSchemes]);

  useEffect(() => {
    if (!trialModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setTrialModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [trialModalOpen]);

  const validSchemes = useMemo(() => schemes.filter((item) => !item.parseError), [schemes]);

  if (!instance || !projectInterface) {
    return (
      <div
        className="armilla-more-root"
        data-armilla-scope="more"
        data-testid="page-more"
        style={{
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
          color: 'var(--text-muted)',
        }}
      >
        暂无可用功能配置。
      </div>
    );
  }

  const isRunning = instance.isRunning;

  const handleStopRunning = () => {
    document.dispatchEvent(new CustomEvent('mxu-stop-tasks', { detail: { source: 'button' } }));
  };

  // 1. 幕间与强化
  const interludeTargetName =
    interludeMergePrefs.mode === 'strengthen' ? STRENGTHEN_TASK_NAME : INTERLUDE_TASK_NAME;
  const interludeTask =
    instance.selectedTasks.find((t) => t.taskName === interludeTargetName) ?? null;
  const interludeDef = projectInterface.task.find((t) => t.name === interludeTargetName);
  const interludeOptions = (interludeDef?.option ?? []).filter(
    (optKey) => !(optKey === TEAPOT_OPT_KEY && isTeapotHiddenForTask(interludeTargetName)),
  );

  // 2. 自动主线物语
  const storyTask = instance.selectedTasks.find((t) => t.taskName === MAIN_STORY_TASK_NAME) ?? null;
  const storyDef = projectInterface.task.find((t) => t.name === MAIN_STORY_TASK_NAME);
  const storyOptions = (storyDef?.option ?? []).filter(
    (optKey) => !(optKey === TEAPOT_OPT_KEY && isTeapotHiddenForTask(MAIN_STORY_TASK_NAME)),
  );
  const storyNavigateFirst = Boolean(customFeatureNavPrefs[MAIN_STORY_TASK_NAME]);

  const mapNavTasks = instance.selectedTasks.filter((t) => t.taskName === MAP_NAV_TASK_NAME);
  const preferredStoryNavId = customFeatureNavTaskIds[MAIN_STORY_TASK_NAME];
  const mapNavTask =
    (preferredStoryNavId ? mapNavTasks.find((t) => t.id === preferredStoryNavId) : undefined) ??
    mapNavTasks[0] ??
    null;
  const mapNavDef = projectInterface.task.find((t) => t.name === MAP_NAV_TASK_NAME);

  // 3. Chaldea 自动编队
  const formationTask =
    instance.selectedTasks.find((t) => t.taskName === CHALDEA_FORMATION_TASK_NAME) ?? null;
  const formationDef = projectInterface.task.find((t) => t.name === CHALDEA_FORMATION_TASK_NAME);
  const formationOptions = (formationDef?.option ?? []).filter(
    (optKey) => optKey !== FARMING_OPT.CHALDEA_SOURCE,
  );
  const selectedFormationScheme = formationTask
    ? readChaldeaScheme(formationTask.optionValues ?? {}, validSchemes)
    : undefined;

  const valueOf = (task: SelectedTask, key: string) => {
    const definition = projectInterface.option?.[key];
    return task.optionValues[key] ?? (definition && createDefaultOptionValue(definition));
  };
  const checked = (task: SelectedTask, key: string) => {
    const value = valueOf(task, key);
    return value?.type === 'switch' && value.value;
  };
  const schemeKey = (task: SelectedTask) =>
    task.taskName === MAIN_STORY_TASK_NAME ? FARMING_OPT.USE_CHALDEA : '幕间与强化-使用Chaldea队伍';
  const missingScheme = (task: SelectedTask | null, keys: string[]) =>
    Boolean(
      task &&
      keys.includes(schemeKey(task)) &&
      checked(task, schemeKey(task)) &&
      !readChaldeaScheme(task.optionValues, validSchemes),
    );

  const renderOptions = (task: SelectedTask, keys: string[]) => {
    const story = task.taskName === MAIN_STORY_TASK_NAME;
    const formation = task.taskName === CHALDEA_FORMATION_TASK_NAME;
    const stones = '主线-是否自动使用灵脉石';
    const display: Record<string, OptionPresentation> = formation
      ? {
          [FARMING_OPT.AUTO_SUPPORT_REPLACE]: {
            label: t('armilla.replace'),
            description: t('armilla.replaceHint'),
          },
          [FARMING_OPT.AUTO_EQUIP_SWITCH]: { label: t('armilla.equip'), expanded: true },
          [FARMING_OPT.AUTO_FILL_BOND]: {
            label: t('armilla.fill'),
            description: t('armilla.fillHint'),
          },
        }
      : {
          ...(story
            ? {
                '主线物语-选择物语': {},
                [stones]: { label: t('armilla.stones') },
                '主线-灵脉石不足时退出重进': {
                  label: t('armilla.retry'),
                  description: t(
                    checked(task, stones) ? 'armilla.retryStones' : 'armilla.retryStory',
                  ),
                },
              }
            : {
                [FARMING_OPT.SKIP_STORY]: { label: t('armilla.skip') },
                [task.taskName === INTERLUDE_TASK_NAME
                  ? '幕间-自动处理编队限制'
                  : '强化-自动处理编队限制']: { label: t('armilla.limit') },
                '幕间-战败后自动退出重进': {
                  label: t('armilla.retry'),
                  description: t('armilla.retryHint'),
                },
              }),
          [FARMING_OPT.APPLE]: { label: t('armilla.apple') },
          [schemeKey(task)]: {
            label: t('armilla.scheme'),
            description: t('armilla.links'),
            help: t('armilla.schemeHint'),
          },
          [FARMING_OPT.BOND_MAX_STOP]: { label: t('armilla.stopFull') },
          [FARMING_OPT.BOND_NINE_STOP]: { label: t('armilla.stopNine') },
          [FARMING_OPT.STRATEGY]: {
            description: '',
            help: t('armilla.strategyHint'),
            caseLabels: { editor: t('armilla.inherit') },
          },
        };
    const frequent = (key: string) =>
      Object.prototype.hasOwnProperty.call(display, key) && key !== FARMING_OPT.STRATEGY;
    const extra = keys.filter((key) => !frequent(key));
    const editor = (key: string) => (
      <OptionEditor
        key={task.id + '-' + key}
        instanceId={instance.id}
        taskId={task.id}
        optionKey={key}
        value={valueOf(task, key)}
        presentation={display[key] ?? {}}
        disabled={isRunning}
      />
    );
    return (
      <div className="more-card__options mg-option-panel" key={task.id}>
        {keys.filter(frequent).map(editor)}
        {extra.length > 0 && (
          <details className="more-extra">
            <summary>{t('armilla.extra')}</summary>
            {extra.map(editor)}
          </details>
        )}
      </div>
    );
  };

  const applyFormationScheme = (scheme: BattleSchemeSummary) => {
    if (!formationTask || isRunning) return;
    try {
      const edits = buildChaldeaSchemeEdits(scheme);
      for (const [k, v] of Object.entries(edits)) {
        setTaskOptionValue(instance.id, formationTask.id, k, v);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '选择方案失败');
    }
  };

  const handleEditorSaved = async (info: { filename: string; hash: string; isCreate: boolean }) => {
    const freshList = await listBattleSchemes();
    setSchemes(freshList);
    const matched = freshList.find((s) => s.filename === info.filename && !s.parseError);
    if (matched && formationTask) {
      applyFormationScheme(matched);
    }
  };

  const runMoreFeature = (featureKey: string) => {
    if (isRunning) {
      handleStopRunning();
      return;
    }
    const latestInst = useAppStore.getState().getActiveInstance();
    if (!latestInst) return;

    if (featureKey === CHALDEA_FORMATION_TASK_NAME && !selectedFormationScheme) {
      toast.error('请先选择一个有效的本地编队方案。');
      return;
    }

    const plan = buildCustomFeatureRunPlan({
      featureKey,
      tasks: latestInst.selectedTasks,
      projectInterface,
      interludePrefs: interludeMergePrefs,
      navigateFirst:
        featureKey === INTERLUDE_STRENGTHEN_KEY
          ? interludeMergePrefs.navigateFirst
          : featureKey === MAIN_STORY_TASK_NAME
            ? storyNavigateFirst
            : false,
      preferredNavTaskId: mapNavTask?.id ?? null,
    });

    if (plan.error || plan.taskIds.length === 0) {
      toast.error(plan.error || '无法构造有效启动计划。');
      return;
    }

    if (plan.chainedPreNav) {
      void taskStartService.start(latestInst, { chainedPreNav: plan.chainedPreNav });
      return;
    }
    void taskStartService.start(latestInst, { singleTaskId: plan.taskIds[0] });
  };

  if (editingTarget) {
    return (
      <div className="armilla-more-root" data-armilla-scope="more" data-testid="page-more">
        <BattleEditorEmbed
          targetFilename={editingTarget.filename}
          targetDisplayName={editingTarget.displayName}
          isRunning={isRunning}
          onStopRunning={handleStopRunning}
          region={region}
          onSaved={(info) => void handleEditorSaved(info)}
          onClose={() => {
            setEditingTarget(null);
            void refreshSchemes();
          }}
        />
      </div>
    );
  }

  return (
    <div className="armilla-more-root" data-armilla-scope="more" data-testid="page-more">
      <div className="page-scroll">
        <div className="page-container page-container--wide">
          <div className="more-grid" data-testid="more-feature-library">
            {/* 左栏（1/3 全高）：幕间与强化 */}
            <section className="card more-card" data-testid="more-card-interlude-strengthen">
              <div className="card-pad card-head">
                <span className="card-title">幕间与强化</span>
                <div className="seg" role="tablist" aria-label="幕间与强化切换">
                  <button
                    type="button"
                    role="tab"
                    data-testid="more-interlude-tab"
                    aria-selected={interludeMergePrefs.mode === 'interlude'}
                    disabled={isRunning}
                    onClick={() => setInterludeMergePrefs({ mode: 'interlude' })}
                    className={`seg__item${interludeMergePrefs.mode === 'interlude' ? ' active' : ''}`}
                    style={{ height: 26, padding: '0 10px', fontSize: 12 }}
                  >
                    幕间
                  </button>
                  <button
                    type="button"
                    role="tab"
                    data-testid="more-strengthen-tab"
                    aria-selected={interludeMergePrefs.mode === 'strengthen'}
                    disabled={isRunning}
                    onClick={() => setInterludeMergePrefs({ mode: 'strengthen' })}
                    className={`seg__item${interludeMergePrefs.mode === 'strengthen' ? ' active' : ''}`}
                    style={{ height: 26, padding: '0 10px', fontSize: 12 }}
                  >
                    强化
                  </button>
                </div>
              </div>

              <div className="more-card__body">
                <div className="param-row">
                  <span className="param-row__label">{t('armilla.nav')}</span>
                  <button
                    type="button"
                    role="switch"
                    aria-label={t('armilla.nav')}
                    aria-checked={interludeMergePrefs.navigateFirst}
                    disabled={isRunning}
                    onClick={() =>
                      setInterludeMergePrefs({ navigateFirst: !interludeMergePrefs.navigateFirst })
                    }
                    className="switch"
                  />
                </div>

                {interludeTask && renderOptions(interludeTask, interludeOptions)}
              </div>

              <div className="more-card__foot">
                {!isRunning && missingScheme(interludeTask, interludeOptions) && (
                  <span role="status">{t('armilla.invalidScheme')}</span>
                )}
                <button
                  type="button"
                  data-testid="more-start-interlude-strengthen"
                  disabled={
                    !isRunning && (!interludeTask || missingScheme(interludeTask, interludeOptions))
                  }
                  onClick={() => runMoreFeature(INTERLUDE_STRENGTHEN_KEY)}
                  className={
                    isRunning
                      ? 'btn btn--stop more-card__action-btn'
                      : 'btn btn--primary more-card__action-btn'
                  }
                >
                  {isRunning ? '停止' : '开始执行'}
                </button>
              </div>
            </section>

            {/* 中栏（1/3 全高）：自动主线物语 */}
            <section className="card more-card" data-testid="more-card-main-story">
              <div className="card-pad card-head">
                <span className="card-title">自动主线物语</span>
              </div>

              <div className="more-card__body">
                <div className="param-row">
                  <span className="param-row__label">{t('armilla.nav')}</span>
                  <button
                    type="button"
                    role="switch"
                    aria-label={t('armilla.nav')}
                    aria-checked={storyNavigateFirst}
                    disabled={isRunning || !mapNavTask}
                    onClick={() =>
                      setCustomFeatureNavigateFirst(MAIN_STORY_TASK_NAME, !storyNavigateFirst)
                    }
                    className="switch"
                  />
                </div>

                {!mapNavTask && <span role="status">{t('armilla.noMap')}</span>}
                {storyNavigateFirst &&
                  mapNavTask &&
                  mapNavDef?.option &&
                  mapNavDef.option.length > 0 && (
                    <div className="more-card__subblock mg-option-panel">
                      {mapNavDef.option.map((optKey) => (
                        <OptionEditor
                          key={`story-nav-${mapNavTask.id}-${optKey}`}
                          instanceId={instance.id}
                          taskId={mapNavTask.id}
                          value={valueOf(mapNavTask, optKey)}
                          presentation={{}}
                          optionKey={optKey}
                          disabled={isRunning}
                        />
                      ))}
                    </div>
                  )}

                {storyTask && renderOptions(storyTask, storyOptions)}
              </div>

              <div className="more-card__foot">
                {!isRunning && missingScheme(storyTask, storyOptions) && (
                  <span role="status">{t('armilla.invalidScheme')}</span>
                )}
                <button
                  type="button"
                  data-testid="more-start-main-story"
                  disabled={!isRunning && (!storyTask || missingScheme(storyTask, storyOptions))}
                  onClick={() => runMoreFeature(MAIN_STORY_TASK_NAME)}
                  className={
                    isRunning
                      ? 'btn btn--stop more-card__action-btn'
                      : 'btn btn--primary more-card__action-btn'
                  }
                >
                  {isRunning ? '停止' : '开始执行'}
                </button>
              </div>
            </section>

            {/* 右栏（1/3 上下切分）：Chaldea 自动编队 + 地狱的试炼 */}
            <div className="more-col-stack">
              <section
                className="card more-card more-card--grow"
                data-testid="more-card-chaldea-formation"
              >
                <div className="card-pad card-head">
                  <span className="card-title">Chaldea 自动编队</span>
                  <div className="more-scheme-actions">
                    <button
                      type="button"
                      className="btn btn--sm"
                      disabled={isRunning}
                      onClick={() =>
                        setEditingTarget(
                          selectedFormationScheme
                            ? {
                                filename: selectedFormationScheme.filename,
                                displayName: selectedFormationScheme.displayName,
                              }
                            : { filename: '__new__', displayName: '新建方案' },
                        )
                      }
                    >
                      {selectedFormationScheme ? '编辑方案' : '新建方案'}
                    </button>
                    {selectedFormationScheme && (
                      <button
                        type="button"
                        className="btn btn--sm btn--ghost"
                        title="新建方案"
                        disabled={isRunning}
                        onClick={() =>
                          setEditingTarget({ filename: '__new__', displayName: '新建方案' })
                        }
                      >
                        新建
                      </button>
                    )}
                  </div>
                </div>

                <div className="more-card__body">
                  <div className="param-row more-local">
                    <span className="param-row__label">本地方案</span>
                    <select
                      className="select"
                      data-testid="more-formation-scheme-select"
                      value={selectedFormationScheme?.filename ?? ''}
                      disabled={isRunning || schemesLoading}
                      onChange={(e) => {
                        const matched = validSchemes.find((s) => s.filename === e.target.value);
                        if (matched) applyFormationScheme(matched);
                      }}
                    >
                      <option value="">
                        {validSchemes.length === 0 ? '暂无可用方案' : '请选择本地方案'}
                      </option>
                      {validSchemes.map((scheme) => (
                        <option key={scheme.filename} value={scheme.filename}>
                          {scheme.displayName}
                        </option>
                      ))}
                    </select>
                    {schemes.some((scheme) => scheme.parseError) && (
                      <span role="alert" className="text-warning">
                        {t('armilla.parseError')}
                      </span>
                    )}
                  </div>

                  {formationTask && renderOptions(formationTask, formationOptions)}
                </div>

                <div className="more-card__foot">
                  {!isRunning && !selectedFormationScheme && (
                    <span role="status">{t('armilla.invalidScheme')}</span>
                  )}
                  <button
                    type="button"
                    data-testid="more-start-chaldea-formation"
                    disabled={!isRunning && (!formationTask || !selectedFormationScheme)}
                    onClick={() => runMoreFeature(CHALDEA_FORMATION_TASK_NAME)}
                    className={
                      isRunning
                        ? 'btn btn--stop more-card__action-btn'
                        : 'btn btn--primary more-card__action-btn'
                    }
                  >
                    {isRunning ? '停止' : '开始执行'}
                  </button>
                </div>
              </section>

              <button
                type="button"
                className="card more-placeholder more-placeholder-card"
                data-testid="more-card-trial"
                onClick={() => setTrialModalOpen(true)}
              >
                <div className="card-head">
                  <span className="card-title" style={{ color: 'var(--text-secondary)' }}>
                    地狱的试炼
                  </span>
                  <span className="badge">尚未开启</span>
                </div>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 地狱的试炼提示窗 */}
      {trialModalOpen && (
        <div
          className="modal-backdrop"
          data-testid="more-trial-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="more-trial-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setTrialModalOpen(false);
          }}
        >
          <div className="modal" style={{ maxWidth: 320 }}>
            <div className="modal__head">
              <strong id="more-trial-title" style={{ fontSize: 14.5 }}>
                地狱的试炼
              </strong>
              <button
                type="button"
                className="btn btn--sm btn--ghost"
                aria-label="关闭"
                onClick={() => setTrialModalOpen(false)}
              >
                ✕
              </button>
            </div>
            <div className="more-trial-body">尚未开启</div>
            <div className="modal__foot">
              <button
                type="button"
                className="btn btn--sm"
                onClick={() => setTrialModalOpen(false)}
              >
                关闭
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
