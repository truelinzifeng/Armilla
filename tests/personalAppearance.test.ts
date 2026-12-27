import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'vite';
import type { AppSettings, MxuConfig } from '../src/types/config.ts';

const project = {
  interface_version: 2 as const,
  name: 'skin-test',
  controller: [],
  resource: [],
  task: [{ name: 'Run', entry: 'Entry' }],
};

const config = (settings: Partial<AppSettings> = {}): MxuConfig => ({
  version: '1.0',
  instances: [{ id: 'one', name: 'One', tasks: [] }],
  settings: {
    theme: 'light',
    accentColor: 'deepsea',
    language: 'en-US',
    ...settings,
  },
});

async function harness(desktop: boolean) {
  const data = new Map<string, string>();
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  };
  const window = Object.assign(new EventTarget(), {
    location: { protocol: 'http:', hostname: 'localhost', host: 'localhost' },
    localStorage: storage,
    matchMedia: () => ({ matches: false }),
  });
  const document = {
    documentElement: {
      classList: { toggle() {} },
      style: { setProperty() {} },
    },
  };
  for (const [key, value] of Object.entries({ window, document, localStorage: storage })) {
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  const root = fileURLToPath(new URL('..', import.meta.url));
  const server = await createServer({
    root,
    configFile: false,
    cacheDir: join(tmpdir(), `mxu-skin-tests-${process.pid}-${desktop ? 'desktop' : 'web'}`),
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false },
    resolve: { alias: { '@': join(root, 'src') } },
  });
  // Avoid starting the unrelated native file logger in this transport-independent store test.
  await server.ssrLoadModule('/src/utils/logger.ts');
  if (desktop) Object.assign(window, { __TAURI__: {} });
  const store: typeof import('../src/stores/appStore.ts') =
    await server.ssrLoadModule('/src/stores/appStore.ts');
  const appearance: typeof import('../src/services/appearanceStorage.ts') =
    await server.ssrLoadModule('/src/services/appearanceStorage.ts');
  store.useAppStore.setState({ projectInterface: project, dataPath: '.' });
  return {
    data,
    store,
    appearance,
    async close() {
      store.useAppStore.getState().setConfigPersistenceReady(false);
      store.flushSaveConfig();
      await server.close();
    },
  };
}

test('MaaFgo ignores legacy skin, background, accent and telemetry preferences', async () => {
  const h = await harness(true);
  try {
    const state = h.store.useAppStore.getState;
    state().setProjectInterface({ ...project, name: 'MaaFgo' });
    state().importConfig(config({ ...{ skinId: 'bb-dubai', backgroundImage: 'old.png' }, helpImproveSoftware: true }));
    assert.equal(Object.hasOwn(state(), 'skinId'), false);
    assert.equal(Object.hasOwn(state(), 'backgroundImage'), false);
    assert.equal(state().accentColor, 'deepsea');
    assert.equal(state().helpImproveSoftware, false);
  } finally {
    await h.close();
  }
});
