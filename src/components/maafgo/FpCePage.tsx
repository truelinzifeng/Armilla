import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAppStore } from '@/stores/appStore';
import {
  buildExpballKeepTargetEdits,
  FP_CE_OPT,
  parseExpballKeepCatalog,
  readExpballKeepTargets,
  sanitizeExpballValues,
  validateExpballKeepTargets,
  type ExpballKeepCard,
  type ExpballKeepTarget,
} from '@/services/expballService';
import {
  findFpCeTask,
  loadBattleCatalog,
  readInputOpt,
  readSelectOpt,
  resolveGameDataRegion,
  type BattleDisplayCatalog,
} from '@/services/maafgoFarmingService';
import { taskStartService } from '@/services/taskStartService';
import { MaafgoAssetImg } from './MaafgoFarmingControls';
import '@/styles/armilla-logistics.css';

function FallbackArt({ kind }: { kind: 'servant' | 'equip' }) {
  if (kind === 'servant') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="8.5" r="4" />
        <path d="M5 20a7 7 0 0 1 14 0" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="4" y="3" width="16" height="18" rx="2" />
      <path d="M8 9h8M8 13h6" />
    </svg>
  );
}

export interface FpCePageProps {
  /** 当由 LogisticsWorkspace 承载时传 true，仅渲染纯舞台内容（页脚由壳层统一提供） */
  embedded?: boolean;
}

