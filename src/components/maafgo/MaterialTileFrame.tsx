import { resolveItemBgImage } from '@/assets/fgo-frames';

export interface MaterialTileFrameProps {
  /** 道具/素材名称 */
  name: string;
  /** 拥有数量（格式化后渲染在右下角） */
  count?: number | string | null;
  /** Atlas Academy 道具图标 URL */
  iconUrl?: string | null;
  onIconError?: () => void;
  /** Atlas Academy `item.background` 字段（gold / silver / bronze / zero / questClearQPReward / aquaBlue 等） */
  background?: string | null;
  /** 当缺少 background 字段时的分组回退键 */
  fallbackGroup?: string | null;
  /** 方格尺寸档位：sm=30px（资材带小图标）| md=56px（紧凑网格）| lg=74px（标准网格含底部名称） */
  size?: 'sm' | 'md' | 'lg';
  /** 是否在底框下方显示单行名称（默认仅 size='lg' 时显示） */
  showLabel?: boolean;
  /** 图标加载前或缺失时的短文字回退 */
  fallbackText?: string;
  /** 悬停提示文本 */
  title?: string;
  className?: string;
}

/**
 * FGO 实机 PNG 道具底框方格组件（对应规格 T11）：
 * 底层直接叠加 Atlas Academy 实机透明 PNG 道具底框（142×155），
 * 中层叠道具图标，右下角展示数量角标。
 */
export function MaterialTileFrame({
  name,
  count,
  iconUrl,
  onIconError,
  background,
  fallbackGroup,
  size = 'lg',
  showLabel,
  fallbackText,
  title,
  className,
}: MaterialTileFrameProps) {
  const bgSrc = resolveItemBgImage(background, fallbackGroup);
  const shouldShowLabel = showLabel ?? size === 'lg';
  const formattedCount =
    typeof count === 'number'
      ? count.toLocaleString()
      : typeof count === 'string' && count.trim().length > 0
        ? count
        : null;

  return (
    <div
      className={`fgo-mat fgo-mat--${size}${className ? ` ${className}` : ''}`}
      title={title ?? (formattedCount ? `${name} × ${formattedCount}` : name)}
    >
      <div className="fgo-mat__tile">
        <img
          className="fgo-mat__bg"
          src={bgSrc}
          alt=""
          aria-hidden="true"
          draggable={false}
        />
        {iconUrl ? (
          <img
            className="fgo-mat__icon"
            src={iconUrl}
            onError={onIconError}
            alt={name}
            loading="lazy"
            decoding="async"
            draggable={false}
          />
        ) : (
          <span className="fgo-mat__fallback" aria-hidden="true">
            {fallbackText ?? name.slice(0, 2)}
          </span>
        )}
        {formattedCount !== null && <span className="fgo-mat__qty">{formattedCount}</span>}
      </div>
      {shouldShowLabel && <span className="fgo-mat__label">{name}</span>}
    </div>
  );
}

export default MaterialTileFrame;
