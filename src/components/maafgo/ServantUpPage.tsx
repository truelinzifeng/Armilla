import { useEffect, useMemo, useState } from 'react';
import { useAppStore } from '@/stores/appStore';
import {
  disableOneKeyCollection,
  LOTTERY_OPT,
  parseServantUpCases,
  SERVANT_UP_OPT,
  SERVANT_UP_TASK_NAME,
  type ServantUpCase,
} from '@/services/servantUpService';
import {
  loadBattleCatalog,
  readInputOpt,
  readSelectOpt,
  readSwitchOpt,
  resolveGameDataRegion,
  type BattleDisplayCatalog,
} from '@/services/maafgoFarmingService';
import { taskStartService } from '@/services/taskStartService';
import { MaafgoAssetImg } from './MaafgoFarmingControls';
import {
  getServantClassDisplay,
  ServantPickerModal,
  type ServantPickerEntry,
} from './ServantPickerModal';
import '@/styles/armilla-logistics.css';

export function findServantUpTask(
  instance: import('@/types/interface').Instance | null | undefined,
) {
  return instance?.selectedTasks.find((t) => t.taskName === SERVANT_UP_TASK_NAME);
}

export function isValidTargetLevel(raw: string): boolean {
  if (!/^[1-9]\d{0,2}$/.test(raw.trim())) return false;
  const n = Number(raw.trim());
  return Number.isInteger(n) && n >= 1 && n <= 120;
}

export function readServantUpSelection(
  task: import('@/types/interface').SelectedTask | undefined,
  cases: ServantUpCase[],
  catalog?: BattleDisplayCatalog | null,
): { entry: ServantUpCase | null; displayName: string; targetLevel: string; levelValid: boolean } {
  if (!task) {
    return { entry: null, displayName: '未选择从者', targetLevel: '120', levelValid: true };
  }
  const values = task.optionValues ?? {};
  const choiceVal = values[SERVANT_UP_OPT.SERVANT];
  const caseName = choiceVal?.type === 'select' ? choiceVal.caseName : '';
  const entry = cases.find((c) => c.name === caseName) ?? null;
  const levelKey = entry ? `强化从者-目标-${entry.id}` : '';
  const levelField = entry ? `target_level_${entry.id}` : '';
  const targetLevel = entry ? readInputOpt(values, levelKey, levelField, '120') : '120';
  const catItem = entry ? catalog?.servants[String(entry.id)] : undefined;
  const displayName = catItem?.name || entry?.label || entry?.name || '未选择从者';
  return {
    entry,
    displayName,
    targetLevel,
    levelValid: isValidTargetLevel(targetLevel),
  };
}

export interface ServantUpPageProps {
  /** 当由 LogisticsWorkspace 承载时传 true，仅渲染纯舞台内容（页脚由壳层统一提供） */
  embedded?: boolean;
}

