import { useEffect, useMemo, useRef, useState } from 'react';
import { useAppStore } from '@/stores/appStore';
import {
  applyFarmingEdits,
  buildFarmingSubmissionPlan,
  editRunDraft,
  FARMING_OPT,
  farmingChanges,
  FINALE_OPT,
  findActiveFarmingTask,
  formatSchemeMeta,
  listBattleSchemes,
  resolveGameDataRegion,
  supportsFinaleFullBoxRecovery,
  validateFarmingState,
  type AppleCaseName,
  type BattleSchemeSummary,
  type FarmingRunMode,
  type FarmingSubmissionPlan,
  type FinaleInventoryState,
} from '@/services/maafgoFarmingService';
import { taskStartService } from '@/services/taskStartService';
import type { OptionValue } from '@/types/interface';
import { ApplePopoverPicker, TeamPreviewStrip, TeapotToggle } from './MaafgoFarmingControls';
import { BondCandidateAvatarGrid } from './BondRotationControls';

interface FarmingConfirmModalProps {
  open: boolean;
  mode?: FarmingRunMode;
  schemes: BattleSchemeSummary[];
  expectedSchemeHash?: string;
  onRefreshSchemes: () => Promise<BattleSchemeSummary[]>;
  onJumpToEditor?: (filename: string, tab: 'team' | 'turns' | 'save') => void;
  onClose: () => void;
}

function formatConfirmFinaleBurnScope(finaleState: FinaleInventoryState): string {
  if (!finaleState.fullBoxSellEnabled) return '满仓停止任务（不自动变还）';
  const stars: string[] = [];
  if (finaleState.sell3) stars.push('3★');
  if (finaleState.sell4) stars.push('4★');
  if (finaleState.sell5) stars.push('5★');
  const starText = stars.length > 0 ? `${stars.join(' + ')} 种火` : '未勾选星级';
  const qpText = finaleState.qpFullContinue ? 'QP 满时继续变还' : 'QP 满停止';
  return `变还 ${starText}（${qpText}）`;
}

export function FarmingConfirmModal(props: FarmingConfirmModalProps) {
  const instance = useAppStore((s) => s.getActiveInstance());
  const task = findActiveFarmingTask(instance, props.mode ?? 'normal');
  if (!props.open || !task) return null;
  return <FarmingDraftModal key={instance?.id + '/' + task.id} {...props} />;
}

