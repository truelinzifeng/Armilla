import { useId } from 'react';
import { getServantFrameImage, type FgoServantFrameTier } from '@/assets/fgo-frames';

export interface FgoCardFrameProps {
  /** 从者 6 档边框等级（与 Wave 1 `portraitFrame()` 返回值对齐） */
  frame: FgoServantFrameTier;
  /** 从者名称（大卡片底座铭牌自动按 8 / 12 字符三档缩字 + 省略号） */
  name: string;
  /** 从者 1:1 头像 URL */
  avatarUrl?: string | null;
  /** 当前等级（左下角） */
  level?: number | null;
  /** 宝具等级（右下角，如 1..5） */
  np?: number | null;
  /** 当前羁绊等级（右上角） */
  bond?: number | null;
  /** 羁绊上限（如 10..15；紧凑态仅显示当前羁绊） */
  bondLimit?: number | null;
  /** 羁绊分桶标识（如 'maxBond' 用于满羁绊高对比角标） */
  bondBucket?: string;
  /** 悬停全名/摘要提示（默认回退为 name） */
  hoverTip?: string;
  /** 卡片密度：large（112px 含底座名牌）| compact（78px 纯图） */
  density?: 'large' | 'compact';
  /** 点击回调（如打开灵基头像切换弹窗） */
  onClick?: () => void;
  className?: string;
  ariaLabel?: string;
  testId?: string;
}

function GrandPrismRays() {
  const uid = useId().replace(/:/g, '');
  return (
    <span className="grand-rays" aria-hidden="true">
      <svg viewBox="0 0 130 158" preserveAspectRatio="none">
        <defs>
          <radialGradient id={`${uid}_tl`} cx="10%" cy="8%" r="48%">
            <stop offset="0%" stopColor="#b8f4ff" stopOpacity="0.92" />
            <stop offset="45%" stopColor="#69b8ff" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#69b8ff" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${uid}_tr`} cx="90%" cy="8%" r="48%">
            <stop offset="0%" stopColor="#e3faff" stopOpacity="0.9" />
            <stop offset="45%" stopColor="#87b4ff" stopOpacity="0.42" />
            <stop offset="100%" stopColor="#87b4ff" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${uid}_bl`} cx="10%" cy="92%" r="48%">
            <stop offset="0%" stopColor="#a8ecff" stopOpacity="0.88" />
            <stop offset="45%" stopColor="#6ba6ff" stopOpacity="0.42" />
            <stop offset="100%" stopColor="#6ba6ff" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${uid}_br`} cx="90%" cy="92%" r="48%">
            <stop offset="0%" stopColor="#d2f7ff" stopOpacity="0.9" />
            <stop offset="45%" stopColor="#869cff" stopOpacity="0.42" />
            <stop offset="100%" stopColor="#869cff" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect x="0" y="0" width="65" height="79" fill={`url(#${uid}_tl)`} />
        <rect x="65" y="0" width="65" height="79" fill={`url(#${uid}_tr)`} />
        <rect x="0" y="79" width="65" height="79" fill={`url(#${uid}_bl)`} />
        <rect x="65" y="79" width="65" height="79" fill={`url(#${uid}_br)`} />
        <g strokeLinecap="round" opacity="0.92">
          <line x1="12" y1="12" x2="1.5" y2="1.5" stroke="#d8f9ff" strokeWidth="2.2" />
          <line x1="15" y1="10" x2="6" y2="1" stroke="#85d2ff" strokeWidth="1" />
          <line x1="10" y1="15" x2="1" y2="6" stroke="#b9c8ff" strokeWidth="1" />

          <line x1="118" y1="12" x2="128.5" y2="1.5" stroke="#d8f9ff" strokeWidth="2.2" />
          <line x1="115" y1="10" x2="124" y2="1" stroke="#85d2ff" strokeWidth="1" />
          <line x1="120" y1="15" x2="129" y2="6" stroke="#b9c8ff" strokeWidth="1" />

          <line x1="12" y1="146" x2="1.5" y2="156.5" stroke="#d8f9ff" strokeWidth="2.2" />
          <line x1="15" y1="148" x2="6" y2="157" stroke="#85d2ff" strokeWidth="1" />
          <line x1="10" y1="143" x2="1" y2="152" stroke="#b9c8ff" strokeWidth="1" />

          <line x1="118" y1="146" x2="128.5" y2="156.5" stroke="#d8f9ff" strokeWidth="2.2" />
          <line x1="115" y1="148" x2="124" y2="157" stroke="#85d2ff" strokeWidth="1" />
          <line x1="120" y1="143" x2="129" y2="152" stroke="#b9c8ff" strokeWidth="1" />
        </g>
      </svg>
    </span>
  );
}

