import { useEffect, useRef, type CSSProperties, type RefObject } from 'react';
import { createArmillaOrbitEngine, type ArmillaOrbitEngine } from './armillaOrbitEngine';

export interface ArmillaOrbitBackdropProps {
  /** 全画布展翼外轨层引用（由 useArmillaOrbitRefs 提供） */
  fieldRef?: RefObject<HTMLDivElement | null>;
  /** 3 环开机扩散波层引用（由 useArmillaOrbitRefs 提供） */
  waveRef?: RefObject<HTMLDivElement | null>;
}

export interface ArmillaOrbitProps {
  /** 当前任务是否正在运行（触发展开态 30fps / 1.48x 与开机 3 环脉冲） */
  running: boolean;
  /** 所在页面是否处于激活可见态（false 时自动 cancelAnimationFrame 节能） */
  active?: boolean;
  /** 可选悬停提示文本 */
  title?: string;
  /** 附加样式类 */
  className?: string;
  /** 与 ArmillaOrbitBackdrop 共享的全画布外轨层引用 */
  fieldRef?: RefObject<HTMLDivElement | null>;
  /** 与 ArmillaOrbitBackdrop 共享的 3 环扩散波层引用 */
  waveRef?: RefObject<HTMLDivElement | null>;
}

/**
 * 为周回刷取页提供与背景层联动的 refs，避免跨组件手动查询 DOM id。
 */
export function useArmillaOrbitRefs() {
  const fieldRef = useRef<HTMLDivElement | null>(null);
  const waveRef = useRef<HTMLDivElement | null>(null);
  return { fieldRef, waveRef };
}

/**
 * 周回刷取页底层星象仪基准线 + 3 环波状脉冲层 + 4 层三维全画布展翼星轨场（z-index: 0）。
 * 应直接挂载于 `[data-armilla-scope="farming"]` 容器内部。
 */
export function ArmillaOrbitBackdrop({ fieldRef, waveRef }: ArmillaOrbitBackdropProps) {
  return (
    <>
      <div className="astrolabe-backdrop" aria-hidden="true">
        <svg viewBox="0 0 1080 620" preserveAspectRatio="xMidYMid slice">
          <circle
            cx="540"
            cy="212"
            r="144"
            fill="none"
            stroke="rgba(130, 126, 114, 0.17)"
            strokeWidth="1"
            strokeDasharray="2.5 6"
          />
          <circle
            cx="540"
            cy="212"
            r="260"
            fill="none"
            stroke="rgba(130, 126, 114, 0.11)"
            strokeWidth="1"
          />
          <line
            x1="96"
            y1="212"
            x2="984"
            y2="212"
            stroke="rgba(130, 126, 114, 0.13)"
            strokeWidth="1"
          />
          <g stroke="rgba(130, 126, 114, 0.22)" strokeWidth="1">
            <line x1="540" y1="54" x2="540" y2="68" />
            <line x1="540" y1="356" x2="540" y2="370" />
            <line x1="280" y1="206" x2="280" y2="218" />
            <line x1="800" y1="206" x2="800" y2="218" />
          </g>
        </svg>
      </div>

      <div className="armilla-wave-layer" ref={waveRef} aria-hidden="true">
        <svg viewBox="0 0 1080 620" preserveAspectRatio="xMidYMid slice">
          <circle
            className="armilla-wave-ring"
            style={{ '--wd': '0ms', '--wp': 0.74 } as CSSProperties}
            cx="540"
            cy="212"
            r="210"
            fill="none"
            stroke="#1A56E5"
          />
          <circle
            className="armilla-wave-ring"
            style={{ '--wd': '140ms', '--wp': 0.68 } as CSSProperties}
            cx="540"
            cy="212"
            r="210"
            fill="none"
            stroke="#B08E42"
          />
          <circle
            className="armilla-wave-ring"
            style={{ '--wd': '290ms', '--wp': 0.5 } as CSSProperties}
            cx="540"
            cy="212"
            r="210"
            fill="none"
            stroke="#6CC2FF"
          />
        </svg>
      </div>

      <div className="armilla-field-layer" ref={fieldRef} aria-hidden="true" />
    </>
  );
}

/**
 * 中央无框 G2-B 锐刃三维浑仪组件（z-index: 2）。
 */
export function ArmillaOrbit({
  running,
  active = true,
  title = 'Armilla 穹仪 · 三维星轨',
  className,
  fieldRef,
  waveRef,
}: ArmillaOrbitProps) {
  const coreHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ArmillaOrbitEngine | null>(null);
  const prevRunningRef = useRef(false);
  const activeRef = useRef(active);
  activeRef.current = active;

  useEffect(() => {
    const engine = createArmillaOrbitEngine({
      isActive: () => activeRef.current,
    });
    engineRef.current = engine;
    engine.mount(coreHostRef.current, fieldRef?.current ?? null, waveRef?.current ?? null);
    engine.setActive(activeRef.current);
    engine.setRunning(running, false);
    prevRunningRef.current = running;

    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, [fieldRef, waveRef]);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const justStarted = running && !prevRunningRef.current;
    prevRunningRef.current = running;
    engine.setRunning(running, justStarted);
  }, [running]);

  useEffect(() => {
    engineRef.current?.setActive(active);
  }, [active]);

  return (
    <div
      className={`orbit-dial${running ? ' running' : ''}${className ? ` ${className}` : ''}`}
      title={title}
    >
      <div className="orbit-armilla-host" ref={coreHostRef} />
    </div>
  );
}

export default ArmillaOrbit;