export function ServantUpPage({ embedded = false }: ServantUpPageProps) {
  const instance = useAppStore((s) => s.getActiveInstance());
  const projectInterface = useAppStore((s) => s.projectInterface);
  const setTaskOptionValue = useAppStore((s) => s.setTaskOptionValue);
  const toggleTaskEnabled = useAppStore((s) => s.toggleTaskEnabled);
  const addTaskToInstance = useAppStore((s) => s.addTaskToInstance);

  const [catalog, setCatalog] = useState<BattleDisplayCatalog | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  const region = resolveGameDataRegion(instance?.resourceName);

  useEffect(() => {
    let alive = true;
    setCatalogLoading(true);
    void loadBattleCatalog(region, false)
      .then((res) => {
        if (alive && res) setCatalog(res);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setCatalogLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [region]);

  const cases = useMemo(() => parseServantUpCases(projectInterface), [projectInterface]);
  const allowedIds = useMemo(() => new Set(cases.map((c) => c.id)), [cases]);
  const fallbackEntries = useMemo<ServantPickerEntry[]>(
    () =>
      cases.map((c) => ({
        id: c.id,
        name: c.label || c.name,
      })),
    [cases],
  );

  const task = findServantUpTask(instance);

  // 如旧实例尚未种入「强化从者」任务，自动静默补齐
  useEffect(() => {
    if (!instance || !projectInterface || task) return;
    const def = projectInterface.task.find((t) => t.name === SERVANT_UP_TASK_NAME);
    if (!def) return;
    addTaskToInstance(instance.id, def);
  }, [instance, projectInterface, task, addTaskToInstance]);

  // T1 & T4 静默防护：强制关闭一键领取 3/4/5★、关闭经验加成、锁定全从者列表选择方式
  useEffect(() => {
    if (!instance || !task) return;
    const values = task.optionValues ?? {};
    const guards: Record<string, import('@/types/interface').OptionValue> = {
      ...disableOneKeyCollection(),
      [SERVANT_UP_OPT.METHOD]: { type: 'select', caseName: 'all' },
      [SERVANT_UP_OPT.BONUS]: { type: 'switch', value: false },
    };
    for (const [k, v] of Object.entries(guards)) {
      if (JSON.stringify(values[k]) !== JSON.stringify(v)) {
        setTaskOptionValue(instance.id, task.id, k, v);
      }
    }
  }, [instance, task, setTaskOptionValue]);

  if (!instance || !task) {
    return (
      <div
        className="subpage"
        data-testid="page-servant-up"
        style={{ alignItems: 'center', justifyContent: 'center', padding: 24, color: 'var(--text-muted)' }}
      >
        未找到「强化从者」任务配置。
      </div>
    );
  }

  const values = task.optionValues ?? {};
  const isRunning = instance.isRunning;

  const { entry: selectedEntry, displayName, targetLevel, levelValid } = readServantUpSelection(
    task,
    cases,
    catalog,
  );
  const selectedCat = selectedEntry ? catalog?.servants[String(selectedEntry.id)] : undefined;

  const refillOn =
    readSelectOpt(values, SERVANT_UP_OPT.REFILL, ['off', 'on'] as const, 'off') === 'on';

  const keep3 = readSwitchOpt(values, LOTTERY_OPT.KEEP_3, false);
  const keep4 = readSwitchOpt(values, LOTTERY_OPT.KEEP_4, false);
  const keep5 = readSwitchOpt(values, LOTTERY_OPT.KEEP_5, false);
  const keep3Num = readInputOpt(values, LOTTERY_OPT.KEEP_3_NUM, 'keep3_num', '5');
  const keep4Num = readInputOpt(values, LOTTERY_OPT.KEEP_4_NUM, 'keep4_num', '5');
  const keep5Num = readInputOpt(values, LOTTERY_OPT.KEEP_5_NUM, 'keep5_num', '5');

  const keepRows = [
    { star: 3, enabled: keep3, optKey: LOTTERY_OPT.KEEP_3, numKey: LOTTERY_OPT.KEEP_3_NUM, field: 'keep3_num', val: keep3Num },
    { star: 4, enabled: keep4, optKey: LOTTERY_OPT.KEEP_4, numKey: LOTTERY_OPT.KEEP_4_NUM, field: 'keep4_num', val: keep4Num },
    { star: 5, enabled: keep5, optKey: LOTTERY_OPT.KEEP_5, numKey: LOTTERY_OPT.KEEP_5_NUM, field: 'keep5_num', val: keep5Num },
  ] as const;

  const handleSelectServant = (ids: number[]) => {
    setPickerOpen(false);
    const id = ids[0];
    if (!id || isRunning) return;
    const matched = cases.find((c) => c.id === id);
    if (!matched) return;
    setTaskOptionValue(instance.id, task.id, SERVANT_UP_OPT.METHOD, {
      type: 'select',
      caseName: 'all',
    });
    setTaskOptionValue(instance.id, task.id, SERVANT_UP_OPT.SERVANT, {
      type: 'select',
      caseName: matched.name,
    });
    const nextLevelKey = `强化从者-目标-${matched.id}`;
    const existing = values[nextLevelKey];
    if (!existing) {
      setTaskOptionValue(instance.id, task.id, nextLevelKey, {
        type: 'input',
        values: { [`target_level_${matched.id}`]: levelValid ? targetLevel : '120' },
      });
    }
  };

  const handleLevelChange = (raw: string) => {
    if (isRunning || !selectedEntry) return;
    setTaskOptionValue(instance.id, task.id, `强化从者-目标-${selectedEntry.id}`, {
      type: 'input',
      values: { [`target_level_${selectedEntry.id}`]: raw },
    });
  };

  const handleToggleRefill = () => {
    if (isRunning) return;
    const next = !refillOn;
    setTaskOptionValue(instance.id, task.id, SERVANT_UP_OPT.REFILL, {
      type: 'select',
      caseName: next ? 'on' : 'off',
    });
    setTaskOptionValue(instance.id, task.id, LOTTERY_OPT.COLLECT, {
      type: 'switch',
      value: next,
    });
  };

  const setOptSwitch = (key: string, value: boolean) => {
    if (isRunning) return;
    setTaskOptionValue(instance.id, task.id, key, { type: 'switch', value });
  };

  const setOptInput = (key: string, field: string, val: string) => {
    if (isRunning) return;
    setTaskOptionValue(instance.id, task.id, key, { type: 'input', values: { [field]: val } });
  };

  const metaParts: string[] = [];
  if (selectedCat?.rarity !== undefined) metaParts.push(`${selectedCat.rarity}★`);
  if (selectedCat?.className) metaParts.push(getServantClassDisplay(selectedCat.className));
  if (selectedEntry) metaParts.push(`ID ${selectedEntry.id}`);

  const canStart = Boolean(selectedEntry) && levelValid && !isRunning;

  const handleStandaloneStartOrStop = () => {
    if (isRunning) {
      document.dispatchEvent(new CustomEvent('mxu-stop-tasks', { detail: { source: 'button' } }));
      return;
    }
    if (!canStart) return;
    if (!task.enabled) toggleTaskEnabled(instance.id, task.id);
    const freshInst = useAppStore.getState().getActiveInstance();
    if (!freshInst) return;
    void taskStartService.start(freshInst, { singleTaskId: task.id });
  };

  const stageNode = (
    <div className="subpage" data-testid="page-servant-up">
      <div className="up-grid">
        {/* 左舱：强化目标 */}
        <div className="up-target-card">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="card-title">强化目标</div>
            <button
              type="button"
              className="up-servant-trigger"
              data-testid="servant-up-picker-trigger"
              disabled={isRunning}
              onClick={() => setPickerOpen(true)}
            >
              <div className="up-face-lg">
                {selectedEntry ? (
                  <MaafgoAssetImg
                    kind="servant"
                    id={selectedEntry.id}
                    alt={displayName}
                    region={region}
                    className="up-face-lg__img"
                    fallback={
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <circle cx="12" cy="8.5" r="4" />
                        <path d="M5 20a7 7 0 0 1 14 0" />
                      </svg>
                    }
                  />
                ) : (
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <circle cx="12" cy="8.5" r="4" />
                    <path d="M5 20a7 7 0 0 1 14 0" />
                  </svg>
                )}
              </div>
              <div className="up-servant-info">
                <div className="up-servant-name">
                  {selectedEntry ? displayName : '点击选择目标从者'}
                </div>
                <div className="up-servant-meta">
                  {selectedEntry ? metaParts.join(' · ') : `可选 ${cases.length} 名从者`}
                </div>
              </div>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>⇄</span>
            </button>
          </div>

          <div className="up-level-box">
            <span style={{ fontSize: 14, fontWeight: 600 }}>目标等级</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 13, color: 'var(--text-muted)', fontWeight: 600 }}>Lv.</span>
              <input
                type="text"
                inputMode="numeric"
                className="up-level-input"
                data-testid="servant-up-target-level"
                value={targetLevel}
                disabled={isRunning || !selectedEntry}
                onChange={(e) => handleLevelChange(e.target.value)}
              />
            </div>
          </div>

          {selectedEntry && !levelValid && (
            <div className="logistics-inline-error">目标等级须为 1–120 的整数。</div>
          )}
        </div>

        {/* 右舱：从礼物盒领取种火 */}
        <div className={`up-gift-pane${refillOn ? ' on' : ''}`}>
          <div className="up-gift-head">
            <span className="card-title">领取礼物</span>
            <button
              type="button"
              role="switch"
              data-testid="servant-up-refill-switch"
              aria-checked={refillOn}
              disabled={isRunning}
              onClick={handleToggleRefill}
              className="switch"
            />
          </div>
          <div className={`up-gift-rows${refillOn ? '' : ' dim-block'}`}>
            {keepRows.map((row) => (
              <div key={row.optKey} className="up-gift-row">
                <div className="orbital-row__left">
                  <span className="star-tag">{row.star}★</span>
                  <span className={`keep-expr${row.enabled ? '' : ' dim'}`}>
                    <span>保留数量不少于</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      className="input input--num"
                      style={{ width: 52, height: 28 }}
                      value={row.val}
                      disabled={isRunning || !refillOn || !row.enabled}
                      onChange={(e) => setOptInput(row.numKey, row.field, e.target.value)}
                    />
                    <span>的种火堆</span>
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={row.enabled}
                  disabled={isRunning || !refillOn}
                  onClick={() => setOptSwitch(row.optKey, !row.enabled)}
                  className="switch"
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 简明实机前置提示 */}
      <div className="up-prereq-note">
        前置提示：请在游戏内确认重要从者已锁定；强化素材将按游戏内当前「推荐选择」筛选条件自动投入，满级或突破材料不足时会自动停止。
      </div>

      <ServantPickerModal
        open={pickerOpen}
        mode="single"
        title="选择强化从者"
        catalog={catalog}
        catalogLoading={catalogLoading}
        region={region}
        allowedIds={allowedIds}
        fallbackEntries={fallbackEntries}
        initialSelectedIds={selectedEntry ? [selectedEntry.id] : []}
        confirmLabel="确定"
        onConfirm={handleSelectServant}
        onCancel={() => setPickerOpen(false)}
      />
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
        <div className="footer-left">
          {selectedEntry && (
            <div style={{ fontSize: 14, color: 'var(--text-primary)', fontWeight: 650 }}>
              {displayName} → Lv.{targetLevel || '120'}
            </div>
          )}
        </div>
        <div>
          <button
            type="button"
            data-testid="servant-up-start-btn"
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
