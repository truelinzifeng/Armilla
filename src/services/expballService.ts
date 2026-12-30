import type { BattleCatalogItem, BattleDisplayCatalog } from './maafgoFarmingService';
import type { OptionValue, ProjectInterface } from '@/types/interface';

export const FP_CE_OPT = {
  RUN_MODE: '搓丸子-运行方式',
  AUTO_CE: '搓丸子-自动搓丸子',
  CE_STAR: '搓丸子-丸子星级',
  EXTRA_MAT: '搓丸子-额外材料',
  RECOMMENDED_MAT: '搓丸子-推荐素材',
  MAX_MAT_BATCHES: '搓丸子-礼装强化批次上限',
  MAX_CE_QP: '搓丸子-礼装强化QP上限',
  STORE_FINISHED: '搓丸子-成品入库',
  AUTO_FP: '搓丸子-自动抽友情',
  FP_BATCH_SIZE: '搓丸子-每批抽数',
  FP_DIRECTION: '搓丸子-寻找方向',
  FP_MAX_BATCHES: '搓丸子-抽取批次上限',
  FP_RESERVE: '搓丸子-友情点保留量',
  KEEP_TARGETS_MODE: '搓丸子-保留对象设置',
  KEEP_TARGET_1: '搓丸子-保留目标1',
  KEEP_TARGET_2: '搓丸子-保留目标2',
  KEEP_TARGET_3: '搓丸子-保留目标3',
  KEEP_TARGET_4: '搓丸子-保留目标4',
  KEEP_TARGET_5: '搓丸子-保留目标5',
  KEEP_ALL_STOP: '搓丸子-目标全部满足停止',
  STORE_EXP: '搓丸子-存储经验值卡',
  STORE_EXP_4: '搓丸子-存四星',
  STORE_EXP_5: '搓丸子-存五星',
  AUTO_SELL: '搓丸子-自动贩卖',
  SELL_SERVANT: '搓丸子-卖从者',
  SELL_EXP_4: '搓丸子-卖四星',
  SELL_EXP_5: '搓丸子-卖五星',
  SELL_CC: '搓丸子-卖纹章',
  AUTO_FEED: '搓丸子-自动喂从者',
  FEED_SERVANT: '搓丸子-升级从者',
  FEED_TARGET_LEVEL: '搓丸子-目标等级',
  QP_FULL: '搓丸子-QP满处理',
  MAX_CYCLES: '搓丸子-循环上限',
} as const;

type Values = Record<string, OptionValue>;
const slots = [1, 2, 3, 4, 5] as const;
const select = (caseName: string): OptionValue => ({ type: 'select', caseName });
const input = (key: string, n: number): OptionValue => ({
  type: 'input',
  values: { [key]: String(n) },
});
function selected(values: Values, key: string, fallback: string) {
  const value = values[key];
  return value?.type === 'select' ? value.caseName : fallback;
}

export const EXPBALL_GUARDS = {
  mode: 'normal',
  max_material_batches: 9999,
  max_ce_qp: 999999999,
  max_cycles: 9999,
  aqf: true,
  store_balls: false,
  store4: false,
  levelup: false,
} as const;

export function disableKeepForHundredDraws(values: Values): Values {
  if (selected(values, FP_CE_OPT.FP_BATCH_SIZE, '10') !== '100') return values;
  return {
    ...values,
    [FP_CE_OPT.KEEP_TARGETS_MODE]: select('off'),
    [FP_CE_OPT.KEEP_ALL_STOP]: select('off'),
  };
}

