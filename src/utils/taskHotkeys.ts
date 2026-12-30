import type { HotkeySettings } from '@/types/config';

export function taskHotkeys(settings: HotkeySettings, personal: boolean) {
  const start = settings.startTasks || 'F10';
  const stop = settings.stopTasks || 'F11';
  const global = Boolean(settings.globalEnabled);
  const keys = new Map<string, { event: 'mxu-start-tasks' | 'mxu-stop-tasks'; global: boolean }>();
  // Reserve bare F10 even when an older configuration still assigns it to Start.
  if (personal) keys.set('F10', { event: 'mxu-stop-tasks', global: true });
  if (!personal || start.toUpperCase() !== 'F10') {
    keys.set(start, { event: 'mxu-start-tasks', global });
  }
  if (stop !== start && (!personal || stop.toUpperCase() !== 'F10')) {
    keys.set(stop, { event: 'mxu-stop-tasks', global });
  }
  return keys;
}
