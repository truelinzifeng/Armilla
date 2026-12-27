import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { createServer, type ViteDevServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const storage = new Map<string, string>();
const pendingKey = 'mxu-pending-update';
const zipPath = '/fixture/cache/update.tgz';
const rawDiagnostic = 'RAW_GZIP_DIAGNOSTIC: checksum mismatch';
const operations: { command: string; args: Record<string, unknown> }[] = [];
let extractionFailure: unknown;
let server: ViteDevServer;
let service: typeof import('../src/services/updateService.ts');
let logging: typeof import('../src/utils/logger.ts');

before(async () => {
  Object.assign(globalThis, {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
    window: Object.assign(new EventTarget(), {
      location: new URL('http://localhost/'),
      __TAURI_INTERNALS__: {
        invoke: async (command: string, args: Record<string, unknown>) => {
          operations.push({ command, args });
          switch (command) {
            case 'validate_update_target':
            case 'cleanup_extract_dir':
            case 'move_file_to_old':
              return;
            case 'plugin:fs|exists':
              assert.equal(args.path, zipPath);
              return true;
            case 'plugin:path|dirname':
              assert.equal(args.path, zipPath);
              return '/fixture/cache';
            case 'extract_zip':
              throw extractionFailure;
            default:
              throw new Error(`Unexpected native operation: ${command}`);
          }
        },
      },
    }),
  });
  server = await createServer({
    root,
    configFile: false,
    cacheDir: join(root, '.cache', 'gzip-install-error-tests'),
    optimizeDeps: { noDiscovery: true, include: [] },
    resolve: { alias: { '@': join(root, 'src') } },
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
  });
  service = await server.ssrLoadModule('/src/services/updateService.ts');
  logging = await server.ssrLoadModule('/src/utils/logger.ts');
});

after(async () => {
  await server?.close();
});

beforeEach(() => {
  storage.clear();
  storage.set(pendingKey, 'pending update');
  operations.length = 0;
});

async function failedInstall() {
  let failure: unknown;
  await assert.rejects(
    service.installUpdate({ zipPath, targetDir: '/fixture/app', newVersion: '2.0.0' }),
    (error) => {
      failure = error;
      return error instanceof service.UpdateInstallError;
    },
  );
  assert.ok(failure instanceof service.UpdateInstallError);
  return failure;
}

for (const corrupt of [true, false]) {
  test(`gzip validation preserves diagnostics and handles package cleanup (corrupt=${corrupt})`, async (context) => {
    extractionFailure = { code: 'gzipValidationFailed', message: rawDiagnostic, corrupt };
    const logged: unknown[][] = [];
    context.mock.method(logging.loggers.app, 'error', (...args: unknown[]) => logged.push(args));
    const error = await failedInstall();
    assert.equal(error.code, corrupt ? 'packageCorrupt' : 'extractFailed');
    assert.equal(error.detailCode, 'gzipValidationFailed');
    assert.equal(error.detail, rawDiagnostic, 'original diagnostics remain available to logging');
    assert.ok(logged.some((args) => args.includes(extractionFailure)));

    const expectedCommands = [
      'validate_update_target',
      'plugin:fs|exists',
      'plugin:path|dirname',
      'cleanup_extract_dir',
      'extract_zip',
      'cleanup_extract_dir',
      ...(corrupt ? ['move_file_to_old'] : []),
    ];
    assert.deepEqual(
      operations.map(({ command }) => command),
      expectedCommands,
    );
    if (corrupt) {
      assert.deepEqual(operations.at(-1)?.args, { filePath: zipPath });
      assert.equal(storage.has(pendingKey), false);
    } else {
      assert.equal(storage.get(pendingKey), 'pending update');
      await failedInstall();
      assert.equal(operations.filter(({ command }) => command === 'extract_zip').length, 2);
      assert.ok(!operations.some(({ command }) => command === 'move_file_to_old'));
    }
  });
}

test('legacy payloads and unrecognized codes retain their original detail', async () => {
  for (const failure of [
    { message: 'legacy diagnostic', corrupt: false },
    { message: 'legacy diagnostic', corrupt: false, code: 'futureValidationFailed' },
    'legacy diagnostic',
    new Error('legacy diagnostic'),
  ]) {
    extractionFailure = failure;
    const error = await failedInstall();
    assert.equal(error.code, 'extractFailed');
    assert.equal(error.detailCode, undefined);
    assert.equal(error.detail, 'legacy diagnostic');
  }
});
