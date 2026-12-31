import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAppStore } from '@/stores/appStore';
import {
  findLotteryTask,
  LOTTERY_OPT,
  readInputOpt,
  readSwitchOpt,
} from '@/services/maafgoFarmingService';
import { disableOneKeyCollection } from '@/services/servantUpService';
import { taskStartService } from '@/services/taskStartService';
import '@/styles/armilla-logistics.css';

type LotterySectorKey = 'draw' | 'tidy' | 'sell';

interface SectorSpec {
  key: LotterySectorKey;
  title: string;
  startDeg: number;
  endDeg: number;
  testId: string;
}

const CX = 232;
const CY = 232;
const R_RIM = 227.5;
const R_OUT = 224;
const R_IN = 160;
const R_MID = 192;
const GAP_DEG = 1.2;
const ARROW_DEG = 6.2;

const SECTORS: readonly SectorSpec[] = [
  { key: 'draw', title: '无限池抽取', startDeg: -150, endDeg: -30, testId: 'lottery-stage-draw' },
  { key: 'tidy', title: '领取礼物', startDeg: -30, endDeg: 90, testId: 'lottery-stage-collect' },
  { key: 'sell', title: '变还种火', startDeg: 90, endDeg: 210, testId: 'lottery-stage-sell' },
];

function polar(cx: number, cy: number, r: number, deg: number): [number, number] {
  const rad = (deg * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

function describeInterlockingChevronSector(
  cx: number,
  cy: number,
  rIn: number,
  rOut: number,
  startDeg: number,
  endDeg: number,
  gapDeg: number,
  arrowDeg: number,
): string {
  const s = startDeg + gapDeg / 2;
  const e = endDeg - gapDeg / 2;
  const rMid = (rIn + rOut) / 2;
  const p = (r: number, d: number) => {
    const [x, y] = polar(cx, cy, r, d);
    return `${x.toFixed(2)} ${y.toFixed(2)}`;
  };
  const largeArc = e - s > 180 ? 1 : 0;

  return [
    `M ${p(rOut, s)}`,
    `A ${rOut} ${rOut} 0 ${largeArc} 1 ${p(rOut, e)}`,
    `L ${p(rMid, e + arrowDeg)}`,
    `L ${p(rIn, e)}`,
    `A ${rIn} ${rIn} 0 ${largeArc} 0 ${p(rIn, s)}`,
    `L ${p(rMid, s + arrowDeg)}`,
    'Z',
  ].join(' ');
}

function describeArc(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const [x1, y1] = polar(cx, cy, r, startDeg);
  const [x2, y2] = polar(cx, cy, r, endDeg);
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

function SectorIcon({ kind }: { kind: LotterySectorKey }) {
  if (kind === 'draw') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="8" width="18" height="4" rx="1" />
        <path d="M12 8v13" />
        <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
        <path d="M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5" />
      </svg>
    );
  }
  if (kind === 'tidy') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
        <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
        <line x1="12" y1="22.08" x2="12" y2="12" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 2.5c2.2 3 4.8 5.2 4.8 9.2a4.8 4.8 0 1 1-9.6 0c0-1.6.6-3.1 1.4-4.2.2 1.2 1 2 1.8 2.2-.3-2.5.4-5.1 1.6-7.2z" />
    </svg>
  );
}

export interface LotteryPageProps {
  /** 当由 LogisticsWorkspace 承载时传 true，仅渲染纯舞台内容（页脚由壳层统一提供） */
  embedded?: boolean;
}

