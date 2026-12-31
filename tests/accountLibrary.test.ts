import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bondBucket,
  bondBuckets,
  portraitFrame,
  accountGridRows,
  compareBond,
  matchesOwnership,
  materialInfo,
  type OwnedServant,
} from '../src/utils/accountLibrary';

const row = (bond_level: number | null, bond_limit: number | null) =>
  ({ bond_level, bond_limit }) as OwnedServant;

test('picker: ownership and current cap are independent, unknown limits stay visible', () => {
  assert.equal(matchesOwnership(undefined, true, false), false);
  assert.equal(matchesOwnership(undefined, false, true), true);
  assert.equal(matchesOwnership(row(5, 5), true, true), false);
  assert.equal(matchesOwnership(row(10, 11), true, true), true);
  assert.equal(matchesOwnership(row(12, 11), true, true), false);
  assert.equal(matchesOwnership(row(10, null), true, true), true);
});

test('bond sort keeps zero distinct from missing in both directions', () => {
  const list = [row(null, null), row(0, 10), row(8, 10)];
  for (const asc of [true, false]) {
    const sorted = [...list].sort((a, b) => compareBond(a, b, asc));
    assert.deepEqual(
      sorted.map((x) => x.bond_level),
      asc ? [0, 8, null] : [8, 0, null],
    );
    assert.ok(compareBond(undefined, list[1], asc) > 0);
  }
});

test('materials prefer installed names and classify offline', () => {
  assert.deepEqual(materialInfo(6503), { label: '英雄之证', group: 'bronze' });
  assert.deepEqual(materialInfo(6506, '龍の逆鱗'), { label: '龍の逆鱗', group: 'gold' });
  assert.equal(materialInfo(6201).group, 'secret');
  assert.equal(materialInfo(7101).group, 'piece');
  assert.equal(materialInfo(1000).group, 'special');
  assert.equal(materialInfo(123456789).label, '#123456789');
});

test('bond segments partition the full snapshot, including unknown ranks', () => {
  const levels = [15, 11, 12, 13, 14, 10, 9, 0, null];
  const groups = bondBuckets.map((key) => levels.filter((n) => bondBucket(n) === key));
  assert.deepEqual(groups, [[15], [11, 12, 13, 14], [10], [9, 0, null]]);
  assert.equal(groups.flat().length, levels.length);
});

test('portrait frames promote only grailed low rarities and prioritize grand', () => {
  const frame = (rarity: number, level: number, grail_count = 0, is_grand = false) =>
    portraitFrame({ rarity, level, grail_count, is_grand });
  assert.equal(frame(0, 65), 'black');
  for (const n of [1, 2]) {
    assert.equal(frame(n, 69, 1), 'bronze');
    assert.equal(frame(n, 70), 'bronze');
    assert.equal(frame(n, 70, 1), 'silver');
  }
  assert.equal(frame(3, 79, 1), 'silver');
  for (const n of [1, 2, 3]) assert.equal(frame(n, 80, 2), 'gold');
  for (const n of [4, 5]) assert.equal(frame(n, 90), 'gold');
  assert.equal(frame(3, 70), 'silver');
  for (const n of [0, 1, 2, 3, 4, 5]) {
    assert.equal(frame(n, 100), 'grail100');
    assert.equal(frame(n, 119, 20), 'grail100');
    assert.equal(frame(n, 120, 20), 'gilded');
  }
  assert.equal(frame(1, 60, 0, true), 'grand_100');
  assert.equal(frame(5, 100, 0, true), 'grand_100');
  assert.equal(frame(5, 119, 0, true), 'grand_100');
  assert.equal(frame(3, 120, 20, true), 'grand_120');
});

test('account grid pins only explicit grand cards before filtered results in stable class order', () => {
  const card = (id: number, cls: string, is_grand: boolean, atk?: number) => ({
    ...row(12, 15),
    id,
    collection_no: id,
    class: cls,
    is_grand,
    level: 120,
    atk,
  });
  const cards = [
    card(6, 'unknown', true),
    card(4, 'archer', true),
    card(7, 'rider', false),
    card(5, 'archer', false, 9200),
    card(3, 'saber', true),
    card(2, 'saber', false, 9200),
    card(1, 'rider', false, 10100),
  ];
  const grid = (asc: boolean, keys: string[], only = false) =>
    accountGridRows(
      cards,
      (x) => x,
      only,
      'atk',
      asc,
      (_, key) => !keys.length || keys.includes(key),
    ).map((x) => x.id);
  assert.deepEqual(grid(false, []), [3, 4, 6, 1, 2, 5, 7]);
  assert.deepEqual(grid(true, []), [3, 4, 6, 2, 5, 1, 7]);
  assert.deepEqual(grid(true, ['saber', 'archer']), [3, 4, 6, 2, 5]);
  assert.deepEqual(grid(false, ['caster']), [3, 4, 6]);
  assert.deepEqual(grid(true, [], true), [3, 4, 6]);
});
