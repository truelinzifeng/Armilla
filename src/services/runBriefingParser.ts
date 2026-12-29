import type { BatchPage } from '@/utils/featureNavigation';

export interface LogisticsRunBriefing {
  kind: BatchPage;
  status: 'completed' | 'stopped' | 'error';
  durationMs: number;
  headline: string;
  metrics: { label: string; value: string }[];
  stopReason?: string;
}

const names = { lottery: '无限池', expball: '搓丸子', servant_up: '强化从者' };
const statuses = { completed: '已完成', stopped: '已停止', error: '执行失败' };
const reasons = new Map([
  ['budget_reached', '已达到友情点保留量'],
  ['currency_insufficient', '友情点不足'],
  ['targets_reached', '保留目标已全部满足'],
  ['batch_limit', '达到抽取批次上限'],
  ['ce_batch_limit', '达到礼装强化批次上限'],
  ['ce_qp_limit', '达到礼装强化 QP 上限'],
  ['no_base', '没有可用底卡'],
  ['materials_exhausted', '素材耗尽'],
  ['qp_insufficient', 'QP 不足'],
  ['processed', '整理结束'],
]);

/** Only summarize recognized agent output. Never include raw logs or tracebacks in the modal. */
export function parseLogisticsRunBriefing(
  kind: BatchPage,
  logs: string[],
  startedAt: number,
  endedAt: number,
  exitStatus: LogisticsRunBriefing['status'],
): LogisticsRunBriefing {
  const elapsed = endedAt - startedAt;
  const durationMs = Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0;
  const metrics = new Map<string, string>();
  let stopReason: string | undefined;
  let stacks = 0;
  let refills = 0;
  for (const log of logs) {
    if (typeof log !== 'string') continue;
    for (const line of log.split(/\r?\n/)) {
      if (kind === 'lottery' && /\[(?:无限池(?:\/整理礼物盒)?|整理礼物盒)\]/.test(line)) {
        const round = line.match(/第\s*(\d+)\s*轮[：:]/);
        if (round) metrics.set('执行轮次', round[1]);
        // Agent reports submitted stacks, not the number of cards actually received.
        const receipt = line.match(/通过「领取选中项目」提交了\s*(\d+)\s*堆/);
        if (receipt) {
          stacks += Number(receipt[1]);
          metrics.set('提交领取', stacks + ' 堆');
        }
        const gifts = line.match(/礼物数\s*(\d+\/\d+)/);
        if (gifts) metrics.set('礼物盒占用', gifts[1]);
        const tickets = line.match(/剩余抽奖道具\s*(\d+)\s*个/);
        if (tickets) {
          metrics.set('剩余抽奖道具', tickets[1]);
          if (line.includes('不足单次抽取')) stopReason = '抽奖道具不足';
        }
        if (/礼物盒(?:容量不足|已满)/.test(line)) stopReason = '礼物盒空间不足';
        if (line.includes('未能确认返回奖池')) stopReason = '未能确认返回奖池';
        if (line.includes('未能确认已进入奖池')) stopReason = '未能确认进入奖池';
        if (line.includes('背包空间不足')) stopReason = '背包空间不足';
        if (/QP\s*已满/.test(line)) stopReason = 'QP 已满';
        if (line.includes('未能确认本批狗粮已变还')) stopReason = '未能确认种火变还结果';
      }
      if (kind === 'expball' && line.includes('[搓丸子]')) {
        const reason = line.match(/结束原因=(\w+)/);
        if (reason) stopReason = reasons.get(reason[1]);
        for (const [, key, count] of line.matchAll(
          /(成品|召唤批次|新增锁定|变还经验值卡)=(\d+)/g,
        )) {
          metrics.set(key, count);
        }
        const ce = line.match(/礼装强化=(\d+)批\/([\d,]+)\s*QP/);
        if (ce) {
          metrics.set('礼装强化', ce[1] + ' 批');
          metrics.set('消耗 QP', ce[2]);
        }
        if (line.includes('不能释放所需空间')) stopReason = '无法释放所需空间';
        if (line.includes('达到循环上限')) stopReason = '达到循环上限';
      }
      if (kind === 'servant_up' && line.includes('[强化从者]')) {
        const target = line.match(/目标从者\s+(.+?)\(\d+\).*目标等级\s+(\d+)/);
        if (target) {
          metrics.set('目标从者', target[1]);
          metrics.set('目标等级', target[2]);
        }
        const level = line.match(/当前等级\s*(\d+)\s*\/\s*目标\s*(\d+)/);
        if (level) {
          if (!metrics.has('起始等级')) metrics.set('起始等级', level[1]);
          metrics.set('当前等级', level[1]);
          metrics.set('目标等级', level[2]);
        }
        if (line.includes('前往礼物盒补领')) metrics.set('补领次数', String(++refills));
        const reason = line.match(
          /已达到目标等级\s*\d+|灵基再临材料不足|强化道具不足|礼物盒未领到经验卡|补领后仍无可用经验卡|礼物盒补领失败|狗粮已用完，未启用自动补领|多次未能读到当前等级/,
        );
        if (reason) stopReason = reason[0];
      }
    }
  }
  return {
    kind,
    status: exitStatus,
    durationMs,
    headline: names[kind] + statuses[exitStatus],
    metrics: Array.from(metrics, ([label, value]) => ({ label, value })),
    ...(stopReason ? { stopReason } : {}),
  };
}
