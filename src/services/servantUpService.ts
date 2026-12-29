import type { OptionValue, ProjectInterface } from '@/types/interface';

export const LOTTERY_OPT = {
  LOTTERY: '整理礼物盒-无限池',
  COLLECT: '整理礼物盒-整理大类',
  SELL: '整理礼物盒-贩卖大类',
  ONE_KEY_3: '整理礼物盒-一键领取三星',
  ONE_KEY_4: '整理礼物盒-一键领取四星',
  ONE_KEY_5: '整理礼物盒-一键领取五星',
  KEEP_3: '整理礼物盒-保留三星',
  KEEP_4: '整理礼物盒-保留四星',
  KEEP_5: '整理礼物盒-保留五星',
  KEEP_3_NUM: '整理礼物盒-保留三星数量',
  KEEP_4_NUM: '整理礼物盒-保留四星数量',
  KEEP_5_NUM: '整理礼物盒-保留五星数量',
  SELL_3: '整理礼物盒-贩卖三星',
  SELL_4: '整理礼物盒-贩卖四星',
  SELL_5: '整理礼物盒-贩卖五星',
  QP_FULL: '整理礼物盒-QP满处理',
} as const;

export const SERVANT_UP_TASK_NAME = '强化从者';
export const SERVANT_UP_OPT = {
  METHOD: '强化从者-选择方式',
  SERVANT: '强化从者-全从者列表',
  BONUS: '强化从者-经验加成',
  REFILL: '强化从者-整理礼物盒循环',
} as const;

type Values = Record<string, OptionValue>;
type Star = 3 | 4 | 5;
const stars = [3, 4, 5] as const;

// The PI switch case named "No" is represented by false in the store.
export function disableOneKeyCollection(): Values {
  const edits: Values = {};
  for (const star of stars)
    edits[LOTTERY_OPT[`ONE_KEY_${star}`]] = { type: 'switch', value: false };
  return edits;
}

export interface ServantUpCase {
  id: number;
  name: string;
  label: string;
  icon?: string;
  classTemplate?: string;
  rarityTemplate?: string;
}

export function parseServantUpCases(pi: ProjectInterface | null | undefined): ServantUpCase[] {
  const def = pi?.option?.[SERVANT_UP_OPT.SERVANT];
  if (!def || !('cases' in def)) return [];
  const entries: ServantUpCase[] = [];
  for (const item of def.cases ?? []) {
    const nodes = item.pipeline_override;
    const node = nodes?.['执行强化从者'] as { attach?: { servant_id?: unknown } } | undefined;
    const id = Number(node?.attach?.servant_id);
    if (!Number.isSafeInteger(id) || id < 1 || !item.name) continue;
    const template = (key: string) => {
      const filter = nodes?.[key] as
        | { recognition?: { param?: { template?: unknown } } }
        | undefined;
      const path = filter?.recognition?.param?.template;
      return typeof path === 'string' ? path : undefined;
    };
    entries.push({
      id,
      name: item.name,
      label: item.label || item.name,
      icon: item.icon,
      classTemplate: template('强化从者-筛选职介'),
      rarityTemplate: template('强化从者-筛选星级'),
    });
  }
  return entries;
}

export interface ServantUpSettings {
  id: number;
  level: number;
  refill: boolean;
  keep?: Partial<Record<Star, { enabled: boolean; count: number }>>;
}

export function buildServantUpEdits(pi: ProjectInterface, settings: ServantUpSettings): Values {
  const { id, level, refill, keep } = settings;
  const entry = parseServantUpCases(pi).find((c) => c.id === id);
  if (!entry) throw new RangeError('请选择上游列表中的目标从者。');
  if (!Number.isInteger(level) || level < 1 || level > 120)
    throw new RangeError('目标等级须为 1–120 的整数。');
  const edits: Values = {
    ...disableOneKeyCollection(),
    [SERVANT_UP_OPT.METHOD]: { type: 'select', caseName: 'all' },
    [SERVANT_UP_OPT.SERVANT]: { type: 'select', caseName: entry.name },
    [`强化从者-目标-${id}`]: { type: 'input', values: { [`target_level_${id}`]: String(level) } },
    [SERVANT_UP_OPT.BONUS]: { type: 'switch', value: false },
    [SERVANT_UP_OPT.REFILL]: { type: 'select', caseName: refill ? 'on' : 'off' },
    [LOTTERY_OPT.COLLECT]: { type: 'switch', value: refill },
  };
  for (const star of stars) {
    const { enabled, count } = keep?.[star] ?? { enabled: false, count: 5 };
    if (!Number.isInteger(count) || count < 2 || count > 50)
      throw new RangeError('种火保留数量须为 2–50 的整数。');
    edits[LOTTERY_OPT[`KEEP_${star}`]] = { type: 'switch', value: enabled };
    edits[LOTTERY_OPT[`KEEP_${star}_NUM`]] = {
      type: 'input',
      values: { [`keep${star}_num`]: String(count) },
    };
  }
  return edits;
}

export function validateServantUpTarget(
  pi: ProjectInterface | null | undefined,
  values: Values,
  attach: Record<string, unknown>,
): string | null {
  const method = values[SERVANT_UP_OPT.METHOD];
  const choice = values[SERVANT_UP_OPT.SERVANT];
  const entry =
    choice?.type === 'select' && parseServantUpCases(pi).find((c) => c.name === choice.caseName);
  if (
    !entry ||
    method?.type !== 'select' ||
    method.caseName !== 'all' ||
    String(attach.servant_id) !== String(entry.id) ||
    attach.use_current_servant ||
    attach.exp_bonus
  ) {
    return '请从全从者列表选择有效的强化目标，并关闭经验加成。';
  }
  const level = values[`强化从者-目标-${entry.id}`];
  const raw = level?.type === 'input' ? level.values[`target_level_${entry.id}`] : '';
  if (!/^[1-9]\d{0,2}$/.test(raw) || Number(raw) > 120 || String(attach.target_level) !== raw) {
    return '强化从者目标等级须为 1–120 的整数，且与提交值一致。';
  }
  return null;
}