export function FpCePage({ embedded = false }: FpCePageProps) {
  const instance = useAppStore((s) => s.getActiveInstance());
  const projectInterface = useAppStore((s) => s.projectInterface);
  const setTaskOptionValue = useAppStore((s) => s.setTaskOptionValue);
  const toggleTaskEnabled = useAppStore((s) => s.toggleTaskEnabled);

  const [catalog, setCatalog] = useState<BattleDisplayCatalog | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerKind, setPickerKind] = useState<'servant' | 'equip'>('servant');
  const [pickerQuery, setPickerQuery] = useState('');
  const [countDrafts, setCountDrafts] = useState<Record<number, string>>({});

  const region = resolveGameDataRegion(instance?.resourceName);

  useEffect(() => {
    let alive = true;
    void loadBattleCatalog(region, false)
      .then((res) => {
        if (alive && res) setCatalog(res);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [region]);

  const keepCatalog = useMemo(
    () => parseExpballKeepCatalog(projectInterface, catalog),
    [projectInterface, catalog],
  );

  const cardLookup = useMemo(() => {
    const map = new Map<string, ExpballKeepCard>();
    for (const c of keepCatalog.servants) map.set(`servant:${c.id}`, c);
    for (const c of keepCatalog.equips) map.set(`equip:${c.id}`, c);
    return map;
  }, [keepCatalog]);

  const ceTask = findFpCeTask(instance);

  // T2 静默防护：确保废弃项与 store4/levelup 等保持安全默认值
  useEffect(() => {
    if (!instance || !ceTask) return;
    const raw = ceTask.optionValues ?? {};
    const sanitized = sanitizeExpballValues(raw);
    for (const [k, v] of Object.entries(sanitized)) {
      if (JSON.stringify(raw[k]) !== JSON.stringify(v)) {
        setTaskOptionValue(instance.id, ceTask.id, k, v);
      }
    }
  }, [instance, ceTask, setTaskOptionValue]);

  // ESC 关闭选卡弹窗
  useEffect(() => {
    if (!pickerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setPickerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pickerOpen]);

  const applyEdits = useCallback(
    (edits: Record<string, import('@/types/interface').OptionValue>) => {
      if (!instance || !ceTask) return;
      for (const [k, v] of Object.entries(edits)) {
        setTaskOptionValue(instance.id, ceTask.id, k, v);
      }
    },
    [instance, ceTask, setTaskOptionValue],
  );

  const pickerList = useMemo(() => {
    const source = pickerKind === 'servant' ? keepCatalog.servants : keepCatalog.equips;
    const q = pickerQuery.trim().toLowerCase();
    if (!q) return source;
    return source.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.label.toLowerCase().includes(q) ||
        String(item.id).includes(q) ||
        (item.collectionNo !== undefined && String(item.collectionNo).includes(q)),
    );
  }, [keepCatalog, pickerKind, pickerQuery]);

  if (!instance || !ceTask) {
    return (
      <div
        className="subpage"
        data-testid="page-fp-ce"
        style={{ alignItems: 'center', justifyContent: 'center', padding: 24, color: 'var(--text-muted)' }}
      >
        未找到「搓丸子」任务配置。
      </div>
    );
  }

  const values = ceTask.optionValues ?? {};
  const isRunning = instance.isRunning;

  const autoCeOn = readSelectOpt(values, FP_CE_OPT.AUTO_CE, ['off', 'on'] as const, 'off') === 'on';
  const ceStar = readSelectOpt(values, FP_CE_OPT.CE_STAR, ['1', '2'] as const, '1');
  const extraMat = readSelectOpt(
    values,
    FP_CE_OPT.EXTRA_MAT,
    ['none', '3', '4', '3_4'] as const,
    'none',
  );
  const extra3On = extraMat === '3' || extraMat === '3_4';
  const extra4On = extraMat === '4' || extraMat === '3_4';
  const recMatOn =
    readSelectOpt(values, FP_CE_OPT.RECOMMENDED_MAT, ['off', 'on'] as const, 'off') === 'on';

  const autoFpOn = readSelectOpt(values, FP_CE_OPT.AUTO_FP, ['off', 'on'] as const, 'off') === 'on';
  const fpBatchSize = readSelectOpt(values, FP_CE_OPT.FP_BATCH_SIZE, ['10', '100'] as const, '10');
  const fpDirection = readSelectOpt(
    values,
    FP_CE_OPT.FP_DIRECTION,
    ['left', 'right'] as const,
    'left',
  );
  const fpMaxBatches = readInputOpt(values, FP_CE_OPT.FP_MAX_BATCHES, 'max_draw_batches', '50');
  const fpReserve = readInputOpt(values, FP_CE_OPT.FP_RESERVE, 'friend_points_reserve', '0');

  const keepTargetsOn =
    fpBatchSize === '10' &&
    readSelectOpt(values, FP_CE_OPT.KEEP_TARGETS_MODE, ['off', 'on'] as const, 'off') === 'on';
  const keepAllStopOn =
    keepTargetsOn &&
    readSelectOpt(values, FP_CE_OPT.KEEP_ALL_STOP, ['off', 'on'] as const, 'off') === 'on';
  const keepTargets = readExpballKeepTargets(values);

  const storeExp5On =
    readSelectOpt(values, FP_CE_OPT.STORE_EXP, ['off', 'on'] as const, 'off') === 'on' &&
    readSelectOpt(values, FP_CE_OPT.STORE_EXP_5, ['off', 'on'] as const, 'off') === 'on';

  const autoSellOn =
    readSelectOpt(values, FP_CE_OPT.AUTO_SELL, ['off', 'on'] as const, 'off') === 'on';
  const sellExp4On =
    autoSellOn &&
    readSelectOpt(values, FP_CE_OPT.SELL_EXP_4, ['off', 'on'] as const, 'off') === 'on';
  const sellExp5On =
    autoSellOn &&
    readSelectOpt(values, FP_CE_OPT.SELL_EXP_5, ['off', 'on'] as const, 'off') === 'on';

  const hasAllModeTarget = keepTargets.some((t) => t.mode === 'all');
  const canUseStopWhenAllMet = keepTargets.length > 0 && !hasAllModeTarget;
  const keepValidationError =
    autoFpOn && keepTargetsOn
      ? validateExpballKeepTargets(keepTargets, keepAllStopOn, projectInterface)
      : null;

  const syncTaskEnabled = (next: {
    autoCe?: boolean;
    autoFp?: boolean;
    store5?: boolean;
    sell4?: boolean;
    sell5?: boolean;
  }) => {
    const anyOn =
      (next.autoCe ?? autoCeOn) ||
      (next.autoFp ?? autoFpOn) ||
      (next.store5 ?? storeExp5On) ||
      (next.sell4 ?? sellExp4On) ||
      (next.sell5 ?? sellExp5On);
    if (anyOn && !ceTask.enabled) {
      toggleTaskEnabled(instance.id, ceTask.id);
    } else if (!anyOn && ceTask.enabled) {
      toggleTaskEnabled(instance.id, ceTask.id);
    }
  };

  const setSelect = (key: string, caseName: string) => {
    if (isRunning) return;
    setTaskOptionValue(instance.id, ceTask.id, key, { type: 'select', caseName });
  };

  const setInput = (key: string, field: string, val: string) => {
    if (isRunning) return;
    setTaskOptionValue(instance.id, ceTask.id, key, { type: 'input', values: { [field]: val } });
  };

  const toggleExtraMat = (star: '3' | '4') => {
    if (isRunning) return;
    const next3 = star === '3' ? !extra3On : extra3On;
    const next4 = star === '4' ? !extra4On : extra4On;
    const nextVal = next3 && next4 ? '3_4' : next3 ? '3' : next4 ? '4' : 'none';
    setSelect(FP_CE_OPT.EXTRA_MAT, nextVal);
  };

  const toggleStore5 = () => {
    if (isRunning) return;
    const next = !storeExp5On;
    applyEdits({
      [FP_CE_OPT.STORE_EXP]: { type: 'select', caseName: next ? 'on' : 'off' },
      [FP_CE_OPT.STORE_EXP_5]: { type: 'select', caseName: next ? 'on' : 'off' },
      [FP_CE_OPT.STORE_EXP_4]: { type: 'select', caseName: 'off' },
    });
    syncTaskEnabled({ store5: next });
  };

  const toggleSellExp = (star: '4' | '5') => {
    if (isRunning) return;
    const next4 = star === '4' ? !sellExp4On : sellExp4On;
    const next5 = star === '5' ? !sellExp5On : sellExp5On;
    const anySell = next4 || next5;
    applyEdits({
      [FP_CE_OPT.AUTO_SELL]: { type: 'select', caseName: anySell ? 'on' : 'off' },
      [FP_CE_OPT.SELL_EXP_4]: { type: 'select', caseName: next4 ? 'on' : 'off' },
      [FP_CE_OPT.SELL_EXP_5]: { type: 'select', caseName: next5 ? 'on' : 'off' },
    });
    syncTaskEnabled({ sell4: next4, sell5: next5 });
  };

  const handleBatchSizeChange = (size: '10' | '100') => {
    if (isRunning) return;
    if (size === '100') {
      applyEdits({
        [FP_CE_OPT.FP_BATCH_SIZE]: { type: 'select', caseName: '100' },
        [FP_CE_OPT.KEEP_TARGETS_MODE]: { type: 'select', caseName: 'off' },
        [FP_CE_OPT.KEEP_ALL_STOP]: { type: 'select', caseName: 'off' },
      });
    } else {
      setSelect(FP_CE_OPT.FP_BATCH_SIZE, '10');
    }
  };

  const commitKeepTargets = (nextTargets: ExpballKeepTarget[], nextStopAll: boolean) => {
    if (isRunning) return;
    const effectiveStop =
      nextStopAll && nextTargets.length > 0 && !nextTargets.some((t) => t.mode === 'all');
    try {
      const edits = buildExpballKeepTargetEdits(
        nextTargets,
        effectiveStop,
        projectInterface ?? undefined,
      );
      // 保留对象开关在清空时仍保持开启态，方便用户继续点 ＋ 选卡
      edits[FP_CE_OPT.KEEP_TARGETS_MODE] = { type: 'select', caseName: 'on' };
      applyEdits(edits);
    } catch {
      // 保留对象校验未通过时忽略非法写入
    }
  };

  const handleAddKeepCard = (card: ExpballKeepCard) => {
    if (keepTargets.length >= 5) return;
    if (keepTargets.some((t) => t.kind === card.kind && t.id === card.id)) {
      setPickerOpen(false);
      return;
    }
    const next: ExpballKeepTarget[] = [
      ...keepTargets,
      { kind: card.kind, id: card.id, mode: 'all', count: 1 },
    ];
    commitKeepTargets(next, false);
    setPickerOpen(false);
  };

  const handleRemoveKeepTarget = (idx: number) => {
    const next = keepTargets.filter((_, i) => i !== idx);
    setCountDrafts((prev) => {
      const copy = { ...prev };
      delete copy[idx];
      return copy;
    });
    commitKeepTargets(next, keepAllStopOn);
  };

  const handleToggleTargetMode = (idx: number, mode: 'all' | 'count') => {
    const next = keepTargets.map((t, i) =>
      i === idx ? { ...t, mode, count: mode === 'count' ? Math.max(1, t.count || 1) : 1 } : t,
    );
    if (mode === 'all') {
      setCountDrafts((prev) => {
        const copy = { ...prev };
        delete copy[idx];
        return copy;
      });
    }
    commitKeepTargets(next, mode === 'all' ? false : keepAllStopOn);
  };

  const handleTargetCountChange = (idx: number, raw: string) => {
    setCountDrafts((prev) => ({ ...prev, [idx]: raw }));
    if (!/^[1-9]\d{0,3}$/.test(raw)) return;
    const parsed = Number(raw);
    if (parsed < 1 || parsed > 9999) return;
    const next = keepTargets.map((t, i) =>
      i === idx ? { ...t, mode: 'count' as const, count: parsed } : t,
    );
    commitKeepTargets(next, keepAllStopOn);
  };

  const handleTargetCountBlur = (idx: number) => {
    const raw = countDrafts[idx];
    if (raw === undefined) return;
    const parsed = Number(raw);
    if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 9999) {
      setCountDrafts((prev) => {
        const copy = { ...prev };
        delete copy[idx];
        return copy;
      });
    } else {
      const clamped = Math.max(1, Math.min(9999, Number.isFinite(parsed) ? Math.floor(parsed) : 1));
      const next = keepTargets.map((t, i) =>
        i === idx ? { ...t, mode: 'count' as const, count: clamped } : t,
      );
      setCountDrafts((prev) => {
        const copy = { ...prev };
        delete copy[idx];
        return copy;
      });
      commitKeepTargets(next, keepAllStopOn);
    }
  };

  const anyWorkflowOn = autoCeOn || autoFpOn || storeExp5On || sellExp4On || sellExp5On;
  const canStart = anyWorkflowOn && !keepValidationError && !isRunning;

  const handleStandaloneStartOrStop = () => {
    if (isRunning) {
      document.dispatchEvent(new CustomEvent('mxu-stop-tasks', { detail: { source: 'button' } }));
      return;
    }
    if (!canStart) return;
    if (!ceTask.enabled) toggleTaskEnabled(instance.id, ceTask.id);
    const freshInst = useAppStore.getState().getActiveInstance();
    if (!freshInst) return;
    void taskStartService.start(freshInst, { singleTaskId: ceTask.id });
  };

  const stageNode = (
    <div className="subpage" data-testid="page-fp-ce">
      <div className="ce-grid">
        {/* 左列：自动搓丸子 + 溢出经验卡处理 */}
        <div className="ce-col">
          <div className="card card-pad" data-testid="fpce-card-ce">
            <div className="card-head">
              <span className="card-title">自动搓丸子</span>
              <button
                type="button"
                role="switch"
                data-testid="fpce-switch-ce"
                aria-checked={autoCeOn}
                disabled={isRunning}
                onClick={() => {
                  const next = !autoCeOn;
                  setSelect(FP_CE_OPT.AUTO_CE, next ? 'on' : 'off');
                  syncTaskEnabled({ autoCe: next });
                }}
                className="switch"
              />
            </div>

            {autoCeOn && (
              <div className="ce-card-body">
                <div className="param-row">
                  <span className="param-row__label">底卡星级</span>
                  <div className="seg">
                    {(['1', '2'] as const).map((star) => (
                      <button
                        key={star}
                        type="button"
                        disabled={isRunning}
                        onClick={() => setSelect(FP_CE_OPT.CE_STAR, star)}
                        aria-pressed={ceStar === star}
                        className={`seg__item${ceStar === star ? ' active' : ''}`}
                      >
                        {star}★
                      </button>
                    ))}
                  </div>
                </div>

                <div className="param-row">
                  <span className="param-row__label">额外素材</span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      disabled={isRunning}
                      onClick={() => toggleExtraMat('3')}
                      className={`chip${extra3On ? ' active' : ''}`}
                    >
                      3★
                    </button>
                    <button
                      type="button"
                      disabled={isRunning}
                      onClick={() => toggleExtraMat('4')}
                      className={`chip${extra4On ? ' active' : ''}`}
                    >
                      4★
                    </button>
                  </div>
                </div>

                <div className="param-row">
                  <span className="param-row__label">满破后推荐素材</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={recMatOn}
                    disabled={isRunning}
                    onClick={() => setSelect(FP_CE_OPT.RECOMMENDED_MAT, recMatOn ? 'off' : 'on')}
                    className="switch"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="card-title">溢出经验卡处理</div>
            <div className="param-row" style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
              <span className="param-row__label" style={{ color: 'var(--text-primary)' }}>
                存入 5★ 经验卡
              </span>
              <button
                type="button"
                role="switch"
                data-tone="keep" aria-checked={storeExp5On}
                disabled={isRunning}
                onClick={toggleStore5}
                className="switch"
              />
            </div>
            <div className="param-row" style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
              <span className="param-row__label" style={{ color: 'var(--text-primary)' }}>
                变还 4★ 经验卡
              </span>
              <button
                type="button"
                role="switch"
                data-tone="sell" aria-checked={sellExp4On}
                disabled={isRunning}
                onClick={() => toggleSellExp('4')}
                className="switch"
              />
            </div>
            <div className="param-row" style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
              <span className="param-row__label" style={{ color: 'var(--text-primary)' }}>
                变还 5★ 经验卡
              </span>
              <button
                type="button"
                role="switch"
                data-tone="sell" aria-checked={sellExp5On}
                disabled={isRunning}
                onClick={() => toggleSellExp('5')}
                className="switch"
              />
            </div>
          </div>
        </div>

        {/* 右列：自动抽友情 + 保留对象 */}
        <div className="ce-col">
          <div className="card card-pad" data-testid="fpce-card-fp">
            <div className="card-head">
              <span className="card-title">自动抽友情</span>
              <button
                type="button"
                role="switch"
                data-testid="fpce-switch-fp"
                aria-checked={autoFpOn}
                disabled={isRunning}
                onClick={() => {
                  const next = !autoFpOn;
                  setSelect(FP_CE_OPT.AUTO_FP, next ? 'on' : 'off');
                  syncTaskEnabled({ autoFp: next });
                }}
                className="switch"
              />
            </div>

            {autoFpOn && (
              <div className="ce-card-body">
                <div className="param-row">
                  <span className="param-row__label">每批抽数</span>
                  <div className="seg">
                    {(['10', '100'] as const).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        disabled={isRunning}
                        onClick={() => handleBatchSizeChange(sz)}
                        aria-pressed={fpBatchSize === sz}
                        className={`seg__item${fpBatchSize === sz ? ' active' : ''}`}
                      >
                        {sz} 抽
                      </button>
                    ))}
                  </div>
                </div>

                <div className="param-row">
                  <span className="param-row__label">寻池方向</span>
                  <div className="seg">
                    <button
                      type="button"
                      disabled={isRunning}
                      onClick={() => setSelect(FP_CE_OPT.FP_DIRECTION, 'left')}
                      aria-pressed={fpDirection === 'left'}
                      className={`seg__item${fpDirection === 'left' ? ' active' : ''}`}
                    >
                      向左
                    </button>
                    <button
                      type="button"
                      disabled={isRunning}
                      onClick={() => setSelect(FP_CE_OPT.FP_DIRECTION, 'right')}
                      aria-pressed={fpDirection === 'right'}
                      className={`seg__item${fpDirection === 'right' ? ' active' : ''}`}
                    >
                      向右
                    </button>
                  </div>
                </div>

                <div className="param-row">
                  <span className="param-row__label">最多批次</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    className="input input--num"
                    style={{ width: 84 }}
                    value={fpMaxBatches}
                    disabled={isRunning}
                    onChange={(e) =>
                      setInput(FP_CE_OPT.FP_MAX_BATCHES, 'max_draw_batches', e.target.value)
                    }
                  />
                </div>

                <div className="param-row">
                  <span className="param-row__label">保留友情点</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    className="input input--num"
                    style={{ width: 96 }}
                    value={fpReserve}
                    disabled={isRunning}
                    onChange={(e) =>
                      setInput(FP_CE_OPT.FP_RESERVE, 'friend_points_reserve', e.target.value)
                    }
                  />
                </div>

                <div
                  style={{
                    marginTop: 4,
                    paddingTop: 12,
                    borderTop: '1px solid var(--border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div className="param-row">
                    <span style={{ fontWeight: 600, color: 'var(--ink-1)' }}>保留对象</span>
                    <button
                      type="button"
                      role="switch"
                      data-tone="keep" aria-checked={keepTargetsOn}
                      disabled={isRunning || fpBatchSize === '100'}
                      onClick={() => {
                        const next = !keepTargetsOn;
                        applyEdits({
                          [FP_CE_OPT.KEEP_TARGETS_MODE]: {
                            type: 'select',
                            caseName: next ? 'on' : 'off',
                          },
                          ...(!next
                            ? { [FP_CE_OPT.KEEP_ALL_STOP]: { type: 'select', caseName: 'off' } }
                            : {}),
                        });
                      }}
                      className="switch"
                    />
                  </div>

                  {keepTargetsOn && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <div className="keep-icon-strip">
                        {keepTargets.map((target, idx) => {
                          const card = cardLookup.get(`${target.kind}:${target.id}`);
                          const title = card?.name ?? `${target.kind === 'servant' ? '从者' : '礼装'} ${target.id}`;
                          const isCounted = target.mode === 'count';
                          const draftVal = countDrafts[idx] ?? String(target.count || 1);

                          return (
                            <div
                              key={`${target.kind}-${target.id}-${idx}`}
                              className={`keep-tile${isCounted ? ' counted' : ''}`}
                              title={title}
                            >
                              {!isRunning && (
                                <button
                                  type="button"
                                  className="keep-tile__rm"
                                  title="移除"
                                  onClick={() => handleRemoveKeepTarget(idx)}
                                >
                                  ✕
                                </button>
                              )}

                              <div className="keep-tile__art">
                                <MaafgoAssetImg
                                  kind={target.kind}
                                  id={target.id}
                                  alt={title}
                                  region={region}
                                  className="keep-tile__img"
                                  fallback={<FallbackArt kind={target.kind} />}
                                />
                                <button
                                  type="button"
                                  className="keep-tile__open-pill"
                                  title="展开指定份数"
                                  disabled={isRunning}
                                  onClick={() => handleToggleTargetMode(idx, 'count')}
                                >
                                  <svg viewBox="0 0 28 12" strokeWidth="1.85" aria-hidden="true">
                                    <path d="M5.2 2.6C3.3 2.6 2 4.1 2 6s1.3 3.4 3.2 3.4c2 0 3.3-2.1 4.1-3.4.8-1.3 2.1-3.4 4.1-3.4 1.9 0 3.2 1.5 3.2 3.4s-1.3 3.4-3.2 3.4c-2 0-3.3-2.1-4.1-3.4-.8-1.3-2.1-3.4-4.1-3.4z" />
                                    <path d="M21.5 3L25.5 6l-4 3" />
                                  </svg>
                                </button>
                              </div>

                              <div className="keep-tile__drawer">
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  className="input keep-tile__drawer-input"
                                  value={draftVal}
                                  disabled={isRunning}
                                  aria-label={`${title} 保留份数`}
                                  onChange={(e) => handleTargetCountChange(idx, e.target.value)}
                                  onBlur={() => handleTargetCountBlur(idx)}
                                />
                                <button
                                  type="button"
                                  className="keep-tile__close-btn"
                                  title="收起（改为全部保留）"
                                  disabled={isRunning}
                                  onClick={() => handleToggleTargetMode(idx, 'all')}
                                >
                                  <svg viewBox="0 0 16 16" aria-hidden="true">
                                    <path d="M10 3.5L5.5 8l4.5 4.5" />
                                  </svg>
                                </button>
                              </div>
                            </div>
                          );
                        })}

                        {keepTargets.length < 5 && (
                          <button
                            type="button"
                            className="keep-add-btn"
                            title={`添加保留对象 (${keepTargets.length}/5)`}
                            disabled={isRunning}
                            onClick={() => {
                              setPickerKind('servant');
                              setPickerQuery('');
                              setPickerOpen(true);
                            }}
                          >
                            ＋
                          </button>
                        )}
                      </div>

                      <div
                        className="param-row"
                        style={{ paddingTop: 6, borderTop: '1px dashed var(--border)' }}
                      >
                        <span className="param-row__label" style={{ color: 'var(--text-primary)' }}>
                          保留对象全部满足后停止
                        </span>
                        <button
                          type="button"
                          role="switch"
                          data-tone="keep" aria-checked={keepAllStopOn}
                          disabled={isRunning || !canUseStopWhenAllMet}
                          onClick={() =>
                            setSelect(FP_CE_OPT.KEEP_ALL_STOP, keepAllStopOn ? 'off' : 'on')
                          }
                          className="switch"
                        />
                      </div>

                      {keepValidationError && (
                        <div className="logistics-inline-error">{keepValidationError}</div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 白名单选卡弹窗 */}
      {pickerOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="选择保留对象"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPickerOpen(false);
          }}
        >
          <div className="modal modal--wide">
            <div className="modal__head">
              <strong style={{ fontSize: 15 }}>选择保留对象</strong>
              <button
                type="button"
                className="btn btn--sm btn--ghost"
                aria-label="关闭"
                onClick={() => setPickerOpen(false)}
              >
                ✕
              </button>
            </div>
            <div className="modal__body">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  flexWrap: 'wrap',
                }}
              >
                <div className="seg">
                  <button
                    type="button"
                    aria-pressed={pickerKind === 'servant'}
                    className={`seg__item${pickerKind === 'servant' ? ' active' : ''}`}
                    onClick={() => setPickerKind('servant')}
                  >
                    从者 ({keepCatalog.servants.length})
                  </button>
                  <button
                    type="button"
                    aria-pressed={pickerKind === 'equip'}
                    className={`seg__item${pickerKind === 'equip' ? ' active' : ''}`}
                    onClick={() => setPickerKind('equip')}
                  >
                    概念礼装 ({keepCatalog.equips.length})
                  </button>
                </div>
                <input
                  type="text"
                  className="input"
                  placeholder="搜索名称或 ID"
                  style={{ flex: 1, minWidth: 180 }}
                  value={pickerQuery}
                  onChange={(e) => setPickerQuery(e.target.value)}
                />
              </div>

              <div className="picker-grid">
                {pickerList.length === 0 ? (
                  <div
                    style={{
                      gridColumn: '1 / -1',
                      textAlign: 'center',
                      padding: '24px 0',
                      fontSize: 12.5,
                      color: 'var(--text-muted)',
                    }}
                  >
                    无匹配项
                  </div>
                ) : (
                  pickerList.map((card) => {
                    const alreadyPicked = keepTargets.some(
                      (t) => t.kind === card.kind && t.id === card.id,
                    );
                    const subParts: string[] = [];
                    if (card.rarity !== undefined) subParts.push(`${card.rarity}★`);
                    if (card.className) subParts.push(card.className);
                    subParts.push(`ID ${card.id}`);
                    return (
                      <button
                        key={`${card.kind}-${card.id}`}
                        type="button"
                        className={`picker-item${alreadyPicked ? ' is-selected' : ''}`}
                        onClick={() => handleAddKeepCard(card)}
                      >
                        <div className="picker-avatar">
                          <MaafgoAssetImg
                            kind={card.kind}
                            id={card.id}
                            alt={card.name}
                            region={region}
                            className="picker-avatar__img"
                            fallback={<FallbackArt kind={card.kind} />}
                          />
                        </div>
                        <div className="picker-item__meta">
                          <div className="picker-item__name">{card.name}</div>
                          <div className="picker-item__sub">{subParts.join(' · ')}</div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
            <div className="modal__foot">
              <button type="button" className="btn" onClick={() => setPickerOpen(false)}>
                取消
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  if (embedded) {
    return stageNode;
  }

  return (
    <div className="armilla-logistics-root" data-armilla-scope="batch">
      <div className="page-scroll">
        <div className="page-container">{stageNode}</div>
      </div>
      <footer className="page-footer">
        <div className="footer-left" />
        <div>
          <button
            type="button"
            data-testid="fpce-start-btn"
            data-role="start-stop-button"
            disabled={!isRunning && !canStart}
            onClick={handleStandaloneStartOrStop}
            className={isRunning ? 'btn btn--stop' : 'btn btn--primary'}
          >
            {isRunning ? '停止' : '开始执行'}
          </button>
        </div>
      </footer>
    </div>
  );
}