export function LotteryPage({ embedded = false }: LotteryPageProps) {
  const instance = useAppStore((s) => s.getActiveInstance());
  const setTaskOptionValue = useAppStore((s) => s.setTaskOptionValue);
  const toggleTaskEnabled = useAppStore((s) => s.toggleTaskEnabled);

  const [focused, setFocused] = useState<LotterySectorKey>('draw');
  const [scale, setScale] = useState(1);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const task = findLotteryTask(instance);

  // T1 硬防护：挂载时静默确保一键领取 3/4/5 星为关闭态
  useEffect(() => {
    if (!instance || !task) return;
    const values = task.optionValues ?? {};
    const oneKeyEdits = disableOneKeyCollection();
    for (const [key, val] of Object.entries(oneKeyEdits)) {
      const cur = values[key];
      if (cur?.type !== 'switch' || cur.value !== false) {
        setTaskOptionValue(instance.id, task.id, key, val);
      }
    }
  }, [instance, task, setTaskOptionValue]);

  // 等比缩放圆环，避免在 1140×760 或 880×620 下溢出
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const updateScale = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!w || !h) return;
      const next = Math.min(1, (w - 8) / 464, (h - 8) / 464);
      setScale(next < 0.999 ? Number(next.toFixed(4)) : 1);
    };
    updateScale();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateScale);
    ro.observe(el);
    return () => ro.disconnect();
  }, [task?.id]);

  if (!instance || !task) {
    return (
      <div
        className="subpage"
        data-armilla-subpage="lottery"
        data-testid="page-lottery"
        style={{ alignItems: 'center', justifyContent: 'center', padding: 24, color: 'var(--text-muted)' }}
      >
        未找到「无限池 / 整理礼物盒」任务配置。
      </div>
    );
  }

  const values = task.optionValues ?? {};
  const isRunning = instance.isRunning;

  const lotteryOn = readSwitchOpt(values, LOTTERY_OPT.LOTTERY, false);
  const collectOn = readSwitchOpt(values, LOTTERY_OPT.COLLECT, false);
  const sellOn = readSwitchOpt(values, LOTTERY_OPT.SELL, false);

  const keep3 = readSwitchOpt(values, LOTTERY_OPT.KEEP_3, false);
  const keep4 = readSwitchOpt(values, LOTTERY_OPT.KEEP_4, false);
  const keep5 = readSwitchOpt(values, LOTTERY_OPT.KEEP_5, false);
  const keep3Num = readInputOpt(values, LOTTERY_OPT.KEEP_3_NUM, 'keep3_num', '5');
  const keep4Num = readInputOpt(values, LOTTERY_OPT.KEEP_4_NUM, 'keep4_num', '5');
  const keep5Num = readInputOpt(values, LOTTERY_OPT.KEEP_5_NUM, 'keep5_num', '5');

  const sell3 = readSwitchOpt(values, LOTTERY_OPT.SELL_3, false);
  const sell4 = readSwitchOpt(values, LOTTERY_OPT.SELL_4, false);
  const sell5 = readSwitchOpt(values, LOTTERY_OPT.SELL_5, false);
  const qpFullContinue = readSwitchOpt(values, LOTTERY_OPT.QP_FULL, true);

  const stageState: Record<LotterySectorKey, boolean> = {
    draw: lotteryOn,
    tidy: collectOn,
    sell: sellOn,
  };

  const setStageSwitch = (key: string, nextVal: boolean) => {
    if (isRunning) return;
    setTaskOptionValue(instance.id, task.id, key, { type: 'switch', value: nextVal });
    const nextLottery = key === LOTTERY_OPT.LOTTERY ? nextVal : lotteryOn;
    const nextCollect = key === LOTTERY_OPT.COLLECT ? nextVal : collectOn;
    const nextSell = key === LOTTERY_OPT.SELL ? nextVal : sellOn;
    const anyStageActive = nextLottery || nextCollect || nextSell;
    if (anyStageActive && !task.enabled) {
      toggleTaskEnabled(instance.id, task.id);
    } else if (!anyStageActive && task.enabled) {
      toggleTaskEnabled(instance.id, task.id);
    }
  };

  const toggleSectorStage = (secKey: LotterySectorKey) => {
    if (secKey === 'draw') setStageSwitch(LOTTERY_OPT.LOTTERY, !lotteryOn);
    else if (secKey === 'tidy') setStageSwitch(LOTTERY_OPT.COLLECT, !collectOn);
    else setStageSwitch(LOTTERY_OPT.SELL, !sellOn);
  };

  const handleSectorClick = (secKey: LotterySectorKey) => {
    if (focused === secKey) {
      toggleSectorStage(secKey);
    } else {
      setFocused(secKey);
    }
  };

  const setOptSwitch = (key: string, value: boolean) => {
    if (isRunning) return;
    setTaskOptionValue(instance.id, task.id, key, { type: 'switch', value });
  };

  const setOptInput = (key: string, field: string, val: string) => {
    if (isRunning) return;
    setTaskOptionValue(instance.id, task.id, key, { type: 'input', values: { [field]: val } });
  };

  const keepRows = [
    { star: 3, enabled: keep3, optKey: LOTTERY_OPT.KEEP_3, numKey: LOTTERY_OPT.KEEP_3_NUM, field: 'keep3_num', val: keep3Num },
    { star: 4, enabled: keep4, optKey: LOTTERY_OPT.KEEP_4, numKey: LOTTERY_OPT.KEEP_4_NUM, field: 'keep4_num', val: keep4Num },
    { star: 5, enabled: keep5, optKey: LOTTERY_OPT.KEEP_5, numKey: LOTTERY_OPT.KEEP_5_NUM, field: 'keep5_num', val: keep5Num },
  ] as const;

  const sellRows = [
    { star: 3, enabled: sell3, optKey: LOTTERY_OPT.SELL_3 },
    { star: 4, enabled: sell4, optKey: LOTTERY_OPT.SELL_4 },
    { star: 5, enabled: sell5, optKey: LOTTERY_OPT.SELL_5 },
  ] as const;

  const canStart = (lotteryOn || collectOn || sellOn) && !isRunning;

  const handleStandaloneStartOrStop = () => {
    if (isRunning) {
      document.dispatchEvent(new CustomEvent('mxu-stop-tasks', { detail: { source: 'button' } }));
      return;
    }
    if (!canStart) return;
    const oneKeyEdits = disableOneKeyCollection();
    for (const [k, v] of Object.entries(oneKeyEdits)) {
      setTaskOptionValue(instance.id, task.id, k, v);
    }
    if (!task.enabled) {
      toggleTaskEnabled(instance.id, task.id);
    }
    const freshInst = useAppStore.getState().getActiveInstance();
    if (!freshInst) return;
    void taskStartService.start(freshInst, { singleTaskId: task.id });
  };

  const stageNode = (
    <div className="subpage" data-armilla-subpage="lottery" data-testid="page-lottery">
      <div className="radial-wrap" ref={wrapRef}>
        <div
          className={`radial-stage${isRunning ? ' running' : ''}`}
          style={scale < 0.999 ? { transform: `scale(${scale})` } : undefined}
        >
          <svg className="radial-svg" viewBox="0 0 464 464">
            <defs>
              <linearGradient id="sectorOnGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="100%" stopColor="#F5FBF9" />
              </linearGradient>
              <linearGradient id="sectorFocusGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="100%" stopColor="#E7F7F2" />
              </linearGradient>
              <linearGradient id="rimSheenGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#0C8466" stopOpacity="0" />
                <stop offset="38%" stopColor="#0C8466" stopOpacity="0.48" />
                <stop offset="72%" stopColor="#36D6AE" stopOpacity="0.96" />
                <stop offset="88%" stopColor="#E2FFF7" stopOpacity="1" />
                <stop offset="100%" stopColor="#0C8466" stopOpacity="0" />
              </linearGradient>
              <mask id="activeRimMask">
                <rect x="0" y="0" width="464" height="464" fill="#000" />
                {SECTORS.filter((sec) => stageState[sec.key]).map((sec) => (
                  <path
                    key={sec.key}
                    d={describeArc(CX, CY, R_RIM, sec.startDeg + 0.6, sec.endDeg - 0.6)}
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="3.2"
                    strokeLinecap="butt"
                  />
                ))}
              </mask>
            </defs>

            <g mask="url(#activeRimMask)">
              <circle
                cx={CX}
                cy={CY}
                r={R_RIM}
                fill="none"
                stroke="rgba(12, 132, 102, 0.22)"
                strokeWidth="2.6"
              />
              <g className="radial-rim-spin">
                <circle
                  cx={CX}
                  cy={CY}
                  r={R_RIM}
                  fill="none"
                  stroke="url(#rimSheenGrad)"
                  strokeWidth="3.0"
                />
              </g>
            </g>

            {SECTORS.map((sec) => {
              const isOn = stageState[sec.key];
              const isFocused = focused === sec.key;
              const d = describeInterlockingChevronSector(
                CX,
                CY,
                R_IN,
                R_OUT,
                sec.startDeg,
                sec.endDeg,
                GAP_DEG,
                ARROW_DEG,
              );
              return (
                <g
                  key={sec.key}
                  data-testid={sec.testId}
                  className={`radial-sector${isOn ? '' : ' off'}${isFocused ? ' focused' : ''}`}
                  onClick={() => handleSectorClick(sec.key)}
                >
                  <path d={d} className="radial-sector__path" />
                </g>
              );
            })}
          </svg>

          {SECTORS.map((sec) => {
            const isOn = stageState[sec.key];
            const isFocused = focused === sec.key;
            const midDeg = (sec.startDeg + sec.endDeg) / 2 + ARROW_DEG * 0.42;
            const [lx, ly] = polar(CX, CY, R_MID, midDeg);
            return (
              <div
                key={sec.key}
                className={`radial-label${isOn ? '' : ' off'}${isFocused ? ' is-focused' : ''}`}
                style={{ left: `${lx.toFixed(1)}px`, top: `${ly.toFixed(1)}px` }}
              >
                <span className="radial-label__icon">
                  <SectorIcon kind={sec.key} />
                </span>
                <span className="radial-label__text">{sec.title}</span>
              </div>
            );
          })}

          <div className="radial-hub">
            {focused === 'draw' && (
              <div className="hub-panel">
                <div className="hub-head hub-head--solo">
                  <span className="hub-head__title">无限池抽取</span>
                  <button
                    type="button"
                    role="switch"
                    data-testid="lottery-switch-draw"
                    aria-checked={lotteryOn}
                    disabled={isRunning}
                    onClick={() => setStageSwitch(LOTTERY_OPT.LOTTERY, !lotteryOn)}
                    className="switch hub-switch"
                  />
                </div>
              </div>
            )}

            {focused === 'tidy' && (
              <div className="hub-panel">
                <div className="hub-head">
                  <span className="hub-head__title">领取礼物</span>
                  <button
                    type="button"
                    role="switch"
                    data-testid="lottery-switch-collect"
                    aria-checked={collectOn}
                    disabled={isRunning}
                    onClick={() => setStageSwitch(LOTTERY_OPT.COLLECT, !collectOn)}
                    className="switch hub-switch"
                  />
                </div>
                <div className={collectOn ? undefined : 'dim-block'}>
                  {keepRows.map((row) => (
                    <div key={row.optKey} className="hub-row">
                      <div className="hub-row__left">
                        <span className="hub-star">{row.star}★</span>
                        <span className={`hub-keep${row.enabled ? '' : ' dim'}`}>
                          <span>保留数量不少于</span>
                          <input
                            type="text"
                            inputMode="numeric"
                            className="hub-num"
                            value={row.val}
                            disabled={isRunning || !collectOn || !row.enabled}
                            onChange={(e) => setOptInput(row.numKey, row.field, e.target.value)}
                          />
                          <span>的种火堆</span>
                        </span>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        data-tone="keep"
                        aria-checked={row.enabled}
                        disabled={isRunning || !collectOn}
                        onClick={() => setOptSwitch(row.optKey, !row.enabled)}
                        className="switch hub-switch"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {focused === 'sell' && (
              <div className="hub-panel">
                <div className="hub-head">
                  <span className="hub-head__title">变还种火</span>
                  <button
                    type="button"
                    role="switch"
                    data-testid="lottery-switch-sell"
                    aria-checked={sellOn}
                    disabled={isRunning}
                    onClick={() => setStageSwitch(LOTTERY_OPT.SELL, !sellOn)}
                    className="switch hub-switch"
                  />
                </div>
                <div className={sellOn ? undefined : 'dim-block'}>
                  {sellRows.map((row) => (
                    <div key={row.optKey} className="hub-row">
                      <div className="hub-row__left">
                        <span className="hub-star">{row.star}★</span>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        data-tone="sell"
                        aria-checked={row.enabled}
                        disabled={isRunning || !sellOn}
                        onClick={() => setOptSwitch(row.optKey, !row.enabled)}
                        className="switch hub-switch"
                      />
                    </div>
                  ))}
                  <div className="hub-row">
                    <span style={{ fontSize: 12, color: 'var(--text-primary)' }}>
                      QP 满时继续变还
                    </span>
                    <button
                      type="button"
                      role="switch"
                      data-tone="sell"
                      aria-checked={qpFullContinue}
                      disabled={isRunning || !sellOn}
                      onClick={() => setOptSwitch(LOTTERY_OPT.QP_FULL, !qpFullContinue)}
                      className="switch hub-switch"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  if (embedded) {
    return stageNode;
  }

  return (
    <div className="armilla-logistics-root" data-armilla-scope="batch">
      <div className="page-scroll is-radial">
        <div className="page-container">{stageNode}</div>
      </div>
      <footer className="page-footer">
        <div className="footer-left" />
        <div>
          <button
            type="button"
            data-testid="lottery-start-btn"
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
