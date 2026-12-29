import { useEffect, useMemo, useRef, useState } from 'react';
import { useAppStore } from '@/stores/appStore';
import {
  BATCH_TASKS,
  buildFeaturePageRunOptions,
  type BatchPage,
} from '@/utils/featureNavigation';
import {
  FP_CE_OPT,
  readExpballKeepTargets,
  sanitizeExpballValues,
  validateExpballKeepTargets,
} from '@/services/expballService';
import {
  findFpCeTask,
  findLotteryTask,
  loadBattleCatalog,
  LOTTERY_OPT,
  readSelectOpt,
  readSwitchOpt,
  resolveGameDataRegion,
  type BattleDisplayCatalog,
} from '@/services/maafgoFarmingService';
import { disableOneKeyCollection, parseServantUpCases } from '@/services/servantUpService';
import {
  parseLogisticsRunBriefing,
  type LogisticsRunBriefing,
} from '@/services/runBriefingParser';
import { LOGISTICS_BRIEFING_EVENT } from '@/services/runHistoryService';
import { taskStartService } from '@/services/taskStartService';
import { FpCePage } from './FpCePage';
import { LotteryPage } from './LotteryPage';
import { RunBriefingModal } from './RunBriefingModal';
import {
  findServantUpTask,
  readServantUpSelection,
  ServantUpPage,
} from './ServantUpPage';
import '@/styles/armilla-logistics.css';

interface RailTabSpec {
  id: BatchPage;
  label: string;
}

const RAIL_TABS: readonly RailTabSpec[] = [
  { id: 'lottery', label: '无限池' },
  { id: 'expball', label: '搓丸子' },
  { id: 'servant_up', label: '强化从者' },
];

