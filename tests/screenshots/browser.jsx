import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { ScreenshotPanel } from '@/components/ScreenshotPanel';
import { useAppStore } from '@/stores/appStore';
import { maaService } from '@/services/maaService';
import i18n from '@/i18n';

const id = 'panel-fixture';
const root = createRoot(document.getElementById('root'));
const render = (element) => flushSync(() => root.render(element));
const results = [];
const check = (name, actual) => results.push({ name, passed: Boolean(actual) });
const settle = (ms = 40) => new Promise((resolve) => setTimeout(resolve, ms));
const button = (key) =>
  [...document.querySelectorAll('button')].find((el) => el.title === i18n.t(key));
// Maps each unrevoked object URL to the label of the fixture frame it shows.
const liveUrls = new Map();
const createObjectURL = URL.createObjectURL.bind(URL);
const revokeObjectURL = URL.revokeObjectURL.bind(URL);
URL.createObjectURL = (blob) => {
  const url = createObjectURL(blob);
  liveUrls.set(url, blob.label);
  return url;
};
URL.revokeObjectURL = (url) => {
  liveUrls.delete(url);
  revokeObjectURL(url);
};
const screenshot = () =>
  liveUrls.get(document.querySelector('img[alt="Screenshot"]')?.getAttribute('src'));
const pixel = 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';
const pixelBytes = Uint8Array.from(atob(pixel.split(',')[1]), (c) => c.charCodeAt(0));
const frame = (label) => Object.assign(new Blob([pixelBytes], { type: 'image/gif' }), { label });
function deferred() {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { resolve, promise };
}

async function probe() {
  // The fixture blocks all network access, even if a new code path misses a mock.
  window.fetch = async () => {
    throw Error('Unexpected network access in screenshot fixture');
  };
  let oldFrame = deferred();
  const leases = new Map();
  let subscriptions = 0,
    reads = 0;
  let holdFrame = false,
    currentFrame = pixel,
    failReads = 0;
  Object.assign(maaService, {
    screenshotSubscribe: async (_instance, subscriber) => {
      subscriptions++;
      leases.set(subscriber, Date.now());
    },
    screenshotUnsubscribe: async (_instance, subscriber) => {
      leases.delete(subscriber);
    },
    getCachedImage: async () => {
      reads++;
      if (failReads > 0) {
        failReads--;
        throw Error('fixture read failure');
      }
      return holdFrame ? oldFrame.promise.then(frame) : frame(currentFrame);
    },
    isRunning: async () => false,
    onCallback: async () => () => {},
  });
  useAppStore.setState({
    activeInstanceId: id,
    projectInterface: {
      name: 'Fixture',
      controller: [{ name: 'adb', type: 'Adb' }],
      resource: [{ name: 'r' }],
      task: [{ name: 'task', entry: 'entry' }],
    },
    instances: [
      {
        id,
        name: 'Fixture',
        isRunning: true,
        selectedTasks: [{ id: 'task-1', enabled: true, taskName: 'task', optionValues: {} }],
      },
    ],
    instanceConnectionStatus: { [id]: 'Connected' },
    instanceResourceLoaded: { [id]: true },
    instanceTaskStatus: { [id]: 'Running' },
    screenshotFrameRate: '5',
  });
  const leaseIsLive = () => leases.size === 1 && Date.now() - [...leases.values()][0] < 30_000;
  useAppStore.setState({
    instanceResourceLoaded: { [id]: false },
    sidePanelExpanded: true,
    screenshotPanelExpanded: true,
    screenshotFrameRate: '0.033',
  });
  render(<ScreenshotPanel />);
  await settle();
  await settle(35_000);
  check('expanded screenshot panel renews beyond backend TTL', leaseIsLive());
  oldFrame = deferred();
  holdFrame = true;
  // The next capture is due in 25s at the slowest rate.
  await settle(26_000);
  useAppStore.getState().setInstanceConnectionStatus(id, 'Disconnected');
  await settle();
  holdFrame = false;
  currentFrame = pixel + '#panel-reconnected';
  useAppStore.getState().setInstanceConnectionStatus(id, 'Connected');
  await settle();
  check(
    'reconnected screenshot panel paints before the old capture returns',
    screenshot() === currentFrame,
  );
  const stalePanelFrame = oldFrame;
  oldFrame = deferred();
  holdFrame = true;
  stalePanelFrame.resolve(pixel + '#stale-panel');
  await settle();
  check('old capture cannot change a reconnected screenshot panel', screenshot() === currentFrame);
  holdFrame = false;
  oldFrame.resolve(currentFrame);
  // A tab switch must transfer the frame loop without waiting for the old 30s timer.
  const other = 'panel-fixture-other';
  currentFrame = pixel + '#panel-other';
  useAppStore.setState({
    activeInstanceId: other,
    instanceConnectionStatus: { [id]: 'Connected', [other]: 'Connected' },
    instanceScreenshotStreaming: { [id]: true, [other]: true },
  });
  await settle();
  check(
    'switching instances starts the selected screenshot panel immediately',
    screenshot() === currentFrame,
  );
  useAppStore.getState().setScreenshotPanelExpanded(false);
  await settle();
  const foldedCount = subscriptions;
  const foldedReads = reads;
  await settle(31_000);
  check(
    'folded screenshot panel releases its lease and stops renewing',
    leases.size === 0 && subscriptions === foldedCount,
  );
  check('folding prevents an old timer from reading another screenshot', reads === foldedReads);
  useAppStore.setState({
    screenshotFrameRate: '5',
    screenshotPanelExpanded: true,
  });
  await settle();
  button('screenshot.stopStream')?.click();
  await settle();
  const pausedReads = reads;
  await settle(11_000);
  check(
    'manual panel pause keeps the screenshot and suspends reads and subscription',
    leases.size === 0 &&
      reads === pausedReads &&
      screenshot() === currentFrame &&
      button('screenshot.startStream'),
  );
  failReads = 19;
  button('screenshot.startStream')?.click();
  await settle(4100);
  check(
    'a successful panel capture after 19 failures keeps streaming',
    failReads === 0 && button('screenshot.stopStream'),
  );
  failReads = 20;
  await settle(4200);
  check(
    '20 consecutive panel failures stop capture and release the lease',
    failReads === 0 && button('screenshot.startStream') && leases.size === 0,
  );
  // A pause belongs to its instance; another tab's active stream must survive.
  useAppStore.setState({ activeInstanceId: id });
  await settle();
  check('returning to a streaming tab resumes immediately', leaseIsLive());
  useAppStore.setState({ activeInstanceId: other });
  await settle();
  check(
    'switching to a paused tab preserves its pause',
    leases.size === 0 && button('screenshot.startStream'),
  );
  useAppStore.setState({ activeInstanceId: id });
  await settle();
  check("a paused tab does not clear another tab's streaming state", leaseIsLive());
  check(
    'the screenshot panel keeps only its displayed object URL',
    liveUrls.size === 1 && screenshot() === currentFrame,
  );
}

probe()
  .catch((error) => results.push({ name: String(error.stack || error), passed: false }))
  .finally(() => {
    root.unmount();
    document.getElementById('result').textContent = btoa(JSON.stringify(results));
  });