export function sanitizeExpballValues(values: Values): Values {
  const k = FP_CE_OPT;
  const result = disableKeepForHundredDraws({
    ...values,
    [k.RUN_MODE]: select(EXPBALL_GUARDS.mode),
    [k.MAX_MAT_BATCHES]: input('max_material_batches', EXPBALL_GUARDS.max_material_batches),
    [k.MAX_CE_QP]: input('max_ce_qp', EXPBALL_GUARDS.max_ce_qp),
    [k.MAX_CYCLES]: input('max_cycles', EXPBALL_GUARDS.max_cycles),
    [k.QP_FULL]: select('continue'),
    [k.STORE_FINISHED]: select('off'),
    [k.STORE_EXP_4]: select('off'),
    [k.AUTO_FEED]: select('off'),
  });
  delete result[k.FEED_SERVANT];
  delete result[k.FEED_TARGET_LEVEL];
  return result;
}

export interface ExpballKeepTarget {
  kind: 'servant' | 'equip';
  id: number;
  mode: 'all' | 'count';
  count: number;
}
export interface ExpballKeepCard extends BattleCatalogItem {
  id: number;
  kind: ExpballKeepTarget['kind'];
  label: string;
  icon?: string;
}

function keepCases(
  pi: ProjectInterface | null | undefined,
  kind: ExpballKeepTarget['kind'],
  slot = 1,
) {
  const def = pi?.option?.[`搓丸子-保留目标${slot}-${kind === 'servant' ? '从者' : '礼装'}`];
  return def && 'cases' in def ? (def.cases ?? []) : [];
}

// PI cases are the whitelist. Online data may enrich an existing card, never add one.
export function parseExpballKeepCatalog(
  pi: ProjectInterface | null | undefined,
  catalog?: BattleDisplayCatalog | null,
) {
  const parse = (kind: ExpballKeepTarget['kind']) => {
    const display = kind === 'servant' ? catalog?.servants : catalog?.equips;
    const cards: ExpballKeepCard[] = [];
    for (const c of keepCases(pi, kind)) {
      const id = Number(c.name);
      if (!Number.isSafeInteger(id) || id <= 0 || String(id) !== c.name) continue;
      const label = c.label || c.name;
      const match = label.match(/^(\d+)\.\s*(.+)（(\d+)星(?:·([^）]+))?）(?:\[\d+\])?$/);
      const extra = display?.[c.name];
      cards.push({
        ...extra,
        id,
        kind,
        label,
        icon: c.icon,
        name: extra?.name || match?.[2] || label,
        collectionNo: extra?.collectionNo ?? (match && Number(match[1])) ?? undefined,
        rarity: extra?.rarity ?? (match && Number(match[3])) ?? undefined,
        className: extra?.className ?? match?.[4]?.match(/\(([^)]+)\)/)?.[1] ?? match?.[4],
      });
    }
    return cards;
  };
  return { servants: parse('servant'), equips: parse('equip') };
}

function readSlot(values: Values, i: number): ExpballKeepTarget | null {
  const key = `搓丸子-保留目标${i}`;
  const kind = selected(values, key, 'none');
  if (kind === 'none') return null;
  const mode = selected(values, key + '-保留方式', 'count');
  const count = values[key + '-份数'];
  const raw = count?.type === 'input' ? count.values[`target_${i}_count`] : '1';
  const id = selected(values, key + (kind === 'servant' ? '-从者' : '-礼装'), 'none');
  return {
    kind: kind as ExpballKeepTarget['kind'],
    id: /^[1-9]\d*$/.test(id) ? Number(id) : 0,
    mode: mode as ExpballKeepTarget['mode'],
    count: mode === 'all' ? 1 : /^[1-9]\d*$/.test(raw) ? Number(raw) : 0,
  };
}

export function readExpballKeepTargets(values: Values): ExpballKeepTarget[] {
  return slots.map((i) => readSlot(values, i)).filter((t): t is ExpballKeepTarget => t !== null);
}

