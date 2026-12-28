import { invoke } from '@tauri-apps/api/core';
import { useEffect, useSyncExternalStore } from 'react';
import type { AccountSnapshot } from '@/utils/accountLibrary';
import { isTauri } from '@/utils/paths';
import type { GameDataRegion } from './maafgoFarmingService';

export interface AccountTools {
  script: string | null;
  directory: string | null;
}
export function accountTools(action: 'read' | 'script' | 'directory' | 'launch' | 'clear') {
  return invoke<AccountTools>('account_tools', { action });
}

type State = {
  snapshot: AccountSnapshot | null;
  phase: 'idle' | 'reading' | 'importing';
  stage: string;
  error: string;
  ready: boolean;
};
function createLibrary(region: GameDataRegion) {
  let state: State = { snapshot: null, phase: 'idle', stage: '', error: '', ready: false };
  const listeners = new Set<() => void>();
  function update(patch: Partial<State>) {
    state = { ...state, ...patch };
    listeners.forEach((fn) => fn());
  }
  async function run(source: 'read' | 'clipboard' | 'file' | 'latest', path?: string) {
    const reading = source === 'read';
    if (state.phase !== 'idle' || (reading && state.ready)) return;
    update({
      phase: reading ? 'reading' : 'importing',
      error: '',
      stage: reading
        ? 'reading'
        : source === 'clipboard'
          ? 'readingClipboard'
          : source === 'latest'
            ? 'readingLatest'
            : 'importing',
    });
    try {
      let rawText: string | undefined;
      if (source === 'clipboard') {
        try {
          rawText = await navigator.clipboard.readText();
        } catch {
          throw 'clipboardDenied';
        }
        if (!rawText.trim()) throw 'clipboardEmpty';
        if (new TextEncoder().encode(rawText).length > 64 * 1024 * 1024) throw 'tooLarge';
        update({ stage: 'importing' });
      }
      const snapshot = await invoke<AccountSnapshot | null>('account_library', {
        region,
        path,
        newest: source === 'latest',
        rawText,
      });
      if ((!snapshot && !reading) || (snapshot && snapshot.region !== region)) throw 'invalid';
      update({ snapshot, ready: true, stage: reading ? '' : 'success' });
    } catch (e) {
      const code = String(e);
      const error = reading
        ? 'readError'
        : code === 'region'
          ? 'wrongRegion'
          : code === 'directory'
            ? 'badDirectory'
            : code === 'empty'
              ? 'emptyDirectory'
              : ['clipboardDenied', 'clipboardEmpty', 'tooLarge', 'timeout'].includes(code)
                ? code
                : 'invalid';
      update({ error, stage: '' });
    } finally {
      update({ phase: 'idle' });
    }
  }
  return {
    get: () => state,
    subscribe: (fn: () => void) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    read: () => run('read'),
    importFile: (path?: string) => run(path ? 'file' : 'latest', path),
    importClipboard: () => run('clipboard'),
  };
}
const libraries = { CN: createLibrary('CN'), JP: createLibrary('JP') };
export function useAccountLibrary(region: GameDataRegion, enabled = true) {
  const store = libraries[region];
  const state = useSyncExternalStore(store.subscribe, store.get);
  useEffect(() => {
    if (enabled && isTauri()) void store.read();
  }, [store, enabled]);
  return {
    ...state,
    snapshot: enabled ? state.snapshot : null,
    importFile: store.importFile,
    importClipboard: store.importClipboard,
    loading: state.phase !== 'idle',
    failed: state.error === 'readError',
  };
}
