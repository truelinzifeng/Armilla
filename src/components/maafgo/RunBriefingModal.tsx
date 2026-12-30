import { useEffect } from 'react';
import type { LogisticsRunBriefing } from '@/services/runBriefingParser';
import '@/styles/armilla-logistics.css';

interface RunBriefingModalProps {
  briefing: LogisticsRunBriefing | null;
  onClose: () => void;
}

const KIND_TITLE: Record<LogisticsRunBriefing['kind'], string> = {
  lottery: '无限池 · 运行简报',
  expball: '搓丸子 · 运行简报',
  servant_up: '强化从者 · 运行简报',
};

const STATUS_LABEL: Record<LogisticsRunBriefing['status'], string> = {
  completed: '已完成',
  stopped: '已中断',
  error: '执行异常',
};

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function RunBriefingModal({ briefing, onClose }: RunBriefingModalProps) {
  useEffect(() => {
    if (!briefing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [briefing, onClose]);

  if (!briefing) return null;

  return (
    <div
      className="modal-backdrop"
      data-testid="run-briefing-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="run-briefing-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal" style={{ maxWidth: 440 }}>
        <div className="modal__head">
          <strong id="run-briefing-title" style={{ fontSize: 15 }}>
            {KIND_TITLE[briefing.kind]}
          </strong>
          <button
            type="button"
            className="btn btn--sm btn--ghost"
            aria-label="关闭简报"
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        <div className="modal__body">
          <div className="brief-grid">
            <div className="brief-cell">
              <span className="brief-cell__k">状态</span>
              <span className="brief-cell__v">{STATUS_LABEL[briefing.status]}</span>
            </div>
            <div className="brief-cell">
              <span className="brief-cell__k">运行时长</span>
              <span className="brief-cell__v">{formatDuration(briefing.durationMs)}</span>
            </div>
            {briefing.metrics.map((item) => (
              <div key={item.label} className="brief-cell">
                <span className="brief-cell__k">{item.label}</span>
                <span className="brief-cell__v">{item.value}</span>
              </div>
            ))}
            {briefing.stopReason && (
              <div className="brief-cell brief-cell--full">
                <span className="brief-cell__k">结束说明</span>
                <span className="brief-cell__v" style={{ fontSize: 13.5, fontWeight: 600 }}>
                  {briefing.stopReason}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="modal__foot">
          <button
            type="button"
            className="btn btn--primary"
            style={{ height: 34, minWidth: 88, fontSize: 13 }}
            onClick={onClose}
          >
            知道了
          </button>
        </div>
      </div>
    </div>
  );
}
