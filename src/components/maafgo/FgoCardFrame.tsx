import { getServantFrameImage, isExtendedServantFrame, type FgoServantFrameTier } from '@/assets/fgo-frames';

export interface FgoCardFrameProps {
  /** 从者 8 档边框等级（与 Wave 1 `portraitFrame()` 返回值对齐） */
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
  hoverTip?: false | string;
  /** 卡片密度：large（112px 含底座名牌）| compact（78px 纯图） */
  density?: 'large' | 'compact';
  /** 点击回调（如打开灵基头像切换弹窗） */
  onClick?: () => void;
  className?: string;
  ariaLabel?: string;
  testId?: string;
}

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
  const isExt = isExtendedServantFrame(frame);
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
      <span className="fgo-card__shell">
        <span className="fgo-card__win-wrap">
          <span className={isExt ? 'fgo-card__win' : 'fgo-card__win fgo-card__win--base'}>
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
            {(hasLevel || hasNp) && <span className="fgo-card__scrim-bottom" aria-hidden="true" />}
            {!isExt && frameSrc && (
              <img className="fgo-card__frame-base" src={frameSrc} alt="" draggable={false} />
            )}
            {!frameSrc && <span className="fgo-card__frame-slot-missing" aria-hidden="true" />}
          </span>
          {isExt && frameSrc && (
            <img className="fgo-card__frame-ext" src={frameSrc} alt="" draggable={false} />
          )}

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

      {hoverTip !== false && <span className="fgo-card__hover-tip">{hoverTip ?? name}</span>}
    </button>
  );
}

export default FgoCardFrame;
