import itemBgZero from './item-bg-zero.png';
import itemBgBronze from './item-bg-bronze.png';
import itemBgSilver from './item-bg-silver.png';
import itemBgGold from './item-bg-gold.png';
import itemBgQp from './item-bg-qp.png';
import itemBgAqua from './item-bg-aqua.png';

/**
 * FGO 从者头像透明 PNG 框体档位（与 Wave 1 `portraitFrame()` 返回值一一对应）
 */
export type FgoServantFrameTier =
  | 'grand_120'
  | 'grand_100'
  | 'gilded'
  | 'grail100'
  | 'gold'
  | 'silver'
  | 'bronze'
  | 'black';

/**
 * FGO 道具底框档位（对应 Atlas Academy `item.background` 及常用别名）
 */
export type FgoItemBgTier =
  | 'zero'
  | 'bronze'
  | 'silver'
  | 'gold'
  | 'special'
  | 'qp'
  | 'questClearQPReward'
  | 'aqua'
  | 'aquaBlue';

/**
 * 8 档从者透明 PNG 框体的标准文件名槽位。
 * 将实机拆包透明 PNG 放入 `src/assets/fgo-frames/` 对应文件名后，
 * `import.meta.glob` 会自动生效，无需修改业务代码。
 */
export const EXPECTED_SERVANT_FRAME_FILES: Record<FgoServantFrameTier, string> = {
  grand_120: 'servant-frame-grand-120.png',
  grand_100: 'servant-frame-grand-100.png',
  gilded: 'servant-frame-gilded.png',
  grail100: 'servant-frame-grail100.png',
  gold: 'servant-frame-gold.png',
  silver: 'servant-frame-silver.png',
  bronze: 'servant-frame-bronze.png',
  black: 'servant-frame-black.png',
};

export function isExtendedServantFrame(tier: FgoServantFrameTier): boolean {
  return (
    tier === 'grail100' ||
    tier === 'gilded' ||
    tier === 'grand_100' ||
    tier === 'grand_120'
  );
}

const discoveredServantFrames = import.meta.glob<string>('./servant-frame-*.png', {
  eager: true,
  import: 'default',
});

export function getServantFrameImage(tier: FgoServantFrameTier): string | undefined {
  const filename = EXPECTED_SERVANT_FRAME_FILES[tier];
  return discoveredServantFrames[`./${filename}`];
}

export const ITEM_BG_IMAGES: Record<FgoItemBgTier, string> = {
  zero: itemBgZero,
  bronze: itemBgBronze,
  silver: itemBgSilver,
  gold: itemBgGold,
  special: itemBgGold,
  qp: itemBgQp,
  questClearQPReward: itemBgQp,
  aqua: itemBgAqua,
  aquaBlue: itemBgAqua,
};

/**
 * 根据 Atlas Academy `item.background`（或素材分组回退值）解析实机道具底框 PNG。
 */
export function resolveItemBgImage(
  background?: string | null,
  fallbackGroup?: string | null,
): string {
  const key = (background ?? '').trim();
  if (key && key in ITEM_BG_IMAGES) {
    return ITEM_BG_IMAGES[key as FgoItemBgTier];
  }
  const lower = key.toLowerCase();
  if (lower === 'gold' || lower === 'special') return itemBgGold;
  if (lower === 'silver') return itemBgSilver;
  if (lower === 'bronze') return itemBgBronze;
  if (lower === 'zero') return itemBgZero;
  if (lower.includes('qp')) return itemBgQp;
  if (lower.includes('aqua')) return itemBgAqua;

  const group = (fallbackGroup ?? '').trim().toLowerCase();
  if (group === 'gold' || group === 'special' || group === 'lore' || group === 'grail') {
    return itemBgGold;
  }
  if (group === 'silver') return itemBgSilver;
  if (group === 'bronze') return itemBgBronze;
  if (group === 'qp') return itemBgQp;
  if (group === 'aqua') return itemBgAqua;
  return itemBgZero;
}