function RailIcon({ kind }: { kind: BatchPage }) {
  if (kind === 'lottery') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="8" width="18" height="4" rx="1" />
        <path d="M12 8v13" />
        <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
        <path d="M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5" />
      </svg>
    );
  }
  if (kind === 'expball') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z" />
        <path d="M19 3v4M17 5h4" />
        <circle cx="5" cy="19" r="1.5" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <polygon
        points="12,3.5 17.2,11.5 6.8,11.5"
        fill="currentColor"
        fillOpacity="0.14"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <polygon
        points="12,10.5 19.2,20.5 4.8,20.5"
        fill="currentColor"
        fillOpacity="0.06"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function formatTimer(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function LogisticsWorkspace() {
  const instance = useAppStore((s) => s.getActiveInstance());
  const projectInterface = useAppStore((s) => s.projectInterface);
  const activeBatchPage = useAppStore((s) => s.activeBatchPage);
  const setActiveBatchPage = useAppStore((s) => s.setActiveBatchPage);
  const setTaskOptionValue = useAppStore((s) => s.setTaskOptionValue);
  const toggleTaskEnabled = useAppStore((s) => s.toggleTaskEnabled);

  const subpage: BatchPage = activeBatchPage ?? 'lottery';
  const isRunning = Boolean(instance?.isRunning);
  const instanceId = instance?.id ?? null;

  const [elapsedSec, setElapsedSec] = useState(0);
  const [briefing, setBriefing] = useState<LogisticsRunBriefing | null>(null);
  const [catalog, setCatalog] = useState<BattleDisplayCatalog | null>(null);

  const activeRunRef = useRef<{
    kind: BatchPage;
    startedAt: number;
    logStartIndex: number;
    stopRequested: boolean;
    briefingReceived: boolean;
  } | null>(null);
  const wasRunningRef = useRef(isRunning);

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

  // 实时运行时长计时器（MM:SS / HH:MM:SS）
  useEffect(() => {
    if (!isRunning) {
      setElapsedSec(0);
      return;
    }
    const startMs = activeRunRef.current?.startedAt ?? Date.now();
    setElapsedSec(Math.floor((Date.now() - startMs) / 1000));
    const timer = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startMs) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRunning]);

  // 监听 runHistoryService 派发的桌面端后勤运行简报事件
  useEffect(() => {
    const onBriefing = (ev: Event) => {
      const detail = (ev as CustomEvent<{
        instanceId?: string;
        briefing?: LogisticsRunBriefing;
      }>).detail;
      if (!detail?.briefing) return;
      if (instanceId && detail.instanceId && detail.instanceId !== instanceId) return;
      if (activeRunRef.current) {
        activeRunRef.current.briefingReceived = true;
      }
      setBriefing(detail.briefing);
    };
    window.addEventListener(LOGISTICS_BRIEFING_EVENT, onBriefing);
    return () => window.removeEventListener(LOGISTICS_BRIEFING_EVENT, onBriefing);
  }, [instanceId]);

  // 兜底监听：当本次启动的后勤任务从运行态结束/中断且未收到桌面端事件时，直接解析内存日志出简报
  useEffect(() => {
    const prev = wasRunningRef.current;
    wasRunningRef.current = isRunning;
    if (prev && !isRunning && activeRunRef.current && instanceId) {
      const snapshot = activeRunRef.current;
      activeRunRef.current = null;
      const timer = window.setTimeout(() => {
        if (snapshot.briefingReceived) return;
        const allLogs = useAppStore.getState().instanceLogs[instanceId] ?? [];
        const slice = allLogs.slice(snapshot.logStartIndex).map((entry) => entry.message);
        const exitStatus: LogisticsRunBriefing['status'] = snapshot.stopRequested
          ? 'stopped'
          : 'completed';
        const parsed = parseLogisticsRunBriefing(
          snapshot.kind,
          slice,
          snapshot.startedAt,
          Date.now(),
          exitStatus,
        );
        setBriefing(parsed);
      }, 120);
      return () => window.clearTimeout(timer);
    }
  }, [isRunning, instanceId]);

  const servantUpCases = useMemo(
    () => parseServantUpCases(projectInterface),
    [projectInterface],
  );

  // 计算当前子页是否允许启动 & 页脚摘要（仅强化从者显示目标核对）
  const { canStart, footerSummary } = useMemo(() => {
    if (!instance) return { canStart: false, footerSummary: '' };

    if (subpage === 'lottery') {
      const task = findLotteryTask(instance);
      if (!task) return { canStart: false, footerSummary: '' };
      const values = task.optionValues ?? {};
      const anyOn =
        readSwitchOpt(values, LOTTERY_OPT.LOTTERY, false) ||
        readSwitchOpt(values, LOTTERY_OPT.COLLECT, false) ||
        readSwitchOpt(values, LOTTERY_OPT.SELL, false);
      return { canStart: anyOn, footerSummary: '' };
    }

    if (subpage === 'expball') {
      const task = findFpCeTask(instance);
      if (!task) return { canStart: false, footerSummary: '' };
      const values = task.optionValues ?? {};
      const autoCeOn =
        readSelectOpt(values, FP_CE_OPT.AUTO_CE, ['off', 'on'] as const, 'off') === 'on';
      const autoFpOn =
        readSelectOpt(values, FP_CE_OPT.AUTO_FP, ['off', 'on'] as const, 'off') === 'on';
      const fpBatchSize = readSelectOpt(values, FP_CE_OPT.FP_BATCH_SIZE, ['10', '100'] as const, '10');
      const keepOn =
        fpBatchSize === '10' &&
        readSelectOpt(values, FP_CE_OPT.KEEP_TARGETS_MODE, ['off', 'on'] as const, 'off') === 'on';
      const keepStop =
        keepOn &&
        readSelectOpt(values, FP_CE_OPT.KEEP_ALL_STOP, ['off', 'on'] as const, 'off') === 'on';
      const store5On =
        readSelectOpt(values, FP_CE_OPT.STORE_EXP, ['off', 'on'] as const, 'off') === 'on' &&
        readSelectOpt(values, FP_CE_OPT.STORE_EXP_5, ['off', 'on'] as const, 'off') === 'on';
      const autoSellOn =
        readSelectOpt(values, FP_CE_OPT.AUTO_SELL, ['off', 'on'] as const, 'off') === 'on';
      const sell4On =
        autoSellOn &&
        readSelectOpt(values, FP_CE_OPT.SELL_EXP_4, ['off', 'on'] as const, 'off') === 'on';
      const sell5On =
        autoSellOn &&
        readSelectOpt(values, FP_CE_OPT.SELL_EXP_5, ['off', 'on'] as const, 'off') === 'on';

      const keepErr =
        autoFpOn && keepOn
          ? validateExpballKeepTargets(readExpballKeepTargets(values), keepStop, projectInterface)
          : null;
      const anyOn = autoCeOn || autoFpOn || store5On || sell4On || sell5On;
      return { canStart: anyOn && !keepErr, footerSummary: '' };
    }

    const upTask = findServantUpTask(instance);
    const sel = readServantUpSelection(upTask, servantUpCases, catalog);
    return {
      canStart: Boolean(upTask && sel.entry && sel.levelValid),
      footerSummary: sel.entry ? `${sel.displayName} → Lv.${sel.targetLevel || '120'}` : '',
    };
  }, [instance, subpage, projectInterface, servantUpCases, catalog]);

  const handleStartOrStop = () => {
    if (!instance) return;
    if (isRunning) {
      if (activeRunRef.current) {
        activeRunRef.current.stopRequested = true;
      }
      document.dispatchEvent(new CustomEvent('mxu-stop-tasks', { detail: { source: 'button' } }));
      return;
    }
    if (!canStart) return;

    const targetName = BATCH_TASKS[subpage];
    const targetTask = instance.selectedTasks.find((t) => t.taskName === targetName);
    if (!targetTask) return;

    // 提交前静默施加对应子页安全防护
    if (subpage === 'lottery' || subpage === 'servant_up') {
      const oneKeyEdits = disableOneKeyCollection();
      for (const [k, v] of Object.entries(oneKeyEdits)) {
        setTaskOptionValue(instance.id, targetTask.id, k, v);
      }
    } else if (subpage === 'expball') {
      const sanitized = sanitizeExpballValues(targetTask.optionValues ?? {});
      for (const [k, v] of Object.entries(sanitized)) {
        setTaskOptionValue(instance.id, targetTask.id, k, v);
      }
    }

    if (!targetTask.enabled) {
      toggleTaskEnabled(instance.id, targetTask.id);
    }

    const freshInst = useAppStore.getState().getActiveInstance();
    if (!freshInst) return;

    const runOptions = buildFeaturePageRunOptions(freshInst.selectedTasks, 'batch', subpage);
    if (!runOptions.singleTaskId) return;

    const existingLogs = useAppStore.getState().instanceLogs[freshInst.id] ?? [];
    activeRunRef.current = {
      kind: subpage,
      startedAt: Date.now(),
      logStartIndex: existingLogs.length,
      stopRequested: false,
      briefingReceived: false,
    };

    void taskStartService.start(freshInst, runOptions);
  };

  return (
    <div
      className="armilla-logistics-root"
      data-armilla-scope="batch"
      data-testid="page-batch"
    >
      <div className="logistics-body">
        <nav
          className="logistics-rail"
          role="tablist"
          aria-orientation="vertical"
          aria-label="后勤整理子页"
        >
          {RAIL_TABS.map((tab) => {
            const active = subpage === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                disabled={isRunning}
                data-testid={`logistics-rail-${tab.id}`}
                className={`rail-item${active ? ' active' : ''}`}
                onClick={() => {
                  if (!isRunning) setActiveBatchPage(tab.id);
                }}
              >
                <div className="rail-icon-box">
                  <RailIcon kind={tab.id} />
                </div>
                <span className="rail-title">{tab.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="logistics-content">
          <div className={`page-scroll${subpage === 'lottery' ? ' is-radial' : ''}`}>
            <div className="page-container">
              {subpage === 'lottery' && <LotteryPage embedded />}
              {subpage === 'expball' && <FpCePage embedded />}
              {subpage === 'servant_up' && <ServantUpPage embedded />}
            </div>
          </div>

          <footer className="page-footer">
            <div className="footer-left">
              {!isRunning && footerSummary && (
                <div style={{ fontSize: 14, color: 'var(--text-primary)', fontWeight: 650 }}>
                  {footerSummary}
                </div>
              )}
              <div className={`run-timer${isRunning ? ' active' : ''}`}>
                <span className="run-pulse" />
                <span>已运行</span>
                <strong>{formatTimer(elapsedSec)}</strong>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button
                type="button"
                data-testid="logistics-start-stop-btn"
                data-role="start-stop-button"
                disabled={!isRunning && !canStart}
                onClick={handleStartOrStop}
                className={isRunning ? 'btn btn--stop' : 'btn btn--primary'}
              >
                {isRunning ? '停止' : '开始执行'}
              </button>
            </div>
          </footer>
        </div>
      </div>

      <RunBriefingModal briefing={briefing} onClose={() => setBriefing(null)} />
    </div>
  );
}
