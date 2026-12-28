import { invoke } from '@tauri-apps/api/core';
import { useEffect, useSyncExternalStore } from 'react';
import type { AccountSnapshot } from '@/utils/accountLibrary';
import { isTauri } from '@/utils/paths';
import { open } from '@tauri-apps/plugin-dialog';
import { resetFaceProgress, type GameDataRegion } from './maafgoFarmingService';

export interface AccountTools {
  script: string | null;
  directory: string | null;
}
function accountTools(action: 'read' | 'script' | 'directory' | 'launch' | 'clear') {
  return invoke<AccountTools>('account_tools', { action });
}

type Action =
  | 'read'
  | 'clipboard'
  | 'file'
  | 'latest'
  | 'script'
  | 'directory'
  | 'launch'
  | 'clear';
type State = {
  tools: AccountTools | null;
  snapshot: AccountSnapshot | null;
  phase: 'idle' | 'reading' | 'importing' | 'choosing' | 'tools';
  stage: string;
  error: string;
  storageCode?: string;
  ready: boolean;
};
function createLibrary(region: GameDataRegion) {
  let state: State = {
    tools: null,
    snapshot: null,
    phase: 'idle',
    stage: '',
    error: '',
    ready: false,
  };
  const listeners = new Set<() => void>();
  let successTimer: ReturnType<typeof setTimeout> | undefined;
  function update(patch: Partial<State>) {
    state = { ...state, ...patch };
    listeners.forEach((fn) => fn());
  }
  function report(error: string) {
    if (state.phase === 'idle') update({ error, stage: '', storageCode: undefined });
  }
  async function loadTools() {
    const tools = state.tools;
    try {
      const paths = await accountTools('read');
      if (state.tools === tools) update({ tools: paths });
    } catch {
      if (!state.error) report('toolError');
    }
  }
  async function run(source: Action, path?: string) {
    const reading = source === 'read';
    if (state.phase !== 'idle' || (reading && state.ready)) return;
    const tool =
      source === 'script' || source === 'directory' || source === 'launch' || source === 'clear';
    const picking = source === 'file' && !path;
    const phase = tool ? 'tools' : reading ? 'reading' : picking ? 'choosing' : 'importing';
    const stage = tool
      ? 'busy'
      : reading
        ? 'reading'
        : picking
          ? 'pickFile'
          : source === 'clipboard'
            ? 'readingClipboard'
            : source === 'latest'
              ? 'readingLatest'
              : 'importing';
    clearTimeout(successTimer);
    update({ phase, stage, error: '', storageCode: undefined });
    try {
      if (tool) {
        const tools = await accountTools(source);
        update({ tools, stage: source === 'launch' ? 'started' : '' });
        return;
      }
      if (picking) {
        const chosen = await open({ multiple: false, directory: false });
        if (!chosen) {
          update({ stage: '' });
          return;
        }
        path = chosen;
        update({ phase: 'importing', stage: 'importing' });
      }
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
      if (!reading) resetFaceProgress(region);
      const snapshot = await invoke<AccountSnapshot | null>('account_library', {
        region,
        path,
        newest: source === 'latest',
        rawText,
      });
      if ((!snapshot && !reading) || (snapshot && snapshot.region !== region)) throw 'invalid';
      update({ snapshot, ready: true, stage: reading ? '' : 'success' });
      if (!reading) {
        successTimer = setTimeout(() => {
          if (state.stage === 'success') update({ stage: '' });
        }, 2500);
      }
    } catch (e) {
      const code = String(e);
      if (code.startsWith('storage')) {
        const safe =
          /^storage:(?:synced|base|mkdir|pointer|lock|write|sync|persist|read|tools)(?::[0-9]{1,10})?$/.test(
            code,
          );
        update({
          error: reading ? 'readError' : tool ? 'toolError' : 'storage',
          storageCode: safe ? code : 'storage',
          stage: '',
        });
        return;
      }
      const error = reading
        ? 'readError'
        : code === 'directory'
          ? 'badDirectory'
          : tool
            ? 'toolError'
            : code === 'region'
              ? 'wrongRegion'
              : code === 'empty'
                ? 'emptyDirectory'
                : ['clipboardDenied', 'clipboardEmpty', 'tooLarge', 'chooseDirectory'].includes(
                      code,
                    )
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
    perform: run,
    report,
    loadTools,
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
    perform: store.perform,
    report: store.report,
    loadTools: store.loadTools,
    snapshot: enabled ? state.snapshot : null,
    loading: state.phase !== 'idle',
    failed: state.error === 'readError',
  };
}