/**
 * FGO 实机 PNG 从者卡框组件（对应规格 T11）：
 * - 严格 1:1 头像容器，叠加来自 `src/assets/fgo-frames/` 的真实透明 PNG 框体（绝不绘制 CSS 假渐变框）；
 * - 冠位（frame === 'grand'）外挂纯 GPU 合成四角棱面外射虹彩光芒 + 边缘流光；
 * - 角标严格对齐规范：左下等级 / 右下宝具 / 右上羁绊，左上角严禁塞文字徽标；
 * - 底部固定高度深色金属名牌（Wiki 3 档字号自动缩放 + 单行省略号）。
 */
export function FgoCardFrame({
  frame,
  name,
  avatarUrl,
  level,
  np,
  bond,
  bondLimit,
  bondBucket,
  hoverTip,
  density = 'large',
  onClick,
  className,
  ariaLabel,
  testId,
}: FgoCardFrameProps) {
  const frameSrc = getServantFrameImage(frame);
  const isCompact = density === 'compact';
  const nameSizeClass = name.length >= 12 ? 'is-long' : name.length >= 8 ? 'is-med' : '';
  const hasBond = typeof bond === 'number' && Number.isFinite(bond);
  const hasLevel = typeof level === 'number' && Number.isFinite(level);
  const hasNp = typeof np === 'number' && Number.isFinite(np);

  return (
    <button
      type="button"
      className={`fgo-card${className ? ` ${className}` : ''}`}
      data-frame={frame}
      data-density={density}
      data-frame-missing={frameSrc ? undefined : 'true'}
      data-testid={testId}
      aria-label={ariaLabel ?? name}
      onClick={onClick}
    >
      {frame === 'grand' && <GrandPrismRays />}

      <span className="fgo-card__shell">
        <span className="fgo-card__win">
          {avatarUrl ? (
            <img
              className="fgo-card__portrait"
              src={avatarUrl}
              alt={name}
              loading="lazy"
              decoding="async"
              draggable={false}
            />
          ) : (
            <span
              className="fgo-card__portrait"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: isCompact ? 11 : 12,
                fontWeight: 600,
                color: '#7a8094',
              }}
              aria-hidden="true"
            >
              {name.slice(0, 2)}
            </span>
          )}

          {frameSrc ? (
            <img
              className="fgo-card__frame-img"
              src={frameSrc}
              alt=""
              aria-hidden="true"
              draggable={false}
            />
          ) : (
            <span className="fgo-card__frame-slot-missing" aria-hidden="true" />
          )}

          {frame === 'grand' && <span className="fgo-card__grand-sheen" aria-hidden="true" />}

          {(hasLevel || hasNp) && <span className="fgo-card__scrim-bottom" aria-hidden="true" />}

          {hasBond && (
            <span className="fgo-card__bond" data-bond={bondBucket}>
              <svg viewBox="0 0 12 12" aria-hidden="true">
                <path d="M6 10.6 1.5 6.3a2.7 2.7 0 0 1 3.8-3.8L6 3.2l.7-.7a2.7 2.7 0 0 1 3.8 3.8z" />
              </svg>
              <span>
                {isCompact || typeof bondLimit !== 'number' ? bond : `${bond}/${bondLimit}`}
              </span>
            </span>
          )}

          {hasLevel && (
            <span className="fgo-card__lv">{isCompact ? level : `Lv.${level}`}</span>
          )}

          {hasNp && <span className="fgo-card__np">NP{np}</span>}
        </span>

        {!isCompact && (
          <span className="fgo-card__plinth">
            <span className={`fgo-card__name${nameSizeClass ? ` ${nameSizeClass}` : ''}`}>
              {name}
            </span>
          </span>
        )}
      </span>

      <span className="fgo-card__hover-tip">{hoverTip ?? name}</span>
    </button>
  );
}

export default FgoCardFrame;