export function validateExpballKeepTargets(
  targets: ExpballKeepTarget[],
  stopWhenAllMet: boolean,
  pi?: ProjectInterface | null,
): string | null {
  if (targets.length > slots.length) return '最多可设置 5 组保留对象。';
  if (stopWhenAllMet && (!targets.length || targets.some((t) => t.mode === 'all'))) {
    return '目标全部满足停止需要至少一个计数目标，不能与全部保留同时使用。';
  }
  for (const [index, t] of targets.entries()) {
    if (
      (t.kind !== 'servant' && t.kind !== 'equip') ||
      !Number.isSafeInteger(t.id) ||
      t.id < 1 ||
      !keepCases(pi, t.kind, index + 1).some((c) => c.name === String(t.id))
    )
      return '请选择上游保留名单中的从者或礼装。';
    if (
      t.mode !== 'all' &&
      (t.mode !== 'count' || !Number.isInteger(t.count) || t.count < 1 || t.count > 9999)
    )
      return '保留份数须为 1–9999 的整数。';
  }
  return null;
}

export function buildExpballKeepTargetEdits(
  targets: ExpballKeepTarget[],
  stopWhenAllMet: boolean,
  pi?: ProjectInterface,
): Values {
  const error = validateExpballKeepTargets(targets, stopWhenAllMet, pi);
  if (error) throw new RangeError(error);
  const edits: Values = {
    [FP_CE_OPT.KEEP_TARGETS_MODE]: select(targets.length ? 'on' : 'off'),
    [FP_CE_OPT.KEEP_ALL_STOP]: select(stopWhenAllMet ? 'on' : 'off'),
  };
  for (const i of slots) {
    const key = `搓丸子-保留目标${i}`;
    const target = targets[i - 1];
    edits[key] = select(target?.kind ?? 'none');
    edits[key + '-从者'] = select(target?.kind === 'servant' ? String(target.id) : 'none');
    edits[key + '-礼装'] = select(target?.kind === 'equip' ? String(target.id) : 'none');
    edits[key + '-保留方式'] = select(target?.mode ?? 'count');
    edits[key + '-份数'] = input(`target_${i}_count`, target?.mode === 'count' ? target.count : 1);
  }
  return edits;
}

export function validateExpballWire(
  values: Values,
  attach: Record<string, unknown>,
  pi?: ProjectInterface | null,
): string | null {
  if (attach.levelup || attach.mode === 'test_servant')
    return '搓丸子禁止自动喂从者和测试从者选择，请使用独立的强化从者。';
  for (const [field, locked] of Object.entries(EXPBALL_GUARDS)) {
    if (attach[field] !== locked)
      return '搓丸子运行参数与工作台固定设置不一致。';
  }
  const active =
    selected(values, FP_CE_OPT.AUTO_FP, 'off') === 'on' &&
    selected(values, FP_CE_OPT.KEEP_TARGETS_MODE, 'off') === 'on';
  const targets = active ? readExpballKeepTargets(values) : [];
  const stop = active && selected(values, FP_CE_OPT.KEEP_ALL_STOP, 'off') === 'on';
  const error = validateExpballKeepTargets(
    targets,
    stop || attach.stop_targets === true,
    pi ?? null,
  );
  if (error) return error;
  if ((attach.stop_targets ?? false) !== stop) return '保留对象的停止条件与配置不一致。';
  for (const i of slots) {
    const t = active ? readSlot(values, i) : null;
    const prefix = `target_${i}_`;
    const kind = attach[prefix + 'kind'] ?? 'none';
    if (
      kind !== (t?.kind ?? 'none') ||
      (t &&
        (!keepCases(pi, t.kind, i).some((c) => c.name === String(t.id)) ||
          attach.draw_fp !== true ||
          Number(attach.draw_batch ?? 10) !== 10 ||
          String(attach[prefix + 'id']) !== String(t.id) ||
          attach[prefix + 'mode'] !== t.mode ||
          (t.mode === 'count' && String(attach[prefix + 'count']) !== String(t.count))))
    ) {
      return `保留目标 ${i} 与配置不一致，请使用 10 抽并重新选择对象和份数。`;
    }
  }
  return null;
}
