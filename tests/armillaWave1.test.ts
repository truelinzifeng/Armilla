import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLogisticsRunBriefing as parse } from '../src/services/runBriefingParser';

test('T6 无限池区分提交堆数与入包张数，不重复计算批次日志', () => {
  const result = parse(
    'lottery',
    [
      '[无限池/整理礼物盒] 第 1 轮：整理礼物盒',
      '[整理礼物盒] 第 1 批首次勾选后下滑 2 次，统一提交领取 5 堆',
      '[整理礼物盒] 本次点击「全部领取」0 次，通过「领取选中项目」提交了 5 堆',
      '[无限池/整理礼物盒] 第 2 轮：灵基变还已完成，先回礼物盒继续领取',
      '[整理礼物盒] 本次点击「全部领取」0 次，通过「领取选中项目」提交了 2 堆',
      '[整理礼物盒] QP 已满，按设置停止贩卖',
    ],
    100,
    2100,
    'stopped',
  );
  assert.equal(result.durationMs, 2000);
  assert.equal(result.stopReason, 'QP 已满');
  assert.deepEqual(result.metrics, [
    { label: '执行轮次', value: '2' },
    { label: '提交领取', value: '7 堆' },
  ]);
});

test('T6 抽取异常不误报容量不足，只按识别到的原因提示', () => {
  for (const [line, reason] of [
    ['[无限池] 抽取结果已出现，但未能确认返回奖池，已停止抽奖。', '未能确认返回奖池'],
    ['[无限池] 游戏再次提示礼物盒容量不足（400/400），已停止抽奖。', '礼物盒空间不足'],
    ['[无限池] 剩余抽奖道具 1 个，不足单次抽取所需的 2 个', '抽奖道具不足'],
  ])
    assert.equal(parse('lottery', [line], 0, 90, 'stopped').stopReason, reason);
});

test('T6 搓丸子识别上游千位分隔 QP、批次、成品和停止原因', () => {
  const result = parse(
    'expball',
    [
      'INFO [搓丸子] 结束原因=targets_reached 成品=3 召唤批次=12 新增锁定=6 礼装强化=9批/110,082 QP 变还经验值卡=10张',
    ],
    1,
    3001,
    'completed',
  );
  assert.equal(result.stopReason, '保留目标已全部满足');
  assert.deepEqual(Object.fromEntries(result.metrics.map((m) => [m.label, m.value])), {
    成品: '3',
    召唤批次: '12',
    新增锁定: '6',
    礼装强化: '9 批',
    '消耗 QP': '110,082',
    变还经验值卡: '10',
  });
});

test('T6 强化从者概括首末等级与补领，识别正常结束与缺材料', () => {
  const lines = [
    '[强化从者] 目标从者 测试从者(100100) 5星 剑 目标等级 110',
    '[强化从者] 当前等级 100 / 目标 110',
    '[强化从者] 测试从者(100100) 狗粮已用完，前往礼物盒补领',
    '[强化从者] 当前等级 105 / 目标 110',
    '[强化从者] 测试从者(100100) 灵基再临材料不足，当前等级 105，目标等级 110，跳过当前从者',
  ];
  const result = parse('servant_up', lines, 0, 9001, 'completed');
  assert.equal(result.stopReason, '灵基再临材料不足');
  assert.deepEqual(Object.fromEntries(result.metrics.map((m) => [m.label, m.value])), {
    目标从者: '测试从者',
    目标等级: '110',
    起始等级: '100',
    当前等级: '105',
    补领次数: '1',
  });
  assert.equal(
    parse('servant_up', ['[强化从者] 已达到目标等级 110'], 0, 1, 'completed').stopReason,
    '已达到目标等级 110',
  );
});

test('T6 未识别日志不复述原文，时长异常时仍输出可读状态', () => {
  for (const kind of ['lottery', 'expball', 'servant_up'] as const) {
    const result = parse(kind, ['private trace'], NaN, 0, 'error');
    assert.match(result.headline, /执行失败/);
    assert.equal(result.status, 'error');
    assert.equal(result.durationMs, 0);
    assert.deepEqual(result.metrics, []);
    assert.ok(!JSON.stringify(result).includes('private'));
  }
});