function FarmingDraftModal({
  open,
  mode = 'normal',
  schemes,
  expectedSchemeHash,
  onRefreshSchemes,
  onClose,
}: FarmingConfirmModalProps) {
  const instance = useAppStore((s) => s.getActiveInstance());
  const projectInterface = useAppStore((s) => s.projectInterface);
  const selectedController = useAppStore((s) => s.selectedController);
  const selectedResource = useAppStore((s) => s.selectedResource);
  const globalOptionValues = useAppStore((s) => s.globalOptionValues);

  const battleEditorDirty = useAppStore((s) => s.battleEditorDirty);
  const finaleQuestOrderConfirmed = useAppStore((s) => s.finaleQuestOrderConfirmed);
  const finaleSell5Confirmed = useAppStore((s) => s.finaleSell5Confirmed);
  const finaleStartLocation = useAppStore((s) => s.finaleStartLocation);

  const [submitting, setSubmitting] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const submittingRef = useRef(false);

  const base = findActiveFarmingTask(instance, mode);
  const [original] = useState(() => base?.optionValues);
  const [values, setValues] = useState(() => original ?? {});
  const [saveDefaults, setSaveDefaults] = useState(false);
  const changed = farmingChanges(original ?? {}, values);
  const dirty = Object.keys(changed).length > 0;
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const farmingTask = useMemo(() => base && { ...base, optionValues: values }, [base, values]);

  const setTaskOptionValue = (key: string, value: OptionValue) => {
    if (submittingRef.current) return;
    setValues((prev) => editRunDraft(prev, key, value, projectInterface?.option ?? {}));
  };

  const plan: FarmingSubmissionPlan | null = useMemo(() => {
    if (!open || !instance || !farmingTask || !projectInterface) return null;
    const ctrl =
      selectedController[instance.id] ||
      instance.controllerName ||
      projectInterface.controller[0]?.name;
    const res =
      selectedResource[instance.id] || instance.resourceName || projectInterface.resource[0]?.name;
    return buildFarmingSubmissionPlan({
      instance,
      farmingTask,
      projectInterface,
      controllerName: ctrl,
      resourceName: res,
      globalOptionValues,
      schemes,
      mode,
      finaleQuestOrderConfirmed,
      finaleSell5Confirmed,
      finaleStartLocation,
    });
  }, [
    open,
    instance,
    farmingTask,
    projectInterface,
    selectedController,
    selectedResource,
    globalOptionValues,
    schemes,
    mode,
    finaleQuestOrderConfirmed,
    finaleSell5Confirmed,
    finaleStartLocation,
  ]);

  useEffect(() => {
    if (!open) return;
    setConfirmError(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submittingRef.current) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || !instance || !farmingTask || !plan) return null;

  const activeRegion = resolveGameDataRegion(
    (instance ? selectedResource[instance.id] : undefined) ||
      instance?.resourceName ||
      projectInterface?.resource[0]?.name ||
      '',
  );

  const { state, matchedScheme } = plan;
  const supportsFinaleInventory = supportsFinaleFullBoxRecovery(projectInterface);
  const validationError = validateFarmingState(state, schemes, {
    mode,
    finaleState: plan.finaleState,
    supportsFinaleInventory,
  });
  const sellFive = Boolean(plan.finaleState?.fullBoxSellEnabled && plan.finaleState.sell5);
  const flame = state.bondPolicy.tenPlusAction === 'flame' && !state.bondPolicy.hasLegacyConflict;
  const conflicts = plan.effectiveBondRotationConflicts ?? [];
  const hasRisk = sellFive || flame || conflicts.length > 0;

  const updateCount = (val: string) => {
    setConfirmError(null);
    setTaskOptionValue(FARMING_OPT.BATTLE_COUNT, {
      type: 'input',
      values: { battle_count: val },
    });
  };

  const updateApple = (apple: AppleCaseName) => {
    setConfirmError(null);
    setTaskOptionValue(FARMING_OPT.APPLE, {
      type: 'select',
      caseName: apple,
    });
    setTaskOptionValue(FARMING_OPT.APPLE_FALLBACK, {
      type: 'switch',
      value: false,
    });
  };

  const updateTeapot = (useTeapot: boolean) => {
    setConfirmError(null);
    setTaskOptionValue(FARMING_OPT.TEAPOT, {
      type: 'select',
      caseName: useTeapot ? 'Yes' : 'No',
    });
  };

  const updateSkipStory = (skip: boolean) => {
    setTaskOptionValue(FARMING_OPT.SKIP_STORY, {
      type: 'switch',
      value: skip,
    });
  };

  const handleConfirmAndRun = async () => {
    if (submittingRef.current) return;
    setConfirmError(null);

    const latestState = useAppStore.getState();
    const freshInst = latestState.getActiveInstance();
    if (!freshInst || !latestState.projectInterface) {
      setConfirmError('当前运行实例不可用，已取消提交。');
      return;
    }
    if (freshInst.isRunning) {
      setConfirmError('已有任务正在运行中，请先停止后再启动。');
      return;
    }
    if (latestState.battleEditorDirty) {
      setConfirmError('编队编辑器存在尚未保存的修改，请先保存或放弃后再启动。');
      return;
    }

    const current = findActiveFarmingTask(freshInst, mode);
    const freshTask =
      current && current.id === farmingTask.id && { ...current, optionValues: values };
    if (!freshTask) {
      setConfirmError(mode === 'finale' ? '未找到终章任务配置。' : '未找到周回刷取任务配置。');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      let freshSchemes: BattleSchemeSummary[];
      try {
        freshSchemes = await onRefreshSchemes();
      } catch {
        try {
          freshSchemes = await listBattleSchemes();
        } catch (refreshErr) {
          const reason = refreshErr instanceof Error ? refreshErr.message : String(refreshErr);
          setConfirmError(
            `启动前刷新本地方案列表失败（${reason}），为防止使用过期配置已取消启动，请稍后重试。`,
          );
          return;
        }
      }

      const freshPlan = buildFarmingSubmissionPlan({
        instance: freshInst,
        farmingTask: freshTask,
        projectInterface: latestState.projectInterface,
        controllerName:
          latestState.selectedController[freshInst.id] ||
          freshInst.controllerName ||
          latestState.projectInterface.controller[0]?.name,
        resourceName:
          latestState.selectedResource[freshInst.id] ||
          freshInst.resourceName ||
          latestState.projectInterface.resource[0]?.name,
        globalOptionValues: latestState.globalOptionValues,
        schemes: freshSchemes,
        mode,
        finaleQuestOrderConfirmed: latestState.finaleQuestOrderConfirmed,
        finaleSell5Confirmed: latestState.finaleSell5Confirmed,
        finaleStartLocation: latestState.finaleStartLocation,
      });

      const err = validateFarmingState(freshPlan.state, freshSchemes, {
        mode,
        finaleState: freshPlan.finaleState,
        supportsFinaleInventory: supportsFinaleFullBoxRecovery(latestState.projectInterface),
      });
      if (err) {
        setConfirmError(err);
        return;
      }

      if (
        expectedSchemeHash &&
        freshPlan.matchedScheme &&
        freshPlan.matchedScheme.contentHash &&
        freshPlan.matchedScheme.contentHash !== expectedSchemeHash
      ) {
        setConfirmError(
          `方案「${freshPlan.matchedScheme.displayName}」在磁盘上发生了变化，已刷新最新摘要，请核对后再确认。`,
        );
        return;
      }

      const store = useAppStore.getState();
      const live = store.getActiveInstance();
      if (!mounted.current) return;
      if (
        !live ||
        live.id !== freshInst.id ||
        live.isRunning ||
        store.battleEditorDirty ||
        live.selectedTasks.find((task) => task.id === freshTask.id)?.optionValues !== original
      ) {
        setConfirmError('任务状态或配置已变化，请关闭后重新确认。');
        return;
      }

      const commitDraft = () => {
        if (saveDefaults && dirty) {
          store.updateInstance(live.id, {
            selectedTasks: applyFarmingEdits(
              live.selectedTasks,
              freshTask.id,
              changed,
              latestState.projectInterface?.option ?? {},
            ),
          });
        }
      };

      const captureHook = (
        window as unknown as {
          __MXU_CAPTURE_SUBMISSION__?: (payload: {
            instanceId: string;
            singleTaskId: string;
            plan: FarmingSubmissionPlan;
            taskOptionOverrides?: Record<
              string,
              Record<string, import('@/types/interface').OptionValue>
            >;
          }) => boolean | void;
        }
      ).__MXU_CAPTURE_SUBMISSION__;

      const sellOn = Boolean(freshPlan.finaleState?.fullBoxSellEnabled);
      const finaleOverrides:
        | Record<string, Record<string, import('@/types/interface').OptionValue>>
        | undefined =
        mode === 'finale'
          ? {
              [freshTask.id]: {
                [FINALE_OPT.BATTLE_MODE]: { type: 'select', caseName: 'native' },
                [FINALE_OPT.INVENTORY_FULL]: {
                  type: 'select',
                  caseName: sellOn ? 'sell' : 'off',
                },
                [FINALE_OPT.SELL_3]: {
                  type: 'switch',
                  value: sellOn ? Boolean(freshPlan.finaleState?.sell3) : false,
                },
                [FINALE_OPT.SELL_4]: {
                  type: 'switch',
                  value: sellOn ? Boolean(freshPlan.finaleState?.sell4) : false,
                },
                [FINALE_OPT.SELL_5]: {
                  type: 'switch',
                  value: sellOn ? Boolean(freshPlan.finaleState?.sell5) : false,
                },
                [FINALE_OPT.QP_FULL]: {
                  type: 'switch',
                  value: sellOn ? Boolean(freshPlan.finaleState?.qpFullContinue) : false,
                },
              },
            }
          : undefined;

      const runOverrides = { [freshTask.id]: { ...values, ...finaleOverrides?.[freshTask.id] } };
      if (typeof captureHook === 'function') {
        const intercepted = captureHook({
          instanceId: freshInst.id,
          singleTaskId: freshTask.id,
          plan: freshPlan,
          taskOptionOverrides: runOverrides,
        });
        if (intercepted === true) {
          commitDraft();
          onClose();
          return;
        }
      }

      commitDraft();
      onClose();
      await taskStartService.start(live, {
        confirmedScheme: freshPlan.matchedScheme ?? undefined,
        singleTaskId: freshTask.id,
        taskOptionOverrides: runOverrides,
      });
    } catch (err) {
      setConfirmError(err instanceof Error ? err.message : '启动前校验失败');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      data-testid="farming-confirm-modal"
      role="dialog"
      aria-modal="true"
      aria-label="确认开始刷取"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <div className="modal modal--wide">
        <div className="modal__head">
          <strong style={{ fontSize: 15 }}>确认开始刷取</strong>
          <button
            type="button"
            data-testid="confirm-modal-close"
            disabled={submitting}
            onClick={onClose}
            className="btn btn--sm btn--ghost"
            aria-label="关闭"
          >
            ✕
          </button>
        </div>

        <div className="modal__body">
          {/* 校验/阻塞错误 */}
          {(confirmError || validationError || battleEditorDirty) && (
            <div className="notice--warn" data-testid="confirm-modal-error">
              <span>▲</span>
              <span>
                {confirmError ||
                  (battleEditorDirty
                    ? '编队编辑器存在尚未保存的修改，请先保存或放弃后再启动。'
                    : validationError)}
              </span>
            </div>
          )}

          {/* 层 1：按需高危警示区 */}
          {hasRisk && (
            <div className="confirm-risk open" data-testid="confirm-risk">
              {sellFive && <span data-testid="confirm-sell5-warning">▲ 满仓将变还 5★ 种火</span>}
              {flame && (
                <span data-testid="confirm-flame-warning">
                  ▲ 10+ 羁绊将消耗梦火 · {state.bondPolicy.tenPlusSlots.join('、')} 号位
                </span>
              )}
              {conflicts.length > 0 && (
                <span data-testid="confirm-bond-conflicts">▲ {conflicts.join(' ')}</span>
              )}
            </div>
          )}

          {/* 层 2：核心规则核对区（6 枚 1:1 正方形头像直挂生效羁绊动作短标） */}
          <div className="confirm-tier">
            <div className="confirm-tier__label">
              <span>编队与羁绊核对</span>
            </div>
            <div
              className="card card-pad"
              style={{
                background: 'var(--bg-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div className="card-head">
                <strong
                  style={{ fontSize: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                  data-testid="confirm-scheme-label"
                  title={
                    matchedScheme
                      ? `${matchedScheme.displayName} (${matchedScheme.filename})`
                      : plan.schemeDisplayLabel
                  }
                >
                  {plan.schemeDisplayLabel}
                </strong>
                {matchedScheme && (
                  <span className="sr-only" data-testid="confirm-scheme-meta">
                    {formatSchemeMeta(matchedScheme)}
                  </span>
                )}
                {mode === 'finale' && (
                  <span className="badge badge--solid" data-testid="confirm-mode-badge">
                    柱子战
                  </span>
                )}
              </div>

              {mode === 'finale' && plan.finaleState && (
                <div className="confirm-finale-rows" data-testid="confirm-finale-summary">
                  <div className="confirm-finale-row">
                    <span>启动位置</span>
                    <strong>
                      {plan.finaleState.startLocation === 'support_or_team'
                        ? '助战 / 编队页 · 直接开打'
                        : '主界面 / 地图 · 先导航选关'}
                    </strong>
                  </div>
                  <div className="confirm-finale-row">
                    <span>满仓处理</span>
                    <strong>{formatConfirmFinaleBurnScope(plan.finaleState)}</strong>
                  </div>
                  {plan.finaleState.needsTargetSelection && plan.effectiveReturnTargetText && (
                    <div className="confirm-finale-row">
                      <span>{plan.finaleState.fullBoxSellEnabled ? '变还后返回原关' : '目标关卡位置'}</span>
                      <strong>{plan.effectiveReturnTargetText}</strong>
                    </div>
                  )}
                </div>
              )}

              {matchedScheme && (
                <TeamPreviewStrip scheme={matchedScheme} policy={state.bondPolicy} compact />
              )}

              {!!plan.effectiveBondRotationCandidateIds?.length && (
                <div className="confirm-bench-strip open" data-testid="confirm-bond-candidates">
                  <span style={{ fontSize: 11.5, color: 'var(--text-muted)', flex: 'none' }}>
                    候补 · {plan.effectiveBondRotationCandidateIds.length}
                  </span>
                  <BondCandidateAvatarGrid
                    servantIds={plan.effectiveBondRotationCandidateIds}
                    region={activeRegion}
                    size="sm"
                    testId="confirm-bond-avatar-grid"
                  />
                </div>
              )}
            </div>
          </div>

          {/* 层 3：可临时修改区（2×2 网格） */}
          <div className="confirm-tier">
            <div className="confirm-tier__label">
              <span>本次微调</span>
              {dirty && (
                <span style={{ color: 'var(--text-primary)' }}>已修改 · 仅本次生效</span>
              )}
            </div>
            <div className="confirm-edit-zone">
              <div className="param-row">
                <span className="param-row__label" style={{ color: 'var(--text-primary)' }}>
                  刷取场数
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <input
                    type="text"
                    inputMode="numeric"
                    data-testid="confirm-battle-count"
                    value={state.battleCount}
                    onChange={(e) =>
                      updateCount(e.target.value.replace(/[^\d]/g, '').slice(0, 3))
                    }
                    className="input input--num"
                  />
                  <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>场</span>
                </div>
              </div>

              <div className="param-row">
                <span className="param-row__label" style={{ color: 'var(--text-primary)' }}>
                  体力恢复
                </span>
                <ApplePopoverPicker
                  value={state.appleType}
                  onChange={updateApple}
                  testIdPrefix="confirm"
                />
              </div>

              <div className="param-row">
                <span className="param-row__label" style={{ color: 'var(--text-primary)' }}>
                  使用茶壶
                </span>
                <TeapotToggle
                  checked={state.useTeapot}
                  onChange={updateTeapot}
                  testId="confirm-teapot-switch"
                  label=""
                />
              </div>

              <div className="param-row">
                <span className="param-row__label" style={{ color: 'var(--text-primary)' }}>
                  跳过剧情
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={state.skipStory}
                  data-testid="confirm-skip-story"
                  onClick={() => updateSkipStory(!state.skipStory)}
                  className="switch"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="modal__foot">
          {dirty && (
            <label
              style={{
                marginRight: 'auto',
                fontSize: 12,
                color: 'var(--text-secondary)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                data-testid="confirm-save-defaults"
                checked={saveDefaults}
                disabled={submitting}
                onChange={(e) => setSaveDefaults(e.target.checked)}
              />
              <span>同时保存到常用配置</span>
            </label>
          )}
          <button
            type="button"
            data-testid="confirm-modal-cancel"
            disabled={submitting}
            onClick={onClose}
            className="btn"
          >
            取消
          </button>
          <button
            type="button"
            data-testid="confirm-modal-submit"
            disabled={submitting || Boolean(validationError) || battleEditorDirty}
            onClick={() => void handleConfirmAndRun()}
            className="btn btn--primary"
            style={{ height: 36, minWidth: 136, fontSize: 13.5 }}
          >
            {submitting ? '正在校验…' : '确认并开始刷取'}
          </button>
        </div>
      </div>
    </div>
  );
}
