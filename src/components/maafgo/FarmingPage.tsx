import '@/styles/armilla-farming.css';
import { t } from 'i18next';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { selectArmillaPage, useAppStore } from '@/stores/appStore';
import {
  applyFarmingEdits,
  ensureBackgroundGameDataRefresh,
  FARMING_OPT,
  FINALE_OPT,
  FINALE_TASK_NAME,
  findActiveFarmingTask,
  findFinaleTask,
  formatBondRotationSlots,
  isLocalSchemeFilename,
  listBattleSchemes,
  loadBattleCatalog,
  openScreencapDir,
  parseSchemeBondRotation,
  readFarmingState,
  readFinaleInventoryState,
  resolveGameDataRegion,
  supportsFinaleFullBoxRecovery,
  validateFarmingState,
  type AppleCaseName,
  type BattleDisplayCatalog,
  type BattleSchemeSummary,
  type FarmingRunMode,
  type FinalePointMode,
  type FinaleQuestOrder,
  type FinaleStartLocation,
  type UnifiedBondNineAction,
  type UnifiedBondTenPlusAction,
} from '@/services/maafgoFarmingService';
import {
  formatFarmingProgressDisplay,
  reorderVisible,
  rotationQueue,
} from '@/utils/farmingProgressTracker';
import type { OptionValue } from '@/types/interface';
import { ArmillaOrbit, ArmillaOrbitBackdrop, useArmillaOrbitRefs } from './ArmillaOrbit';
import { BattleEditorEmbed } from './BattleEditorEmbed';
import { BondCandidateAvatarGrid } from './BondRotationControls';
import { FarmingConfirmModal } from './FarmingConfirmModal';
import { FinaleConfigModal } from './FinaleConfigModal';
import { ApplePopoverPicker, TeamPreviewStrip, TeapotToggle } from './MaafgoFarmingControls';
import { SchemePaletteModal } from './SchemePaletteModal';
import { ServantPickerModal } from './ServantPickerModal';

const RECENT_SCHEMES_KEY = 'armilla_recent_schemes_v1';

