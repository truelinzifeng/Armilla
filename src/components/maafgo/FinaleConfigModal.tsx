import { useEffect, useMemo } from 'react';
import type { ProjectInterface } from '@/types/interface';
import {
  FINALE_OPT,
  FINALE_QUEST_ORDERS,
  getFinaleKnownPoints,
  type FinaleInventoryState,
  type FinalePointMode,
  type FinaleQuestOrder,
  type FinaleStartLocation,
} from '@/services/maafgoFarmingService';

export interface FinaleConfigModalProps {
  open: boolean;
  isRunning: boolean;
  finaleState: FinaleInventoryState | undefined;
  projectInterface: ProjectInterface | null | undefined;
  supportsFinaleInventory: boolean;
  onStartLocationChange: (loc: FinaleStartLocation) => void;
  onToggleFullBoxSell: (enabled: boolean) => void;
  onToggleStar: (star: 3 | 4 | 5) => void;
  onToggleQpFull: (enabled: boolean) => void;
  onPointModeChange: (mode: FinalePointMode) => void;
  onKnownPointChange: (val: string) => void;
  onCustomPointChange: (val: string) => void;
  onQuestOrderChange: (order: FinaleQuestOrder | '') => void;
  onClose: () => void;
}

export function FinaleConfigModal({
  open,
  isRunning,
  finaleState,
  projectInterface,
  supportsFinaleInventory,
  onStartLocationChange,
  onToggleFullBoxSell,
  onToggleStar,
  onToggleQpFull,
  onPointModeChange,
  onKnownPointChange,
  onCustomPointChange,
  onQuestOrderChange,
  onClose,
}: FinaleConfigModalProps) {
  const knownPoints = useMemo(() => getFinaleKnownPoints(projectInterface), [projectInterface]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || !finaleState) return null;

  const noKnownPoints = knownPoints.length === 0;

  return (
    <div
      className="modal-backdrop"
      data-testid="finale-config-modal"
      role="dialog"
      aria-modal="true"
      aria-label="柱子战设置"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal" style={{ maxWidth: 460 }}>
        <div className="modal__head">
          <strong style={{ fontSize: 15 }}>柱子战设置</strong>
          <button
            type="button"
            className="btn btn--sm btn--ghost"
            onClick={onClose}
            aria-label="关闭"
          >
            ✕
          </button>
        </div>

        <div className="modal__body" style={{ gap: 14 }} data-testid="finale-fullbox-section">
          <div className="seg-group-box">
            <span className="seg-group-box__lbl">启动位置</span>
            <div className="seg seg--full seg--2" role="radiogroup" aria-label="柱子战启动位置">
              <button
                type="button"
                data-testid="finale-start-support"
                data-active={finaleState.startLocation === 'support_or_team'}
                disabled={isRunning}
                onClick={() => onStartLocationChange('support_or_team')}
                role="radio" aria-checked={finaleState.startLocation === 'support_or_team'}
                className={`seg__item${finaleState.startLocation === 'support_or_team' ? ' active' : ''}`}
              >
                助战 / 编队页
              </button>
              <button
                type="button"
                data-testid="finale-start-map"
                data-active={finaleState.startLocation === 'map_or_home'}
                disabled={isRunning}
                onClick={() => onStartLocationChange('map_or_home')}
                role="radio" aria-checked={finaleState.startLocation === 'map_or_home'}
                className={`seg__item${finaleState.startLocation === 'map_or_home' ? ' active' : ''}`}
              >
                主界面 / 地图
              </button>
            </div>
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
            <div className="param-row">
              <span style={{ fontSize: 13, fontWeight: 650 }}>满仓变还种火</span>
              <button
                type="button"
                role="switch"
                aria-checked={finaleState.fullBoxSellEnabled}
                data-testid="finale-fullbox-sell-switch"
                disabled={isRunning || !supportsFinaleInventory}
                onClick={() => onToggleFullBoxSell(!finaleState.fullBoxSellEnabled)}
                className="switch"
              />
            </div>

            {!supportsFinaleInventory && (
              <div className="notice--warn">
                <span>▲</span>
                <span>当前资源包不支持满仓变还种火（需 v2.0.62+），满仓时将安全停止。</span>
              </div>
            )}

            {finaleState.legacyEnhanceModePresent && !finaleState.fullBoxSellEnabled && (
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                已忽略旧配置中的自动强化从者，满仓默认安全停止。
              </div>
            )}

            {finaleState.fullBoxSellEnabled && supportsFinaleInventory && (
              <div
                data-testid="finale-fullbox-options"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  paddingTop: 8,
                  borderTop: '1px solid var(--border)',
                }}
              >
                <div className="param-row">
                  <span className="param-row__label">变还星级</span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      data-testid="finale-sell-star3"
                      data-active={finaleState.sell3}
                      disabled={isRunning}
                      onClick={() => onToggleStar(3)}
                      className={`chip${finaleState.sell3 ? ' active' : ''}`}
                    >
                      3★
                    </button>
                    <button
                      type="button"
                      data-testid="finale-sell-star4"
                      data-active={finaleState.sell4}
                      disabled={isRunning}
                      onClick={() => onToggleStar(4)}
                      className={`chip${finaleState.sell4 ? ' active' : ''}`}
                    >
                      4★
                    </button>
                    <button
                      type="button"
                      data-testid="finale-sell-star5"
                      data-active={finaleState.sell5}
                      disabled={isRunning}
                      onClick={() => onToggleStar(5)}
                      className={`chip armilla-chip--danger${finaleState.sell5 ? ' active' : ''}`}
                    >
                      5★
                    </button>
                  </div>
                </div>

                {finaleState.sell5 && (
                  <div className="notice--warn" data-testid="finale-sell5-warn">
                    <span>▲</span>
                    <span>满仓将变还 5★ 种火（仅经验卡，不涉及从者/礼装）。</span>
                  </div>
                )}

                {finaleState.sell5LegacyUnconfirmed && (
                  <div className="notice--warn" data-testid="finale-sell5-legacy-warn">
                    <span>▲</span>
                    <span>旧配置曾勾选 5★，首次读取不自动继承；如需变还请手动点击 5★ 确认。</span>
                  </div>
                )}

                <div className="param-row">
                  <span className="param-row__label">QP 满时继续变还</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={finaleState.qpFullContinue}
                    data-testid="finale-qp-full-switch"
                    disabled={isRunning}
                    onClick={() => onToggleQpFull(!finaleState.qpFullContinue)}
                    className="switch"
                  />
                </div>
              </div>
            )}
          </div>

          {finaleState.needsTargetSelection && (
            <div className="seg-group-box" data-testid="finale-target-section">
              <div className="param-row">
                <span className="seg-group-box__lbl">
                  {finaleState.fullBoxSellEnabled ? '变还后返回原关' : '目标关卡位置'}
                </span>
                <div className="seg">
                  <button
                    type="button"
                    data-testid="finale-point-mode-known"
                    data-active={finaleState.pointMode === '已知点位'}
                    disabled={isRunning}
                    onClick={() => onPointModeChange('已知点位')}
                    aria-pressed={finaleState.pointMode === '已知点位'}
                    className={`seg__item${finaleState.pointMode === '已知点位' ? ' active' : ''}`}
                    style={{ height: 24, fontSize: 11.5 }}
                  >
                    已知点位
                  </button>
                  <button
                    type="button"
                    data-testid="finale-point-mode-custom"
                    data-active={finaleState.pointMode === '手动填写'}
                    disabled={isRunning}
                    onClick={() => onPointModeChange('手动填写')}
                    aria-pressed={finaleState.pointMode === '手动填写'}
                    className={`seg__item${finaleState.pointMode === '手动填写' ? ' active' : ''}`}
                    style={{ height: 24, fontSize: 11.5 }}
                  >
                    手动填写
                  </button>
                </div>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1.35fr 0.65fr',
                  gap: 8,
                }}
              >
                {finaleState.pointMode === '已知点位' ? (
                  <select
                    data-testid="finale-known-point-select"
                    aria-label={FINALE_OPT.KNOWN_POINT}
                    disabled={isRunning || noKnownPoints}
                    value={noKnownPoints ? '' : finaleState.knownPoint}
                    onChange={(e) => onKnownPointChange(e.target.value)}
                    className="select"
                  >
                    {noKnownPoints ? (
                      <option value="">当前无点位数据</option>
                    ) : (
                      <>
                        <option value="">请选择已知点位…</option>
                        {knownPoints.map((pt) => (
                          <option key={pt.value} value={pt.value}>
                            {pt.label}
                          </option>
                        ))}
                      </>
                    )}
                  </select>
                ) : (
                  <input
                    type="text"
                    data-testid="finale-custom-point-input"
                    disabled={isRunning}
                    value={finaleState.customPointName}
                    onChange={(e) => onCustomPointChange(e.target.value)}
                    placeholder="地图点名"
                    className="input"
                  />
                )}

                <select
                  data-testid="finale-quest-order-select"
                  aria-label="副本顺序"
                  disabled={isRunning}
                  value={finaleState.questOrder}
                  onChange={(e) => onQuestOrderChange(e.target.value as FinaleQuestOrder | '')}
                  className="select"
                >
                  <option value="">副本顺序…</option>
                  {FINALE_QUEST_ORDERS.map((order) => (
                    <option key={order} value={order}>
                      {order}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>

        <div className="modal__foot">
          <button
            type="button"
            className="btn btn--primary"
            style={{ height: 34, minWidth: 84, fontSize: 13 }}
            onClick={onClose}
          >
            完成
          </button>
        </div>
      </div>
    </div>
  );
}
