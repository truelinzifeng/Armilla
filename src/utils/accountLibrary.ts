import type { FgoServantFrameTier } from '@/assets/fgo-frames';
import { materials, type MaterialGroup } from './accountMaterials';

export interface OwnedServant {
  id: number;
  name: string;
  class: string;
  collection_no: number | null;
  rarity: number | null;
  bond_level: number | null;
  bond_limit: number | null;
  level: number | null;
  np: number | null;
  grail_count?: number | null;
  is_grand?: boolean;
  skills: (number | null)[];
}

export const bondBuckets = ['maxBond', 'highBond', 'tenBond', 'otherBond'] as const;
export type BondBucket = (typeof bondBuckets)[number];

export function bondBucket(level: number | null): BondBucket {
  if (level === 15) return 'maxBond';
  if (level != null && level >= 11 && level <= 14) return 'highBond';
  return level === 10 ? 'tenBond' : 'otherBond';
}

export function portraitFrame(
  s: Pick<OwnedServant, 'rarity' | 'level' | 'grail_count' | 'is_grand'>,
): FgoServantFrameTier {
  const stars = s.rarity ?? 0;
  const level = s.level ?? 0;
  if (s.is_grand) return level >= 120 ? 'grand_120' : 'grand_100';
  if (level >= 120) return 'gilded';
  if (level >= 100) return 'grail100';
  const grailed = (s.grail_count ?? 0) > 0;
  if (stars >= 4 || (grailed && level >= 80)) return 'gold';
  if (stars === 3 || (grailed && level >= 70)) return 'silver';
  return stars >= 1 ? 'bronze' : 'black';
}

export interface AccountSnapshot {
  region: 'CN' | 'JP';
  importedAt: string;
  servants: OwnedServant[];
  items: { id: number; count: number }[];
}

export function matchesOwnership(
  row: OwnedServant | undefined,
  onlyOwned: boolean,
  hideFull: boolean,
) {
  if (!row) return !onlyOwned;
  return !(
    hideFull &&
    row.bond_limit != null &&
    row.bond_limit > 0 &&
    row.bond_level != null &&
    row.bond_level >= row.bond_limit
  );
}

// Missing data always sorts last, including when sorting ascending.
export function compareBond(
  a: OwnedServant | undefined,
  b: OwnedServant | undefined,
  ascending: boolean,
) {
  const x = a?.bond_level;
  const y = b?.bond_level;
  if (x == null || y == null) return Number(x == null) - Number(y == null);
  return ascending ? x - y : y - x;
}

export function materialInfo(id: number, name?: string) {
  const fallback = materials[id];
  const label = name || fallback?.[0] || '#' + id;
  let group: MaterialGroup = fallback?.[1] ?? 'other';
  if (!fallback) {
    if (/梦火|夢火|圣杯|聖杯|传承结晶|伝承結晶/.test(label)) group = 'special';
    else if (/银棋|金像|ピース|モニュメント/.test(label)) group = 'piece';
    else if (/秘石$/.test(label)) group = 'secret';
    else if (/魔石$/.test(label)) group = 'magic';
    else if (/[辉輝]石$/.test(label)) group = 'gem';
  }
  return { label, group };
}