function loadRecentSchemes(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_SCHEMES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveRecentSchemes(list: string[]) {
  try {
    localStorage.setItem(RECENT_SCHEMES_KEY, JSON.stringify(list.slice(0, 12)));
  } catch {
    // ignore storage errors
  }
}

function formatHms(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hh = String(Math.floor(s / 3600)).padStart(2, '0');
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function FarmingPage() {
  const instance = useAppStore((s) => s.getActiveInstance());
  const projectInterface = useAppStore((s) => s.projectInterface);
  const selectedResource = useAppStore((s) => s.selectedResource);
  const setTaskOptionValue = useAppStore((s) => s.setTaskOptionValue);
  const addTaskToInstance = useAppStore((s) => s.addTaskToInstance);
  const farmingConfirmOpen = useAppStore((s) => s.farmingConfirmOpen);
  const setFarmingConfirmOpen = useAppStore((s) => s.setFarmingConfirmOpen);
  const setBattleEditorDirty = useAppStore((s) => s.setBattleEditorDirty);
  const armillaPage = useAppStore(selectArmillaPage);
  const farmingRunning = useAppStore(
    (s) =>
      !s.runningFeaturePage ||
      s.runningFeaturePage === 'farming' ||
      s.runningFeatureKey === FINALE_TASK_NAME,
  );
  const farmingProgress = useAppStore((s) => s.farmingProgress);
  const farmingMode = useAppStore((s) => s.farmingMode);
  const setFarmingMode = useAppStore((s) => s.setFarmingMode);
  const finaleQuestOrderConfirmed = useAppStore((s) => s.finaleQuestOrderConfirmed);
  const setFinaleQuestOrderConfirmed = useAppStore((s) => s.setFinaleQuestOrderConfirmed);
  const setFinaleSell5Confirmed = useAppStore((s) => s.setFinaleSell5Confirmed);
  const finaleSell5Confirmed = useAppStore((s) => s.finaleSell5Confirmed);
  const finaleStartLocation = useAppStore((s) => s.finaleStartLocation);
  const setFinaleStartLocation = useAppStore((s) => s.setFinaleStartLocation);

  const { fieldRef, waveRef } = useArmillaOrbitRefs();

  const [schemes, setSchemes] = useState<BattleSchemeSummary[]>([]);
  const [loadingSchemes, setLoadingSchemes] = useState(false);
  const [recentSchemes, setRecentSchemes] = useState<string[]>(() => loadRecentSchemes());
  const [schemePaletteOpen, setSchemePaletteOpen] = useState(false);
  const [finaleModalOpen, setFinaleModalOpen] = useState(false);
  const [editingTarget, setEditingTarget] = useState<{
    filename: string;
    displayName?: string;
    tab?: 'team' | 'turns' | 'save';
    returnToConfirm?: boolean;
  } | null>(null);
  const [bondPickerOpen, setBondPickerOpen] = useState(false);
  const [openingScreencapDir, setOpeningScreencapDir] = useState(false);
  const [catalog, setCatalog] = useState<BattleDisplayCatalog | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [linkedSlot, setLinkedSlot] = useState<number | null>(null);

  const lastTenPlusActionRef = useRef<Exclude<UnifiedBondTenPlusAction, 'none'>>('stop');
  const lastNineActionRef = useRef<Exclude<UnifiedBondNineAction, 'off'>>('rotate');

  const hasFinaleTaskDef = Boolean(projectInterface?.task.some((item) => item.name === FINALE_TASK_NAME));
  const effectiveMode: FarmingRunMode =
    farmingMode === 'finale' && hasFinaleTaskDef ? 'finale' : 'normal';
  const farmingTask = findActiveFarmingTask(instance, effectiveMode);

  useEffect(() => {
    if (!instance || instance.isRunning || !farmingTask) return;
    const old = readFarmingState(farmingTask);
    if (old.formationMode === '自动' && old.useScheme && isLocalSchemeFilename(old.schemeSource)) {
      setTaskOptionValue(instance.id, farmingTask.id, FARMING_OPT.FORMATION_MODE, {
        type: 'select',
        caseName: '手动',
      });
      toast.info(t('farmingDesk.manual'), { id: 'manual-formation' });
    }
  }, [instance, farmingTask, setTaskOptionValue]);

  const preState = useMemo(() => readFarmingState(farmingTask), [farmingTask]);
  const matchedScheme = useMemo(
    () =>
      preState.useScheme
        ? (schemes.find((s) => s.filename === preState.schemeSource.trim()) ?? null)
        : null,
    [preState.useScheme, schemes, preState.schemeSource],
  );
  const schemeBondRot = useMemo(() => parseSchemeBondRotation(matchedScheme), [matchedScheme]);
  const state = useMemo(
    () => readFarmingState(farmingTask, schemeBondRot),
    [farmingTask, schemeBondRot],
  );

  if (state.bondPolicy.tenPlusAction !== 'none') {
    lastTenPlusActionRef.current = state.bondPolicy.tenPlusAction;
  }
  if (state.bondPolicy.nineAction !== 'off') {
    lastNineActionRef.current = state.bondPolicy.nineAction;
  }

  const finaleState = useMemo(
    () =>
      effectiveMode === 'finale'
        ? readFinaleInventoryState(
            farmingTask,
            finaleQuestOrderConfirmed,
            finaleSell5Confirmed,
            finaleStartLocation,
            projectInterface,
          )
        : undefined,
    [
      effectiveMode,
      farmingTask,
      finaleQuestOrderConfirmed,
      finaleSell5Confirmed,
      finaleStartLocation,
      projectInterface,
    ],
  );

  const supportsFinaleInventory = useMemo(
    () => supportsFinaleFullBoxRecovery(projectInterface),
    [projectInterface],
  );

  const loadSchemesStrict = useCallback(async () => {
    setLoadingSchemes(true);
    try {
      const list = await listBattleSchemes();
      setSchemes(list);
      return list;
    } finally {
      setLoadingSchemes(false);
    }
  }, []);

  const loadSchemes = useCallback(async () => {
    try {
      return await loadSchemesStrict();
    } catch {
      return [];
    }
  }, [loadSchemesStrict]);

  const currentResourceName =
    (instance ? selectedResource[instance.id] : undefined) ||
    instance?.resourceName ||
    projectInterface?.resource[0]?.name ||
    '';
  const editorRegion = resolveGameDataRegion(currentResourceName);

  const fetchCatalog = useCallback(
    async (force = false) => {
      setCatalogLoading(true);
      setCatalogError(null);
      try {
        const res = await loadBattleCatalog(editorRegion, force);
        setCatalog(res);
        if (!res || (!res.loaded && Object.keys(res.servants).length === 0)) {
          setCatalogError('未能加载本地从者资料，请点击重试或检查运行目录资源。');
        }
      } catch (err) {
        setCatalogError(err instanceof Error ? err.message : '加载从者资料失败，请重试。');
      } finally {
        setCatalogLoading(false);
      }
    },
    [editorRegion],
  );

  useEffect(() => {
    void loadSchemes();
    void fetchCatalog(false);
    ensureBackgroundGameDataRefresh(editorRegion);
  }, [loadSchemes, fetchCatalog, editorRegion]);

  const duplicateNames = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of schemes) {
      counts.set(s.displayName, (counts.get(s.displayName) ?? 0) + 1);
    }
    return new Set(
      Array.from(counts.entries())
        .filter(([, count]) => count > 1)
        .map(([name]) => name),
    );
  }, [schemes]);

  // 精选 Top 4 常用本地方案（当前选中始终排在可见位）
  const quickSchemes = useMemo(() => {
    const byFile = new Map(schemes.map((s) => [s.filename, s]));
    const picked: BattleSchemeSummary[] = [];
    const seen = new Set<string>();
    const add = (s: BattleSchemeSummary | undefined | null) => {
      if (!s || seen.has(s.filename) || picked.length >= 4) return;
      seen.add(s.filename);
      picked.push(s);
    };
    if (matchedScheme) add(matchedScheme);
    for (const fn of recentSchemes) add(byFile.get(fn));
    for (const s of schemes) add(s);
    return picked;
  }, [schemes, recentSchemes, matchedScheme]);

  const isRunning = Boolean(instance?.isRunning);
  const isThisRunning = isRunning && farmingRunning;
  const isPageActive = armillaPage === 'farming' && !editingTarget;

  // 运行态实时计时器（HH:MM:SS）
  const runStartMsRef = useRef<number | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!isThisRunning) {
      runStartMsRef.current = null;
      setElapsedSec(0);
      return;
    }
    if (runStartMsRef.current === null) {
      runStartMsRef.current = Date.now();
    }
    const tick = () => {
      if (runStartMsRef.current !== null) {
        setElapsedSec(Math.floor((Date.now() - runStartMsRef.current) / 1000));
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [isThisRunning]);

  if (!instance || !farmingTask) {
    return (
      <section className="page" data-armilla-scope="farming" data-testid="farming-page">
        <div className="page-scroll">
          <div className="page-container">
            <div className="card card-pad" style={{ textAlign: 'center', color: 'var(--text-secondary)' }}>
              当前配置缺少「芥雏子学姐连续代打」核心任务，请重新加载配置。
            </div>
          </div>
        </div>
      </section>
    );
  }

  const write = (edits: Record<string, OptionValue>) => {
    const store = useAppStore.getState();
    const live = store.getActiveInstance();
    if (!live || live.id !== instance.id || live.isRunning) return;
    const tasks = applyFarmingEdits(
      live.selectedTasks,
      farmingTask.id,
      edits,
      projectInterface?.option ?? {},
    );
    store.updateInstance(live.id, {
      selectedTasks: tasks.map((task) =>
        task.id === farmingTask.id ? { ...task, enabled: true } : task,
      ),
    });
  };

  const setSwitch = (key: string, value: boolean) => write({ [key]: { type: 'switch', value } });
  const setSelect = (key: string, caseName: string) =>
    write({ [key]: { type: 'select', caseName } });
  const setInput = (key: string, field: string, value: string) =>
    write({ [key]: { type: 'input', values: { [field]: value } } });

  const rememberScheme = (filename: string) => {
    setRecentSchemes((prev) => {
      const next = [filename, ...prev.filter((x) => x !== filename)].slice(0, 12);
      saveRecentSchemes(next);
      return next;
    });
  };

  const handleSelectScheme = (filename: string) => {
    rememberScheme(filename);
    write({
      [FARMING_OPT.USE_CHALDEA]: { type: 'switch', value: true },
      [FARMING_OPT.FORMATION_MODE]: { type: 'select', caseName: '手动' },
      [FARMING_OPT.CHALDEA_SOURCE]: { type: 'input', values: { chaldea_import_source: filename } },
    });
  };

  const handleSetApple = (apple: AppleCaseName) =>
    write({
      [FARMING_OPT.APPLE]: { type: 'select', caseName: apple },
      [FARMING_OPT.APPLE_FALLBACK]: { type: 'switch', value: false },
    });

  const handleSetTeapot = (on: boolean) => setSelect(FARMING_OPT.TEAPOT, on ? 'Yes' : 'No');

  const handleEditorSaved = async (info: { filename: string; hash: string; isCreate: boolean }) => {
    const updated = await loadSchemes();
    handleSelectScheme(info.filename);
    const matched = updated.find((s) => s.filename === info.filename);
    if (editingTarget) {
      setEditingTarget({
        ...editingTarget,
        filename: info.filename,
        displayName: matched?.displayName ?? info.filename,
      });
    }
    toast.success(
      info.isCreate
        ? `已另存为「${matched?.displayName ?? info.filename}」`
        : `方案「${matched?.displayName ?? info.filename}」已更新`,
    );
  };

  const handleCloseEditor = () => {
    const shouldReopenConfirm = Boolean(editingTarget?.returnToConfirm);
    setBattleEditorDirty(false);
    setEditingTarget(null);
    void loadSchemes().then(() => {
      if (shouldReopenConfirm) {
        setFarmingConfirmOpen(true);
      }
    });
  };

  const handleStopRunning = () => {
    document.dispatchEvent(new CustomEvent('mxu-stop-tasks', { detail: { source: 'button' } }));
  };

  const handleSwitchFarmingMode = (nextMode: FarmingRunMode) => {
    if (isRunning || nextMode === effectiveMode) return;
    if (nextMode === 'finale') {
      if (!hasFinaleTaskDef) {
        toast.error('当前资源包未包含「终章」任务定义');
        return;
      }
      let finaleTask = findFinaleTask(instance);
      if (!finaleTask) {
        const finaleDef = projectInterface?.task.find((item) => item.name === FINALE_TASK_NAME);
        if (finaleDef) {
          addTaskToInstance(instance.id, finaleDef);
        }
        finaleTask = findFinaleTask(useAppStore.getState().getActiveInstance());
      }
      if (finaleTask) {
        setTaskOptionValue(instance.id, finaleTask.id, FINALE_OPT.BATTLE_MODE, {
          type: 'select',
          caseName: 'native',
        });
      }
    }
    setFarmingMode(nextMode);
  };

  const handleToggleFinaleFullBoxSell = (enabled: boolean) => {
    if (!farmingTask || effectiveMode !== 'finale') return;
    setSelect(FINALE_OPT.BATTLE_MODE, 'native');
    setSelect(FINALE_OPT.INVENTORY_FULL, enabled ? 'sell' : 'off');
    if (enabled && !(FINALE_OPT.QP_FULL in (farmingTask.optionValues ?? {}))) {
      setSwitch(FINALE_OPT.QP_FULL, false);
    }
  };

  const handleToggleFinaleStar = (star: 3 | 4 | 5) => {
    if (!finaleState) return;
    if (star === 3) {
      setSwitch(FINALE_OPT.SELL_3, !finaleState.sell3);
    } else if (star === 4) {
      setSwitch(FINALE_OPT.SELL_4, !finaleState.sell4);
    } else {
      const nextVal = !finaleState.sell5;
      setSwitch(FINALE_OPT.SELL_5, nextVal);
      setFinaleSell5Confirmed(true);
    }
  };

  const handleStartClick = () => {
    if (isRunning) {
      handleStopRunning();
      return;
    }
    const validationErr = validateFarmingState(state, schemes, {
      mode: effectiveMode,
      finaleState,
      supportsFinaleInventory,
    });
    if (validationErr) {
      toast.error(validationErr);
      if (effectiveMode === 'finale') {
        setFinaleModalOpen(true);
      }
      return;
    }
    setFarmingConfirmOpen(true);
  };

  const sameMode =
    !farmingProgress.supplies?.taskName ||
    farmingProgress.supplies.taskName === farmingTask.taskName;
  const tracking = isThisRunning && !!farmingProgress.runId && !farmingProgress.ended;
  const supplies = (tracking && farmingProgress.supplies) || state;

  const configuredTotal = Number.parseInt(state.battleCount.trim(), 10);
  const progressDisplay = formatFarmingProgressDisplay(
    farmingProgress,
    Number.isFinite(configuredTotal) && configuredTotal >= 1 ? configuredTotal : 1,
    tracking,
  );
  const progressPct =
    progressDisplay.totalCount > 0
      ? Math.min(100, Math.round(((farmingProgress.completedCount ?? 0) / progressDisplay.totalCount) * 100))
      : 0;

  const samePlan = sameMode && farmingProgress.supplies?.schemeSource === state.schemeSource;
  const runPolicy = samePlan ? farmingProgress.supplies?.bondPolicy : undefined;
  const bondPolicy = (tracking && runPolicy) || state.bondPolicy;
  const rotation = samePlan ? farmingProgress.rotation : undefined;
  const queue = rotationQueue(bondPolicy.effectiveCandidateIds, rotation);

  const readLiveBondPolicy = () => {
    const liveInst = useAppStore.getState().getActiveInstance();
    const liveTask = findActiveFarmingTask(liveInst, effectiveMode);
    return readFarmingState(liveTask, schemeBondRot && { ...schemeBondRot, ownSlots: undefined })
      .bondPolicy;
  };

  // T8：出站 tenPlusLevels 恒为 []
  const syncLegacyBondSwitches = (
    nextTenAction: UnifiedBondTenPlusAction,
    nextTenSlots: number[],
    nextNineAction: UnifiedBondNineAction,
    nextNineSlots: number[],
    nextRotSource: 'inherit' | 'custom',
  ) => {
    const edits: Record<string, OptionValue> = {};
    const putSelect = (key: string, caseName: string) =>
      (edits[key] = { type: 'select', caseName });
    const putInput = (key: string, field: string, value: string) =>
      (edits[key] = { type: 'input', values: { [field]: value } });
    const putSwitch = (key: string, value: boolean) => (edits[key] = { type: 'switch', value });
    const putCheckbox = (key: string, caseNames: string[]) =>
      (edits[key] = { type: 'checkbox', caseNames });

    putSelect(FARMING_OPT.BOND_TEN_PLUS_ACTION, nextTenAction);
    putCheckbox(
      FARMING_OPT.BOND_TEN_PLUS_SLOTS,
      nextTenSlots.map((n) => `slot${n}`),
    );
    putInput(FARMING_OPT.BOND_TEN_PLUS_LEVELS, 'ten_plus_levels', '');
    putSelect(FARMING_OPT.BOND_NINE_ACTION, nextNineAction);
    putCheckbox(
      FARMING_OPT.BOND_NINE_UNIFIED_SLOTS,
      nextNineSlots.map((n) => `slot${n}`),
    );

    putSwitch(FARMING_OPT.BOND_FLAME, nextTenAction === 'flame');
    if (nextTenAction === 'flame') {
      putCheckbox(
        FARMING_OPT.BOND_FLAME_SLOTS,
        nextTenSlots.map((n) => `slot${n}`),
      );
    }
    putSwitch(FARMING_OPT.BOND_MAX_STOP, nextTenAction === 'stop');
    if (nextTenAction === 'stop') {
      putCheckbox(
        FARMING_OPT.BOND_MAX_SLOTS,
        nextTenSlots.map((n) => `slot${n}`),
      );
    }
    putSwitch(FARMING_OPT.BOND_NINE_STOP, nextNineAction === 'stop');
    if (nextNineAction === 'stop') {
      putCheckbox(
        FARMING_OPT.BOND_NINE_SLOTS,
        nextNineSlots.map((n) => `slot${n}`),
      );
    }

    const needsRot = nextTenAction === 'rotate' || nextNineAction === 'rotate';
    if (!needsRot) {
      putSelect(FARMING_OPT.BOND_ROTATION, 'off');
      putCheckbox(FARMING_OPT.BOND_ROTATION_TRIGGERS, []);
      putInput(FARMING_OPT.BOND_ROTATION_LEVELS, 'bond_rotation_levels', '');
    } else {
      putSelect(FARMING_OPT.BOND_ROTATION, nextRotSource);
      const triggers: string[] = [];
      if (nextTenAction === 'rotate') triggers.push('max');
      if (nextNineAction === 'rotate') triggers.push('nine');
      const levels: number[] = nextNineAction === 'rotate' ? [9] : [];
      const rotSlots = nextTenAction === 'rotate' ? nextTenSlots : nextNineSlots;
      putCheckbox(FARMING_OPT.BOND_ROTATION_TRIGGERS, triggers);
      putInput(FARMING_OPT.BOND_ROTATION_LEVELS, 'bond_rotation_levels', levels.join(','));
      putCheckbox(
        FARMING_OPT.BOND_ROTATION_SLOTS,
        rotSlots.map((n) => `slot${n}`),
      );
    }
    if (nextTenAction === 'rotate') {
      putCheckbox(
        FARMING_OPT.BOND_FRONT_TEN,
        nextTenSlots.filter((n) => n <= 3).map((n) => 'slot' + n),
      );
    }
    if (nextNineAction === 'rotate') {
      putCheckbox(
        FARMING_OPT.BOND_FRONT_NINE,
        nextNineSlots.filter((n) => n <= 3).map((n) => 'slot' + n),
      );
    }
    write(edits);
  };

  const handleSelectTenPlusAction = (nextAction: UnifiedBondTenPlusAction) => {
    const live = readLiveBondPolicy();
    let nextSlots = live.tenPlusSlots;
    if (nextAction === 'stop' && nextSlots.length === 0) {
      nextSlots = [1, 2, 3, 4, 5, 6];
    } else if (nextAction === 'rotate') {
      if (live.tenPlusAction !== 'rotate') {
        const back = nextSlots.filter((n) => n > 3);
        nextSlots = back.length ? back : [4, 5, 6];
      }
    } else if (nextAction === 'flame') {
      nextSlots = state.bondFlameSlots
        .map((s) => Number(s.replace(/^slot/, '')))
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= 6);
    }
    const nextRotSource =
      nextAction === 'rotate' && !schemeBondRot?.enabled ? 'custom' : live.rotationSource;
    syncLegacyBondSwitches(nextAction, nextSlots, live.nineAction, live.nineSlots, nextRotSource);
  };

  const handleToggleTenPlusSwitch = () => {
    if (bondPolicy.tenPlusAction === 'none' || bondPolicy.hasLegacyConflict) {
      handleSelectTenPlusAction(lastTenPlusActionRef.current);
    } else {
      handleSelectTenPlusAction('none');
    }
  };

  const handleToggleTenPlusSlot = (slotNum: number) => {
    const live = readLiveBondPolicy();
    if (
      live.tenPlusAction === 'rotate' &&
      slotNum <= 3 &&
      !live.tenPlusSlots.includes(slotNum) &&
      !localStorage.getItem('star-front-swap-notice')
    ) {
      toast.info(t('farmingDesk.front'));
      localStorage.setItem('star-front-swap-notice', '1');
    }
    const nextSlots = live.tenPlusSlots.includes(slotNum)
      ? live.tenPlusSlots.filter((x) => x !== slotNum)
      : [...live.tenPlusSlots, slotNum].sort((a, b) => a - b);
    syncLegacyBondSwitches(
      live.tenPlusAction,
      nextSlots,
      live.nineAction,
      live.nineSlots,
      live.rotationSource,
    );
  };

  const handleSelectNineAction = (nextAction: UnifiedBondNineAction) => {
    const live = readLiveBondPolicy();
    let nextSlots = live.nineSlots;
    if (nextAction === 'rotate') {
      if (live.nineAction !== 'rotate') {
        const back = nextSlots.filter((n) => n > 3);
        nextSlots = back.length ? back : [4, 5, 6];
      }
    } else if (nextAction === 'stop' && nextSlots.length === 0) {
      nextSlots = [1, 2, 3, 4, 5, 6];
    }
    const nextRotSource =
      nextAction === 'rotate' && !schemeBondRot?.enabled ? 'custom' : live.rotationSource;
    syncLegacyBondSwitches(
      live.tenPlusAction,
      live.tenPlusSlots,
      nextAction,
      nextSlots,
      nextRotSource,
    );
  };

  const handleToggleNineSwitch = () => {
    if (bondPolicy.nineAction === 'off') {
      handleSelectNineAction(lastNineActionRef.current);
    } else {
      handleSelectNineAction('off');
    }
  };

  const handleToggleNineSlot = (slotNum: number) => {
    const live = readLiveBondPolicy();
    if (
      live.nineAction === 'rotate' &&
      slotNum <= 3 &&
      !live.nineSlots.includes(slotNum) &&
      !localStorage.getItem('star-front-swap-notice')
    ) {
      toast.info(t('farmingDesk.front'));
      localStorage.setItem('star-front-swap-notice', '1');
    }
    const nextSlots = live.nineSlots.includes(slotNum)
      ? live.nineSlots.filter((x) => x !== slotNum)
      : [...live.nineSlots, slotNum].sort((a, b) => a - b);
    syncLegacyBondSwitches(
      live.tenPlusAction,
      live.tenPlusSlots,
      live.nineAction,
      nextSlots,
      live.rotationSource,
    );
  };

  const handleSetRotationSource = (nextSource: 'inherit' | 'custom') => {
    const live = readLiveBondPolicy();
    syncLegacyBondSwitches(
      live.tenPlusAction,
      live.tenPlusSlots,
      live.nineAction,
      live.nineSlots,
      nextSource,
    );
  };

  const writeBondRotationCandidates = (ids: number[]) => {
    const clean = Array.from(new Set(ids.filter((n) => Number.isInteger(n) && n > 0)));
    write({
      [FARMING_OPT.BOND_ROTATION_SOURCE]: { type: 'select', caseName: 'manual' },
      [FARMING_OPT.BOND_ROTATION_CANDIDATES]: {
        type: 'input',
        values: { servant_ids: clean.join(',') },
      },
      [FARMING_OPT.BOND_ROTATION_EXTRA]: {
        type: 'input',
        values: { bond_rotation_extra: clean.slice(3).join(',') },
      },
      [FARMING_OPT.BOND_ROTATION_CAND_1]: { type: 'select', caseName: 'none' },
      [FARMING_OPT.BOND_ROTATION_CAND_2]: { type: 'select', caseName: 'none' },
      [FARMING_OPT.BOND_ROTATION_CAND_3]: { type: 'select', caseName: 'none' },
    });
  };

  const handleCopySchemeBondRotToCustom = () => {
    const live = readLiveBondPolicy();
    if (schemeBondRot && schemeBondRot.servantIds.length > 0) {
      writeBondRotationCandidates(schemeBondRot.servantIds);
      toast.success('已复制方案备选名单到「自定义名单」（不修改原编队文件）');
    }
    syncLegacyBondSwitches(
      live.tenPlusAction,
      live.tenPlusSlots,
      live.nineAction,
      live.nineSlots,
      'custom',
    );
  };

  const handleOpenScreencapDir = async () => {
    if (openingScreencapDir) return;
    setOpeningScreencapDir(true);
    try {
      await openScreencapDir();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(`无法打开截图文件夹：${msg}`);
    } finally {
      setOpeningScreencapDir(false);
    }
  };

  const openMatchedSchemeInEditor = (scheme: BattleSchemeSummary) => {
    const label = duplicateNames.has(scheme.displayName)
      ? `${scheme.displayName} (${scheme.filename})`
      : scheme.displayName;
    setEditingTarget({ filename: scheme.filename, displayName: label, tab: 'team' });
  };

  const renderSlotLine = (ten: boolean) => {
    const activeSlots = ten ? bondPolicy.tenPlusSlots : bondPolicy.nineSlots;
    const isFlame = ten && bondPolicy.tenPlusAction === 'flame';

    const renderBtn = (n: number) => {
      const slot = matchedScheme?.slots?.[n - 1];
      const isSupport = Boolean(slot?.isSupport);
      const isEmpty = Boolean(slot && !slot.svtId && !slot.isSupport);
      const disabledReason = isSupport ? '助战' : isEmpty ? '空位' : '';
      const active = !disabledReason && activeSlots.includes(n);
      const isLinked = linkedSlot === n;

      return (
        <button
          key={n}
          type="button"
          data-testid={`bond-${ten ? 'ten' : 'nine'}-slot-${n}`}
          data-active={active}
          disabled={isRunning || Boolean(disabledReason)}
          title={disabledReason || `${n} 号位`}
          onMouseEnter={() => !disabledReason && setLinkedSlot(n)}
          onMouseLeave={() => setLinkedSlot(null)}
          onClick={() => (ten ? handleToggleTenPlusSlot(n) : handleToggleNineSlot(n))}
          className={`slot-btn${active ? ' active' : ''}${isLinked ? ' linked' : ''}`}
        >
          {disabledReason || String(n)}
        </button>
      );
    };

    return (
      <div className={`slot-line-6${isFlame ? ' armilla-slots--flame is-flame' : ''}`}>
        {renderBtn(1)}
        {renderBtn(2)}
        {renderBtn(3)}
        <span className="slot-line-6__gap" aria-hidden="true" />
        {renderBtn(4)}
        {renderBtn(5)}
        {renderBtn(6)}
      </div>
    );
  };

  // 层二：独立 Chaldea 编队编辑器
  if (editingTarget) {
    return (
      <section className="page" data-armilla-scope="farming" data-testid="farming-page">
        <BattleEditorEmbed
          targetFilename={editingTarget.filename}
          targetDisplayName={editingTarget.displayName}
          initialTab={editingTarget.tab}
          isRunning={isRunning}
          onStopRunning={handleStopRunning}
          region={editorRegion}
          onSaved={(info) => void handleEditorSaved(info)}
          onClose={handleCloseEditor}
        />
      </section>
    );
  }

  const tenPlusEnabled = bondPolicy.tenPlusAction !== 'none' && !bondPolicy.hasLegacyConflict;
  const nineEnabled = bondPolicy.nineAction !== 'off';
  const rotationActive =
    bondPolicy.tenPlusAction === 'rotate' || bondPolicy.nineAction === 'rotate';

  return (
    <>
      <section
        className={`page${isThisRunning ? ' is-running' : ''}`}
        data-armilla-scope="farming"
        data-testid="farming-page"
      >
        <div className="page-scroll">
          <div className="page-container page-container--wide">
            {/* 底层极淡星盘基准线 + 开机 3 环脉冲波 + 4 层全画布展翼外轨（z-index: 0） */}
            <ArmillaOrbitBackdrop fieldRef={fieldRef} waveRef={waveRef} />

            <div className="farm-astrolabe">
              {/* ==================== 左翼：本地方案 + 6 人 1:1 头像框 + 备选换上场 ==================== */}
              <div className="farm-wing">
                <div className="scheme-hub" data-testid="active-scheme-card">
                  <div className="scheme-hub__picker">
                    <div className="scheme-toolbar">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span className="card-title">本地方案</span>
                        <span className="badge">{schemes.length}</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                        {matchedScheme && !matchedScheme.parseError && (
                          <button
                            type="button"
                            data-testid="edit-selected-scheme-btn"
                            className="btn btn--sm"
                            onClick={() => openMatchedSchemeInEditor(matchedScheme)}
                          >
                            <span data-testid={`scheme-edit-${matchedScheme.filename}`}>编辑</span>
                          </button>
                        )}
                        <button
                          type="button"
                          data-testid="new-scheme-btn"
                          className="btn btn--sm btn--ghost"
                          style={{ padding: '0 7px' }}
                          title="新建方案"
                          onClick={() =>
                            setEditingTarget({ filename: '__new__', displayName: '新建编队方案' })
                          }
                        >
                          ＋
                        </button>
                      </div>
                    </div>

                    <div className="scheme-quick-bar">
                      <div className="scheme-quick-list">
                        {quickSchemes.length === 0 ? (
                          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            暂无本地方案
                          </span>
                        ) : (
                          quickSchemes.map((scheme) => {
                            const active =
                              state.useScheme && state.schemeSource.trim() === scheme.filename;
                            const label = duplicateNames.has(scheme.displayName)
                              ? `${scheme.displayName} (${scheme.filename})`
                              : scheme.displayName;
                            return (
                              <button
                                key={scheme.filename}
                                type="button"
                                data-testid={`scheme-quick-${scheme.filename}`}
                                data-selected={active ? 'true' : 'false'}
                                disabled={isRunning}
                                title={label}
                                onClick={() => handleSelectScheme(scheme.filename)}
                                className={`scheme-chip${active ? ' active' : ''}`}
                              >
                                <span data-testid={active ? 'active-scheme-title' : undefined}>
                                  {scheme.displayName}
                                </span>
                              </button>
                            );
                          })
                        )}
                      </div>
                      <button
                        type="button"
                        data-testid="scheme-palette-open-btn"
                        className="scheme-more-btn"
                        title="搜索并切换全部方案"
                        onClick={() => setSchemePaletteOpen(true)}
                      >
                        <svg viewBox="0 0 16 16" aria-hidden="true">
                          <circle cx="7" cy="7" r="4.8" />
                          <path d="M11 11l3.2 3.2" />
                        </svg>
                        <span>全部</span>
                      </button>
                    </div>
                  </div>

                  {/* 层一 6 人 1:1 正方形头像框（T7 统一标 助战，T9 不传 replacements） */}
                  <div className="scheme-hub__team">
                    {matchedScheme?.parseError ? (
                      <div className="notice--warn">
                        <span>▲</span>
                        <span>方案文件损坏：{matchedScheme.parseError}</span>
                      </div>
                    ) : matchedScheme ? (
                      <TeamPreviewStrip
                        scheme={matchedScheme}
                        linkedSlot={linkedSlot}
                        onHoverSlot={setLinkedSlot}
                      />
                    ) : (
                      <div
                        style={{
                          fontSize: 12.5,
                          color: 'var(--text-muted)',
                          textAlign: 'center',
                          padding: '14px 0',
                        }}
                        data-testid="active-scheme-title"
                      >
                        {t('farmingDesk.select')}
                      </div>
                    )}
                  </div>
                </div>

                {/* 备选换上场（T9 持久化剥除，无旧已上场折栏） */}
                <div
                  className={`bench-card${rotationActive ? '' : ' bench-card--idle'}`}
                  data-testid="bond-backup-queue-section"
                >
                  <div className="card-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                      <span className="card-title">备选换上场</span>
                      <span className="badge">{queue.visible.length}</span>
                    </div>
                    <div className="seg" role="radiogroup" aria-label="备选换上场名单来源">
                      <button
                        type="button"
                        data-testid="bond-rot-mode-inherit"
                        data-active={bondPolicy.rotationSource === 'inherit'}
                        disabled={isRunning}
                        onClick={() => handleSetRotationSource('inherit')}
                        role="radio" aria-checked={bondPolicy.rotationSource === 'inherit'}
                        className={`seg__item${bondPolicy.rotationSource === 'inherit' ? ' active' : ''}`}
                        style={{ height: 24, padding: '0 8px', fontSize: 11.5 }}
                      >
                        方案
                      </button>
                      <button
                        type="button"
                        data-testid="bond-rot-mode-custom"
                        data-active={bondPolicy.rotationSource === 'custom'}
                        disabled={isRunning}
                        onClick={() => handleSetRotationSource('custom')}
                        role="radio" aria-checked={bondPolicy.rotationSource === 'custom'}
                        className={`seg__item${bondPolicy.rotationSource === 'custom' ? ' active' : ''}`}
                        style={{ height: 24, padding: '0 8px', fontSize: 11.5 }}
                      >
                        自定义
                      </button>
                    </div>
                  </div>

                  {bondPolicy.rotationSource === 'inherit' ? (
                    <div data-testid="bond-rot-inherit-card">
                      {schemeBondRot?.enabled ? (
                        <BondCandidateAvatarGrid
                          servantIds={queue.visible}
                          skippedIds={queue.skipped}
                          region={editorRegion}
                          catalog={catalog}
                          editable={false}
                          testId="bond-rot-inherit-avatars"
                        />
                      ) : (
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            flexWrap: 'wrap',
                            paddingTop: 2,
                          }}
                        >
                          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            {matchedScheme ? '当前方案未配置名单' : '未选择本地方案'}
                          </span>
                          <div style={{ display: 'flex', gap: 6 }}>
                            {matchedScheme && (
                              <button
                                type="button"
                                data-testid="bond-rot-edit-scheme"
                                disabled={isRunning}
                                onClick={() => openMatchedSchemeInEditor(matchedScheme)}
                                className="btn btn--sm"
                              >
                                编辑方案
                              </button>
                            )}
                            <button
                              type="button"
                              data-testid="bond-rot-copy-to-custom"
                              disabled={isRunning}
                              onClick={handleCopySchemeBondRotToCustom}
                              className="btn btn--sm"
                            >
                              转为自定义
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div data-testid="bond-rot-custom-panel">
                      <BondCandidateAvatarGrid
                        servantIds={queue.visible}
                        skippedIds={queue.skipped}
                        region={editorRegion}
                        catalog={catalog}
                        editable
                        disabled={isRunning}
                        testId="bond-rot-avatar-grid"
                        onReorder={(ids) =>
                          writeBondRotationCandidates(
                            reorderVisible(bondPolicy.customCandidateIds, ids),
                          )
                        }
                        onOpenPicker={() => setBondPickerOpen(true)}
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* ==================== 中央开放星盘：自由三维浑仪 + 底座遥测与启动 ==================== */}
              <div className="orbit-core">
                <ArmillaOrbit
                  running={isThisRunning}
                  active={isPageActive}
                  fieldRef={fieldRef}
                  waveRef={waveRef}
                />

                <div className="orbit-pedestal">
                  {/* 运行态紧凑遥测进度栏 */}
                  <div
                    className={`pedestal-telemetry${isThisRunning ? ' active' : ''}`}
                    data-testid="footer-battle-counter"
                    aria-live="polite"
                  >
                    <div className="pedestal-telemetry__row">
                      <span className="pedestal-telemetry__left">
                        <span className="pedestal-telemetry__dot" />
                        <span>
                          <span data-testid="footer-completed-count">
                            {progressDisplay.completedText}
                          </span>
                          /<span data-testid={isThisRunning ? 'footer-battle-count' : undefined}>
                            {progressDisplay.totalCount}
                          </span>
                        </span>
                      </span>
                      {isThisRunning && (
                        <span className="sr-only" data-testid="footer-running-stage">
                          {t('runProgress.' + (farmingProgress.phase ?? 'preparing'), {
                            count: (farmingProgress.completedCount ?? 0) + 1,
                          })}
                        </span>
                      )}
                      <span className="pedestal-telemetry__time">{formatHms(elapsedSec)}</span>
                    </div>
                    <div className="pedestal-telemetry__track">
                      <div
                        className="pedestal-telemetry__fill"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>

                  {/* 行 1：刷取场数 */}
                  <div className="pedestal-row">
                    <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>刷取场数</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <input
                        type="text"
                        inputMode="numeric"
                        data-testid={isThisRunning ? 'footer-battle-input' : 'footer-battle-count'}
                        aria-label="刷取总场数"
                        disabled={isRunning}
                        value={state.battleCount}
                        onChange={(e) =>
                          setInput(
                            FARMING_OPT.BATTLE_COUNT,
                            'battle_count',
                            e.target.value.replace(/[^\d]/g, '').slice(0, 3),
                          )
                        }
                        className="input input--num"
                        style={{ width: 66, height: 28, fontSize: 13.5, fontWeight: 700 }}
                      />
                      <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>场</span>
                    </div>
                  </div>

                  {/* 行 2：苹果选择 + 占星茶壶粉晶开关 */}
                  <div className="pedestal-row">
                    <ApplePopoverPicker
                      value={supplies.appleType}
                      onChange={handleSetApple}
                      disabled={isRunning}
                      testIdPrefix="footer"
                    />
                    <TeapotToggle
                      checked={supplies.useTeapot}
                      onChange={handleSetTeapot}
                      disabled={isRunning}
                      testId="footer-teapot-switch"
                      label="茶壶"
                    />
                  </div>

                  {/* 行 3：纯文字宝石主行动键 */}
                  {isRunning ? (
                    <button
                      type="button"
                      data-testid="farming-stop-btn"
                      onClick={handleStopRunning}
                      className="btn btn--stop pedestal-start-btn"
                    >
                      停止
                    </button>
                  ) : (
                    <button
                      type="button"
                      data-testid="farming-start-btn"
                      onClick={handleStartClick}
                      className="btn btn--primary pedestal-start-btn"
                    >
                      开始刷取
                    </button>
                  )}
                </div>
              </div>

              {/* ==================== 右翼：羁绊达成 + 压缩双开关（跳过剧情 | 柱子战） ==================== */}
              <div className="farm-wing">
                <div className="bond-card" data-testid="farming-bond-section">
                  <div className="bond-card__head">
                    <span className="card-title">羁绊达成</span>
                    <button
                      type="button"
                      data-testid="bond-open-screencap-btn"
                      disabled={openingScreencapDir}
                      onClick={() => void handleOpenScreencapDir()}
                      className="folder-icon-btn"
                      title="打开截图文件夹 debug/screencap/"
                    >
                      <svg viewBox="0 0 16 16" aria-hidden="true">
                        <path d="M1.8 4.2A1.2 1.2 0 0 1 3 3h3l1.3 1.4H13a1.2 1.2 0 0 1 1.2 1.2v6.2A1.2 1.2 0 0 1 13 13H3a1.2 1.2 0 0 1-1.2-1.2V4.2z" />
                      </svg>
                      <span>截图目录</span>
                    </button>
                  </div>

                  <div className="bond-card__body">
                    {bondPolicy.hasLegacyConflict && (
                      <div className="notice--warn" data-testid="bond-legacy-conflict">
                        <span>▲</span>
                        <span>
                          检测到旧配置存在互斥冲突：{bondPolicy.legacyConflictReasons.join(' ')}
                        </span>
                      </div>
                    )}

                    {/* 10 级及以上（T8：移除 10–15 级筛选；关闭显 仅留图，开启显 自动留图） */}
                    <div className="bond-block" data-testid="bond-ten-plus-block">
                      <div className="bond-block__head">
                        <span className="bond-block__title">
                          <span>10 级及以上</span>
                          <span className="bond-block__tag">
                            {tenPlusEnabled ? '自动留图' : '仅留图'}
                          </span>
                        </span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={tenPlusEnabled}
                          aria-label="10 级及以上额外动作"
                          data-testid="bond-ten-plus-switch"
                          disabled={isRunning}
                          onClick={handleToggleTenPlusSwitch}
                          className="switch"
                        />
                      </div>

                      {tenPlusEnabled && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          <div
                            className="seg seg--full seg--3"
                            role="radiogroup"
                            aria-label="10 级及以上达成后动作"
                          >
                            {(
                              [
                                { value: 'flame', label: '喂梦火' },
                                { value: 'rotate', label: '换人' },
                                { value: 'stop', label: '停止' },
                              ] as const
                            ).map((opt) => {
                              const active = bondPolicy.tenPlusAction === opt.value;
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  data-testid={`bond-ten-plus-${opt.value}`}
                                  data-active={active}
                                  disabled={isRunning}
                                  onClick={() => handleSelectTenPlusAction(opt.value)}
                                  role="radio" aria-checked={active}
                                  className={`seg__item${active ? ' active' : ''}`}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>

                          {renderSlotLine(true)}

                          {bondPolicy.tenPlusAction === 'flame' && (
                            <div className="flame-pill open" data-testid="bond-flame-notice">
                              <span>▲</span>
                              <span>
                                消耗梦火 · {formatBondRotationSlots(bondPolicy.tenPlusSlots)}
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* 升至 9 级（开关与 10+ 严格垂直右对齐） */}
                    <div className="bond-block" data-testid="bond-nine-block">
                      <div className="bond-block__head">
                        <span className="bond-block__title">
                          <span>升至 9 级</span>
                        </span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={nineEnabled}
                          aria-label="升至 9 级处理"
                          data-testid="bond-nine-switch"
                          disabled={isRunning}
                          onClick={handleToggleNineSwitch}
                          className="switch"
                        />
                      </div>

                      {nineEnabled && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          <div
                            className="seg seg--full seg--2"
                            role="radiogroup"
                            aria-label="升至 9 级处理方式"
                          >
                            {(
                              [
                                { value: 'rotate', label: '换人' },
                                { value: 'stop', label: '停止' },
                              ] as const
                            ).map((opt) => {
                              const active = bondPolicy.nineAction === opt.value;
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  data-testid={`bond-nine-${opt.value}`}
                                  data-active={active}
                                  disabled={isRunning}
                                  onClick={() => handleSelectNineAction(opt.value)}
                                  role="radio" aria-checked={active}
                                  className={`seg__item${active ? ' active' : ''}`}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>

                          {renderSlotLine(false)}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* 右翼底部：单行并排白水晶双开关（跳过剧情 | 柱子战） */}
                <div className="wing-module-pair" data-testid="farming-mode-group">
                  <div
                    className={`module-tile armilla-tile--crystal${state.skipStory ? ' active' : ''}`}
                    onClick={() => !isRunning && setSwitch(FARMING_OPT.SKIP_STORY, !state.skipStory)}
                  >
                    <span className="module-tile__title">
                      <svg viewBox="0 0 16 16" aria-hidden="true">
                        <polygon points="3,3.5 9,8 3,12.5" />
                        <line x1="12" y1="3.5" x2="12" y2="12.5" />
                      </svg>
                      <span>跳过剧情</span>
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={state.skipStory}
                      aria-label="跳过剧情"
                      data-testid="farming-skip-story-switch"
                      disabled={isRunning}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSwitch(FARMING_OPT.SKIP_STORY, !state.skipStory);
                      }}
                      className="switch armilla-sw--crystal"
                    />
                  </div>

                  <div
                    className={`module-tile armilla-tile--crystal${effectiveMode === 'finale' ? ' active' : ''}`}
                    data-mode={effectiveMode}
                    onClick={() => {
                      if (effectiveMode === 'finale') {
                        setFinaleModalOpen(true);
                      } else if (!isRunning && hasFinaleTaskDef) {
                        handleSwitchFarmingMode('finale');
                      }
                    }}
                  >
                    <span className="module-tile__title">
                      <svg viewBox="0 0 16 16" aria-hidden="true">
                        <path d="M8 2c1.8 2.2 3.8 4 3.8 7a3.8 3.8 0 1 1-7.6 0c0-1.3.5-2.5 1.1-3.3.2 1 .8 1.6 1.4 1.8-.2-2 .4-4 1.3-5.5z" />
                      </svg>
                      <span>柱子战</span>
                      {effectiveMode === 'finale' && (
                        <button
                          type="button"
                          data-testid="finale-settings-btn"
                          className="module-tile__gear"
                          title="配置柱子战"
                          aria-label="配置柱子战"
                          onClick={(e) => {
                            e.stopPropagation();
                            setFinaleModalOpen(true);
                          }}
                        >
                          ⚙
                        </button>
                      )}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={effectiveMode === 'finale'}
                      aria-label="柱子战模式"
                      data-testid={
                        effectiveMode === 'finale' ? 'farming-mode-normal' : 'farming-mode-finale'
                      }
                      data-active={effectiveMode === 'finale'}
                      disabled={isRunning || !hasFinaleTaskDef}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSwitchFarmingMode(effectiveMode === 'finale' ? 'normal' : 'finale');
                      }}
                      className="switch armilla-sw--crystal"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <FarmingConfirmModal
        open={farmingConfirmOpen}
        mode={effectiveMode}
        schemes={schemes}
        expectedSchemeHash={matchedScheme?.contentHash}
        onRefreshSchemes={loadSchemesStrict}
        onClose={() => setFarmingConfirmOpen(false)}
      />

      <FinaleConfigModal
        open={finaleModalOpen && effectiveMode === 'finale'}
        isRunning={isRunning}
        finaleState={finaleState}
        projectInterface={projectInterface}
        supportsFinaleInventory={supportsFinaleInventory}
        onStartLocationChange={(loc: FinaleStartLocation) => setFinaleStartLocation(loc)}
        onToggleFullBoxSell={handleToggleFinaleFullBoxSell}
        onToggleStar={handleToggleFinaleStar}
        onToggleQpFull={(enabled) => setSwitch(FINALE_OPT.QP_FULL, enabled)}
        onPointModeChange={(nextMode: FinalePointMode) => {
          if (finaleState && finaleState.pointMode !== nextMode) {
            setSelect(FINALE_OPT.POINT_MODE, nextMode);
            setFinaleQuestOrderConfirmed(false);
          }
        }}
        onKnownPointChange={(val) => {
          setSelect(FINALE_OPT.KNOWN_POINT, val);
          setFinaleQuestOrderConfirmed(false);
        }}
        onCustomPointChange={(val) => {
          setInput(FINALE_OPT.CUSTOM_POINT, 'map_position_name', val);
          setFinaleQuestOrderConfirmed(false);
        }}
        onQuestOrderChange={(val: FinaleQuestOrder | '') => {
          if (val) {
            setSelect(FINALE_OPT.QUEST_ORDER, val);
            setFinaleQuestOrderConfirmed(true);
          } else {
            setFinaleQuestOrderConfirmed(false);
          }
        }}
        onClose={() => setFinaleModalOpen(false)}
      />

      <SchemePaletteModal
        open={schemePaletteOpen}
        schemes={schemes}
        selectedFilename={state.useScheme ? state.schemeSource.trim() : ''}
        duplicateNames={duplicateNames}
        loading={loadingSchemes}
        disabled={isRunning}
        onSelect={handleSelectScheme}
        onRefresh={() => void loadSchemes()}
        onNewScheme={() =>
          setEditingTarget({ filename: '__new__', displayName: '新建编队方案' })
        }
        onClose={() => setSchemePaletteOpen(false)}
      />

      <ServantPickerModal
        open={bondPickerOpen}
        mode="multi"
        title="配置备选换上场从者"
        catalog={catalog}
        catalogLoading={catalogLoading}
        catalogError={catalogError}
        onRetryCatalog={() => void fetchCatalog(true)}
        region={editorRegion}
        initialSelectedIds={bondPolicy.customCandidateIds}
        onCancel={() => setBondPickerOpen(false)}
        onConfirm={(ids) => {
          writeBondRotationCandidates(ids);
          setBondPickerOpen(false);
        }}
      />
    </>
  );
}
