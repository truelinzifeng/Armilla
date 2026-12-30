import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

import { createArmillaOrbitEngine } from '../src/components/maafgo/armillaOrbitEngine';
import { defaultHotkeySettings, defaultWindowSize } from '../src/types/config';
import { taskHotkeys } from '../src/utils/taskHotkeys';

test('Armilla reserves global F10 for stop even with legacy start bindings', () => {
  const stop = { event: 'mxu-stop-tasks', global: true };
  for (const globalEnabled of [true, false]) {
    const keys = taskHotkeys({ ...defaultHotkeySettings, globalEnabled }, true);
    assert.deepEqual(keys.get('F10'), stop);
    assert.equal(keys.get('F11')?.event, stop.event);
    assert.ok(![...keys.values()].some((binding) => binding.event === 'mxu-start-tasks'));
  }
  const custom = taskHotkeys({ startTasks: 'Ctrl+F10', stopTasks: 'F10' }, true);
  assert.deepEqual(custom.get('F10'), stop);
  assert.equal(custom.get('Ctrl+F10')?.event, 'mxu-start-tasks');
  assert.equal(taskHotkeys(defaultHotkeySettings, false).get('F10')?.event, 'mxu-start-tasks');
});

test('Armilla window restore defaults and Windows icon agree with Tauri', () => {
  const read = (file: string) => readFileSync(new URL('../' + file, import.meta.url));
  const config = JSON.parse(read('src-tauri/tauri.conf.json').toString());
  const win = config.app.windows[0];
  assert.equal(config.productName, 'Armilla');
  assert.equal(win.title, 'Armilla 穹仪');
  assert.equal(win.decorations, false);
  assert.deepEqual(defaultWindowSize, { width: 1140, height: 760 });
  assert.deepEqual([win.width, win.height], [defaultWindowSize.width, defaultWindowSize.height]);
  assert.deepEqual([win.minWidth, win.minHeight], [880, 620]);
  assert.deepEqual(read('assets/Armilla.ico'), read('src-tauri/icons/icon.ico'));
});

test('Orbit cancels hidden, inactive and reduced-motion frames and retires the field', (t) => {
  const visibility = Object.assign(new EventTarget(), { hidden: false });
  const motion = Object.assign(new EventTarget(), { matches: false });
  const pending = new Map<number, FrameRequestCallback>();
  let serial = 0;
  const mocks = {
    document: visibility,
    window: { matchMedia: () => motion },
    requestAnimationFrame: (cb: FrameRequestCallback) => {
      pending.set(++serial, cb);
      return serial;
    },
    cancelAnimationFrame: (id: number) => pending.delete(id),
  };
  for (const [key, value] of Object.entries(mocks)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else Reflect.deleteProperty(globalThis, key);
    });
    Object.defineProperty(globalThis, key, { value, configurable: true });
  }
  const frame = (time: number) => {
    assert.equal(pending.size, 1);
    const [[id, cb]] = pending;
    pending.delete(id);
    cb(time);
  };
  const host = () =>
    ({
      innerHTML: '',
      classList: { toggle() {}, add() {}, remove() {} },
    }) as unknown as HTMLElement;
  const core = host();
  const field = host();
  const engine = createArmillaOrbitEngine();
  engine.mount(core, field, host());
  engine.setRunning(true, true);
  assert.equal(pending.size, 1);
  visibility.hidden = true;
  visibility.dispatchEvent(new Event('visibilitychange'));
  assert.equal(pending.size, 0);
  engine.setActive(false);
  visibility.hidden = false;
  visibility.dispatchEvent(new Event('visibilitychange'));
  assert.equal(pending.size, 0);
  engine.setActive(true);
  assert.equal(pending.size, 1);
  engine.setActive(false);
  assert.equal(pending.size, 0);
  engine.setActive(true);
  motion.matches = true;
  motion.dispatchEvent(new Event('change'));
  assert.equal(pending.size, 0);
  motion.matches = false;
  motion.dispatchEvent(new Event('change'));
  engine.setRunning(false);
  const now = performance.now();
  frame(now + 100);
  const initial = field.innerHTML;
  frame(now + 300);
  assert.ok(field.innerHTML !== initial);
  const retiring = field.innerHTML;
  const previous = core.innerHTML;
  frame(now + 1100);
  assert.ok(core.innerHTML !== previous);
  assert.ok(field.innerHTML === retiring);
  engine.destroy();
  visibility.dispatchEvent(new Event('visibilitychange'));
  assert.equal(pending.size, 0);
});

test('embedded editor applies only light from its parent even with storage blocked', () => {
  const source = readFileSync(new URL('../src-tauri/src/commands/battle_editor.rs', import.meta.url), 'utf8');
  const body = source.match(/const BRIDGE_SCRIPT_BODY: &str = r#"([\s\S]*?)"#;/)?.[1];
  assert.ok(body);
  const parent = {};
  const writes: string[][] = [];
  let onMessage: (event: { source: object; data: object }) => void;
  runInNewContext(body, {
    window: {
      parent,
      addEventListener(type: string, listener: typeof onMessage) {
        if (type === 'message') onMessage = listener;
      },
    },
    document: {
      readyState: 'loading',
      addEventListener() {},
      documentElement: { setAttribute: (...args: string[]) => writes.push(args) },
    },
    localStorage: { setItem() { throw new Error('blocked'); } },
  });
  const data = { type: 'mxu-sync-theme', theme: 'light' };
  onMessage!({ source: {}, data });
  assert.equal(writes.length, 0);
  onMessage!({ source: parent, data });
  onMessage!({ source: parent, data: { ...data, theme: 'dark' } });
  assert.deepEqual(writes, [['data-theme', 'light']]);
});
