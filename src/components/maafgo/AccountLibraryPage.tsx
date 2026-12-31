import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowUp, ExternalLink, FileUp } from 'lucide-react';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { openUrl } from '@tauri-apps/plugin-opener';

import '@/styles/armilla-chaldea.css';
import { useAppStore } from '@/stores/appStore';
import { isTauri } from '@/utils/paths';
import { useAccountLibrary } from '@/services/accountLibrary';
import {
  accountFace,
  subscribeFaces,
  faceProgress,
  servantFaceOptions,
  type FaceOption,
  ensureBackgroundGameDataRefresh,
  subscribeBattleCatalog,
  getBattleCatalogRevision,
  loadBattleCatalog,
  resolveGameDataRegion,
  resolveMaafgoAssetUrl,
  invalidateItemIcon,
  refreshGameData,
  type GameDataRegion,
  type BattleDisplayCatalog,
} from '@/services/maafgoFarmingService';
import {
  bondBucket,
  bondBuckets,
  portraitFrame,
  type BondBucket,
  accountGridRows,
  accountClassOrder,
  type AccountSort,
  materialInfo,
  type AccountSnapshot,
  type OwnedServant,
} from '@/utils/accountLibrary';
import { materialGroups, materials } from '@/utils/accountMaterials';
import type { FgoServantFrameTier } from '@/assets/fgo-frames';
import { FgoCardFrame } from './FgoCardFrame';
import { MaterialTileFrame } from './MaterialTileFrame';
import {
  ServantFace,
  getServantClassDisplay,
  normalizeServantClassKey,
} from './ServantPickerModal';

type ChaldeaDensity = 'large' | 'compact';

const DENSITY_STORAGE_KEY = 'armilla.chaldea.density';

const BOND_COLORS: Record<BondBucket, string> = {
  maxBond: 'var(--bond-max, #643E91)',
  highBond: 'var(--bond-high, #BA5624)',
  tenBond: 'var(--bond-ten, #C89B38)',
  otherBond: 'var(--bond-other, #D0D3DD)',
};

const FRAME_LABELS: Record<FgoServantFrameTier, string> = {
  grand_120: '120 级冠位框',
  grand_100: '100 级冠位框',
  gilded: '120 级鎏金框',
  grail100: '100 级圣杯框',
  gold: '普通金框',
  silver: '银框',
  bronze: '铜框',
  black: '黑框',
};

function readInitialDensity(): ChaldeaDensity {
  try {
    return localStorage.getItem(DENSITY_STORAGE_KEY) === 'compact' ? 'compact' : 'large';
  } catch {
    return 'large';
  }
}

function formatImportedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export interface LibraryView {
  view: 'servants' | 'items';
  bond: BondBucket | '';
  svtSearch: string;
  svtClass: string[];
  svtStars: string;
  svtGrand: boolean;
  svtSort: AccountSort;
  ascending: boolean;
  itemSearch: string;
  itemCategory: string;
  itemSort: string;
  expanded: boolean;
}

type LibraryProps = { views?: Map<string, LibraryView> };

export function AccountLibraryPage({ views }: LibraryProps) {
  const region = useAppStore((s) => {
    const inst = s.getActiveInstance();
    return resolveGameDataRegion(
      (inst && s.selectedResource[inst.id]) ||
        inst?.resourceName ||
        s.projectInterface?.resource[0]?.name,
    );
  });
  return <Library views={views} key={region} region={region} />;
}

function Library({ region, views }: LibraryProps & { region: GameDataRegion }) {
  const saved = views?.get(region);
  const { t } = useTranslation();
  const { snapshot, perform, report, tools, loadTools, loading, phase, stage, error, storageCode } =
    useAccountLibrary(region);
  const errorText = error
    ? t('account.' + error) + (storageCode ? '（' + storageCode + '）' : '')
    : '';
  const [settings, setSettings] = useState(false);

  useEffect(() => {
    if (error === 'chooseDirectory') setSettings(true);
  }, [error]);

  useEffect(() => {
    if (!settings) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setSettings(false);
        if (error === 'chooseDirectory') report('');
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [settings, error, report]);

  const revision = useSyncExternalStore(subscribeBattleCatalog, getBattleCatalogRevision);
  const [catalog, setCatalog] = useState<BattleDisplayCatalog | null>(null);
  const [view, setView] = useState<'servants' | 'items'>(saved?.view ?? 'servants');
  const [bond, setBond] = useState<BondBucket | ''>(saved?.bond ?? '');
  const [density, setDensity] = useState<ChaldeaDensity>(readInitialDensity);
  const desktop = isTauri();

  // Servant filter states (lifted here so toolbar & wall share one unified header)
  const [svtSearch, setSvtSearch] = useState(saved?.svtSearch ?? '');
  const [svtClass, setSvtClass] = useState<string[]>(saved?.svtClass ?? []);
  const [svtStars, setSvtStars] = useState(saved?.svtStars ?? '');
  const [svtGrand, setSvtGrand] = useState(saved?.svtGrand ?? false);
  const [svtSort, setSvtSort] = useState<AccountSort>(saved?.svtSort ?? 'bond');
  const [ascending, setAscending] = useState(saved?.ascending ?? false);
  const [expanded, setExpanded] = useState(saved?.expanded ?? false);

  // Item filter states
  const [itemSearch, setItemSearch] = useState(saved?.itemSearch ?? '');
  const [itemCategory, setItemCategory] = useState(saved?.itemCategory ?? '');
  const [itemSort, setItemSort] = useState(saved?.itemSort ?? 'standard');

  useLayoutEffect(() => {
    views?.set(region, {
      view,
      bond,
      svtSearch,
      svtClass,
      svtStars,
      svtGrand,
      svtSort,
      ascending,
      itemSearch,
      itemCategory,
      itemSort,
      expanded,
    });
  }, [
    views,
    region,
    view,
    bond,
    svtSearch,
    svtClass,
    svtStars,
    svtGrand,
    svtSort,
    ascending,
    itemSearch,
    itemCategory,
    itemSort,
    expanded,
  ]);

  const updateDensity = useCallback((next: ChaldeaDensity) => {
    setDensity(next);
    try {
      localStorage.setItem(DENSITY_STORAGE_KEY, next);
    } catch {
      // ignore storage failures
    }
  }, []);

  useEffect(() => {
    if (!desktop) return;
    void loadTools();
    ensureBackgroundGameDataRefresh(region);
  }, [desktop, region, loadTools]);

  useEffect(() => {
    if (!desktop) return;
    let active = true;
    void loadBattleCatalog(region)
      .then((next) => {
        if (active) setCatalog(next);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [desktop, region, revision]);

  useEffect(() => {
    if (!desktop) return;
    let alive = true;
    const listener = getCurrentWebviewWindow().onDragDropEvent(({ payload }) => {
      if (!alive || payload.type !== 'drop') return;
      if (payload.paths.length === 1) void perform('file', payload.paths[0]);
      else report('oneFile');
    });
    return () => {
      alive = false;
      void listener.then((off) => off()).catch(() => {});
    };
  }, [desktop, perform, report]);

  const [refreshing, setRefreshing] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [menu, setMenu] = useState(false);
  const menuBox = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!menu) return;
    function outside(e: PointerEvent) {
      if (!menuBox.current?.contains(e.target as Node)) setMenu(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setMenu(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [menu]);

  const servantClasses = useMemo(() => {
    const keys = new Set(snapshot?.servants.map((s) => normalizeServantClassKey(s.class)));
    return [...new Set([...accountClassOrder, ...keys])];
  }, [snapshot]);
  const hasAtk = snapshot?.servants.some((s) => s.atk != null);
  useEffect(() => {
    if (snapshot && !hasAtk && svtSort === 'atk') setSvtSort('bond');
  }, [snapshot, hasAtk, svtSort]);
  const missingAtk = snapshot?.servants.some((s) => s.atk == null);

  const closeSettings = useCallback(() => {
    setSettings(false);
    if (error === 'chooseDirectory') report('');
  }, [error, report]);

  const disabled = loading || !desktop;
  const isBusy = phase === 'importing' || phase === 'reading';
  const hasStatusNotice = isBusy || Boolean(error || stage);
  const faceStats = useSyncExternalStore(subscribeFaces, () => faceProgress(region));
  const showFaceMeter = faceStats.done < faceStats.total;

  return (
    <section
      className="page"
      data-armilla-scope="chaldea"
      data-testid="account-library-page"
      aria-label="我的迦勒底"
    >
      <div className="page-scroll">
        <div className="page-container page-container--wide ch-stack">
          {/* 顶部三段式紧凑雕石档案带 */}
          <div className="ch-ledger">
            {/* 第一行：紧凑导入条 */}
            <div className="ch-ledger__bar">
              <div className="ch-ledger__meta">
                {snapshot ? (
                  <>
                    <span>
                      <strong>{snapshot.servants.length}</strong> {t('account.servants')} ·{' '}
                      <strong>{snapshot.items.length}</strong> {t('account.items')}
                    </span>
                    <span className="ch-ledger__time">
                      {t('account.last')} {formatImportedAt(snapshot.importedAt)}
                    </span>
                  </>
                ) : (
                  <span>
                    <strong>0</strong> {t('account.servants')} · <strong>0</strong>{' '}
                    {t('account.items')}
                  </span>
                )}
              </div>

              <div className="ch-ledger__actions">
                <button
                  type="button"
                  className="btn btn--sm btn--primary"
                  disabled={disabled}
                  onClick={() => void perform('clipboard')}
                >
                  {t('account.clipboard')}
                </button>

                <div className="ch-split-btn" ref={menuBox}>
                  <button
                    type="button"
                    className="btn btn--sm"
                    disabled={disabled}
                    onClick={() => {
                      setMenu(false);
                      void perform('file');
                    }}
                  >
                    {t('account.import')}
                  </button>
                  <button
                    ref={trigger}
                    type="button"
                    className="btn btn--sm"
                    disabled={disabled}
                    aria-expanded={menu}
                    aria-label={t('account.moreImports')}
                    title={t('account.moreImports')}
                    onClick={() => setMenu((v) => !v)}
                  >
                    ▾
                  </button>
                  <div className={`ch-split-menu${menu ? ' open' : ''}`} role="menu">
                    <button
                      type="button"
                      role="menuitem"
                      disabled={disabled}
                      onClick={() => {
                        setMenu(false);
                        void perform('file');
                      }}
                    >
                      {t('account.pickFile')}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      disabled={disabled}
                      title={tools?.directory ?? undefined}
                      onClick={() => {
                        setMenu(false);
                        void perform('latest');
                      }}
                    >
                      {t('account.latest')}
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  className="btn btn--sm"
                  disabled={disabled}
                  title={tools?.script ?? undefined}
                  onClick={() => (tools?.script ? void perform('launch') : setSettings(true))}
                >
                  启动抓包
                </button>

                {snapshot && (
                  <button
                    type="button"
                    className="btn btn--sm"
                    disabled={disabled || refreshing}
                    onClick={async () => {
                      setRefreshing(true);
                      try {
                        const result = await refreshGameData(region, true);
                        setRefreshFailed(result.status === 'offline_fallback');
                      } catch {
                        setRefreshFailed(true);
                      } finally {
                        setRefreshing(false);
                      }
                    }}
                  >
                    {t(refreshing ? 'account.busy' : 'armilla.refresh')}
                  </button>
                )}
                {refreshFailed && <span role="status">{t('armilla.offline')}</span>}
                <button
                  type="button"
                  className="ch-gear-btn"
                  disabled={disabled}
                  title={t('account.tools')}
                  aria-label={t('account.tools')}
                  aria-expanded={settings}
                  onClick={() => setSettings((v) => !v)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <line x1="4" y1="7" x2="20" y2="7" />
                    <line x1="4" y1="17" x2="20" y2="17" />
                    <circle cx="9" cy="7" r="2.6" fill="#fff" />
                    <circle cx="15" cy="17" r="2.6" fill="#fff" />
                  </svg>
                </button>
              </div>
            </div>

            {/* 导入状态 / 头像后台加载进度条（仅活动时展示） */}
            {(hasStatusNotice || showFaceMeter) && (
              <div className="ch-ledger__status">
                {isBusy ? (
                  <div role="status">
                    <span>
                      {t('account.' + (stage || 'busy'))} · {t('account.background')}
                    </span>
                    <progress className="ch-ledger__progress" aria-label={t('account.busy')} />
                  </div>
                ) : (
                  (error || stage) && (
                    <p
                      role="status"
                      className={`ch-ledger__status-msg${error ? ' ch-ledger__status-msg--error' : ''}`}
                    >
                      {errorText || t('account.' + stage)}
                    </p>
                  )
                )}
                {showFaceMeter && (
                  <div className="ch-face-meter">
                    <div className="ch-face-meter__head">
                      <span>{t('account.faces')}</span>
                      <span>
                        {faceStats.done} / {faceStats.total} ·{' '}
                        {Math.floor((faceStats.done * 100) / faceStats.total)}%
                      </span>
                    </div>
                    <progress
                      className="ch-ledger__progress"
                      aria-label={t('account.faces')}
                      value={faceStats.done}
                      max={faceStats.total}
                    />
                  </div>
                )}
              </div>
            )}

            {/* 第二行：8 项常备物资横排 + 第三行：羁绊分布互动标尺 */}
            {snapshot && (
              <LedgerDetails
                revision={revision}
                data={snapshot}
                catalog={catalog}
                bond={bond}
                choose={(key) => {
                  setView('servants');
                  setBond((prev) => (prev === key ? '' : key));
                }}
              />
            )}
          </div>

          {/* 主图鉴舞台 */}
          {snapshot ? (
            <div className="ch-gallery-shell">
              <div className="ch-toolbar">
                <div className="seg">
                  {(['servants', 'items'] as const).map((k) => (
                    <button
                      key={k}
                      type="button"
                      className={`seg__item${view === k ? ' active' : ''}`}
                      aria-pressed={view === k}
                      onClick={() => setView(k)}
                    >
                      {t('account.' + k)} · {snapshot[k].length}
                    </button>
                  ))}
                </div>

                {view === 'servants' ? (
                  <div className="ch-toolbar__filters">
                    <input
                      type="search"
                      className="input ch-filter-search"
                      placeholder={t('account.search')}
                      value={svtSearch}
                      onChange={(e) => setSvtSearch(e.target.value)}
                    />
                    <ClassFilter
                      choices={servantClasses}
                      selected={svtClass}
                      change={setSvtClass}
                    />
                    <select
                      className="select ch-filter-select"
                      aria-label={t('account.allStars')}
                      value={svtStars}
                      onChange={(e) => setSvtStars(e.target.value)}
                    >
                      <option value="">{t('account.allStars')}</option>
                      {[5, 4, 3, 2, 1, 0].map((n) => (
                        <option key={n} value={n}>
                          {n}★
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className={`chip armilla-chip--grand${svtGrand ? ' active' : ''}`}
                      aria-pressed={svtGrand}
                      onClick={() => setSvtGrand((v) => !v)}
                    >
                      {t('armilla.onlyGrand')}
                    </button>
                    <select
                      className="select ch-filter-select"
                      aria-label={t('account.sort')}
                      title={missingAtk ? t('armilla.atkMissing') : undefined}
                      value={svtSort}
                      onChange={(e) => setSvtSort(e.target.value as AccountSort)}
                    >
                      {['bond', 'level', 'number', 'stars', 'atk'].map((k) => (
                        <option key={k} value={k} disabled={k === 'atk' && !hasAtk}>
                          {t('armilla.' + k)}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn ch-direction"
                      aria-label={t(ascending ? 'armilla.asc' : 'armilla.desc')}
                      title={t(ascending ? 'armilla.asc' : 'armilla.desc')}
                      onClick={() => setAscending((prev) => !prev)}
                    >
                      {ascending ? <ArrowUp size={15} /> : <ArrowDown size={15} />}
                    </button>
                  </div>
                ) : (
                  <div className="ch-toolbar__filters">
                    <input
                      type="search"
                      className="input ch-filter-search"
                      placeholder={t('account.searchItem')}
                      value={itemSearch}
                      onChange={(e) => setItemSearch(e.target.value)}
                    />
                    <select
                      className="select ch-filter-select"
                      aria-label={t('account.categories')}
                      value={itemCategory}
                      onChange={(e) => setItemCategory(e.target.value)}
                    >
                      <option value="">{t('account.categories')}</option>
                      {materialGroups.map((k) => (
                        <option key={k} value={k}>
                          {t('account.' + k)}
                        </option>
                      ))}
                    </select>
                    <select
                      className="select ch-filter-select"
                      aria-label={t('account.sort')}
                      value={itemSort}
                      onChange={(e) => setItemSort(e.target.value)}
                    >
                      <option value="standard">{t('account.standard')}</option>
                      <option value="quantity">{t('account.quantity')}</option>
                    </select>
                  </div>
                )}

                {/* FGO 风格大 / 小双态切换 */}
                <div className="ch-size-toggle" role="group" aria-label="图标大小">
                  <button
                    type="button"
                    className={`ch-size-btn${density === 'large' ? ' active' : ''}`}
                    aria-pressed={density === 'large'}
                    title="大图标"
                    onClick={() => updateDensity('large')}
                  >
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <rect x="2" y="2" width="5" height="5" rx="1" />
                      <rect x="9" y="2" width="5" height="5" rx="1" />
                      <rect x="2" y="9" width="5" height="5" rx="1" />
                      <rect x="9" y="9" width="5" height="5" rx="1" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className={`ch-size-btn${density === 'compact' ? ' active' : ''}`}
                    aria-pressed={density === 'compact'}
                    title="小图标"
                    onClick={() => updateDensity('compact')}
                  >
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <rect x="1.8" y="1.8" width="3" height="3" rx="0.5" />
                      <rect x="6.5" y="1.8" width="3" height="3" rx="0.5" />
                      <rect x="11.2" y="1.8" width="3" height="3" rx="0.5" />
                      <rect x="1.8" y="6.5" width="3" height="3" rx="0.5" />
                      <rect x="6.5" y="6.5" width="3" height="3" rx="0.5" />
                      <rect x="11.2" y="6.5" width="3" height="3" rx="0.5" />
                      <rect x="1.8" y="11.2" width="3" height="3" rx="0.5" />
                      <rect x="6.5" y="11.2" width="3" height="3" rx="0.5" />
                      <rect x="11.2" y="11.2" width="3" height="3" rx="0.5" />
                    </svg>
                  </button>
                </div>
              </div>

              {view === 'servants' && missingAtk && (
                <p className="ch-atk-note">{t('armilla.atkMissing')}</p>
              )}
              <div className="ch-gallery-body">
                {view === 'servants' ? (
                  <ServantsWall
                    data={snapshot}
                    catalog={catalog}
                    bond={bond}
                    density={density}
                    search={svtSearch}
                    cls={svtClass}
                    stars={svtStars}
                    grand={svtGrand}
                    sort={svtSort}
                    ascending={ascending}
                  />
                ) : (
                  <ItemsWall
                    expanded={expanded}
                    setExpanded={setExpanded}
                    revision={revision}
                    data={snapshot}
                    catalog={catalog}
                    density={density}
                    search={itemSearch}
                    category={itemCategory}
                    sort={itemSort}
                  />
                )}
              </div>
            </div>
          ) : (
            <div className="card ch-empty-state">
              <FileUp size={26} style={{ color: 'var(--text-muted)' }} />
              <p style={{ margin: 0 }}>
                {t(!desktop ? 'account.desktop' : loading ? 'account.busy' : 'account.empty')}
              </p>
              <p className="ch-empty-state__sub">{t('account.privacy')}</p>
            </div>
          )}
        </div>
      </div>

      {/* 抓包设置与说明弹窗 */}
      {settings && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={t('account.tools')}
          onClick={(e) => {
            if (e.target === e.currentTarget) closeSettings();
          }}
        >
          <div className="modal ch-settings-modal">
            <div className="modal__head">
              <strong style={{ fontSize: 15 }}>{t('account.tools')}</strong>
              <button
                type="button"
                className="btn btn--sm btn--ghost"
                aria-label={t('account.closeFace')}
                onClick={closeSettings}
              >
                ✕
              </button>
            </div>

            <div className="modal__body ch-settings-body">
              {error && (
                <p role="alert" className="ch-ledger__status-msg ch-ledger__status-msg--error">
                  {errorText}
                </p>
              )}
              <strong className="ch-settings-guide">{t('account.guide')}</strong>
              <ol className="ch-settings-steps">
                {(['step1', 'step2', 'step3'] as const).map((k) => (
                  <li key={k}>{t('account.' + k)}</li>
                ))}
              </ol>
              <div>
                <button
                  type="button"
                  className="btn btn--sm"
                  disabled={!desktop}
                  onClick={() =>
                    void openUrl('https://github.com/L-Molish/PaperMoon-FGOHelper/releases').catch(
                      () => report('openError'),
                    )
                  }
                >
                  <ExternalLink size={13} />
                  {t('account.paperMoon')}
                </button>
              </div>
              <p className="ch-settings-privacy">{t('account.privacy')}</p>

              <div className="ch-settings-paths">
                {(['script', 'directory'] as const).map((key) => (
                  <div key={key} className="ch-settings-path-row">
                    <button
                      type="button"
                      className="btn btn--sm"
                      disabled={disabled}
                      onClick={() => void perform(key)}
                    >
                      {t('account.' + key)}
                    </button>
                    <span className="ch-settings-path-val" title={tools?.[key] ?? undefined}>
                      {tools?.[key] || t('account.notSet')}
                    </span>
                  </div>
                ))}
                {(tools?.script || tools?.directory) && (
                  <div>
                    <button
                      type="button"
                      className="btn btn--sm btn--ghost"
                      disabled={disabled}
                      onClick={() => void perform('clear')}
                    >
                      {t('account.clear')}
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="modal__foot">
              <button type="button" className="btn btn--sm" onClick={closeSettings}>
                {t('account.closeFace')}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

interface LedgerDetailsProps {
  revision: number;
  data: AccountSnapshot;
  catalog: BattleDisplayCatalog | null;
  bond: BondBucket | '';
  choose: (key: BondBucket) => void;
}

function LedgerDetails({ revision, data, catalog, bond, choose }: LedgerDetailsProps) {
  const { t } = useTranslation();

  const segments = useMemo(() => {
    const totals = { maxBond: 0, highBond: 0, tenBond: 0, otherBond: 0 };
    for (const s of data.servants) totals[bondBucket(s.bond_level)]++;
    return bondBuckets.map((key) => ({
      key,
      count: totals[key],
      percent: ((100 * totals[key]) / (data.servants.length || 1)).toFixed(1),
    }));
  }, [data.servants]);

  const counts = useMemo(() => new Map(data.items.map((i) => [i.id, i.count])), [data.items]);
  const tea = useMemo(
    () =>
      data.items.filter(
        ({ id }) =>
          materials[id]?.[0] === '占星茶壶' ||
          /占星茶壶|星見のティーポット/.test(catalog?.items?.[id]?.name ?? ''),
      ),
    [data.items, catalog],
  );
  // Verified shared icon across tea batches. Counts still come from all owned batches.
  const teaId = catalog?.items?.[94065901]?.faceUrl
    ? 94065901
    : (tea.find(({ id }) => catalog?.items?.[id]?.faceUrl)?.id ?? 94065901);
  const teaCount = useMemo(() => tea.reduce((n, x) => n + x.count, 0), [tea]);

  const supplies = useMemo(
    () => [
      { id: 100, label: materials[100][0], fallbackGroup: 'gold', count: counts.get(100) ?? 0 },
      { id: 101, label: materials[101][0], fallbackGroup: 'silver', count: counts.get(101) ?? 0 },
      { id: 102, label: materials[102][0], fallbackGroup: 'bronze', count: counts.get(102) ?? 0 },
      { id: 104, label: materials[104][0], fallbackGroup: 'aqua', count: counts.get(104) ?? 0 },
      { id: teaId, label: t('account.tea'), fallbackGroup: 'gold', count: teaCount },
      {
        id: 1000,
        label: materials[1000][0],
        fallbackGroup: 'special',
        count: counts.get(1000) ?? 0,
      },
      {
        id: 6999,
        label: materials[6999][0],
        fallbackGroup: 'special',
        count: counts.get(6999) ?? 0,
      },
      {
        id: 7999,
        label: materials[7999][0],
        fallbackGroup: 'special',
        count: counts.get(7999) ?? 0,
      },
    ],
    [counts, teaId, teaCount, t],
  );

  return (
    <>
      {/* 第二行：8 项常备物资单行横排（每项 30×30px 实机道具底框） */}
      <div className="ch-supplies">
        {supplies.map((s) => (
          <div key={s.id} className="ch-supply" title={`${s.label}：${s.count.toLocaleString()}`}>
            <LazyMaterialTile
              id={s.id}
              name={s.label}
              count={null}
              region={data.region}
              revision={revision}
              background={catalog?.items?.[s.id]?.background}
              fallbackGroup={s.fallbackGroup}
              size="sm"
              showLabel={false}
              title={`${s.label}：${s.count.toLocaleString()}`}
            />
            <div className="ch-supply__info">
              <span className="ch-supply__lbl">{s.label}</span>
              <span className="ch-supply__val">{s.count.toLocaleString()}</span>
            </div>
          </div>
        ))}
      </div>

      {/* 第三行：羁绊分布互动标尺 */}
      <div className="ch-bond-strip" role="group" aria-label={t('account.distribution')}>
        <div className="ch-bond-legend">
          <span className="ch-bond-legend__title">{t('account.distribution')}</span>
          {segments.map(({ key, count, percent }) => (
            <button
              key={key}
              type="button"
              className={`ch-bond-pill${bond === key ? ' active' : ''}`}
              data-bond={key}
              aria-pressed={bond === key}
              title={`${t('account.' + key)} · ${percent}%`}
              onClick={() => choose(key)}
            >
              <span
                className="ch-bond-pill__dot"
                style={{ background: BOND_COLORS[key] }}
                aria-hidden="true"
              />
              <span>{t('account.' + key)}</span>
              <b>{count}</b>
            </button>
          ))}
        </div>

        <div className={`ch-bond-bar${bond ? ' filtering' : ''}`}>
          {segments.map(({ key, count, percent }) => {
            if (!count) return null;
            const label = `${t('account.' + key)} · ${count} · ${percent}%`;
            return (
              <button
                key={key}
                type="button"
                className={bond === key ? 'active' : undefined}
                data-bond={key}
                aria-pressed={bond === key}
                aria-label={label}
                title={label}
                style={{ flex: count, background: BOND_COLORS[key] }}
                onClick={() => choose(key)}
              />
            );
          })}
        </div>
      </div>
    </>
  );
}

interface LazyMaterialTileProps {
  id: number;
  name: string;
  count: number | null;
  region: GameDataRegion;
  revision: number;
  background?: string | null;
  fallbackGroup?: string | null;
  size: 'sm' | 'md' | 'lg';
  showLabel?: boolean;
  title?: string;
}

function LazyMaterialTile({
  id,
  name,
  count,
  region,
  revision,
  background,
  fallbackGroup,
  size,
  showLabel,
  title,
}: LazyMaterialTileProps) {
  const anchor = useRef<HTMLDivElement>(null);
  const [iconUrl, setIconUrl] = useState<string | null>(null);
  const attempted = useRef(-1);

  useEffect(() => {
    let alive = true;
    if (iconUrl || attempted.current === revision) return;
    const node = anchor.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting || !alive) return;
      observer.disconnect();
      void resolveMaafgoAssetUrl('item', id, region, revision)
        .then((url) => {
          if (!alive) return;
          attempted.current = revision;
          setIconUrl(url);
        })
        .catch(() => {
          if (alive) setIconUrl(null);
        });
    });
    observer.observe(node);
    return () => {
      alive = false;
      observer.disconnect();
    };
  }, [id, region, revision, iconUrl]);

  return (
    <div ref={anchor} style={{ flex: 'none' }}>
      <MaterialTileFrame
        name={name}
        count={count}
        iconUrl={iconUrl}
        onIconError={() => {
          if (iconUrl) invalidateItemIcon(region, id, iconUrl);
          setIconUrl(null);
        }}
        background={background}
        fallbackGroup={fallbackGroup}
        size={size}
        showLabel={showLabel}
        title={title}
      />
    </div>
  );
}

type FaceSelection = {
  servant: OwnedServant;
  displayName: string;
  frame: FgoServantFrameTier;
  region: GameDataRegion;
  url: string;
  avatarUrl: string | null;
  setUrl: (next: string) => void;
};

interface ServantCardItemProps {
  servant: OwnedServant;
  displayName: string;
  region: GameDataRegion;
  density: ChaldeaDensity;
  onSelect: (selection: FaceSelection) => void;
}

function ServantCardItem({
  servant,
  displayName,
  region,
  density,
  onSelect,
}: ServantCardItemProps) {
  const { t } = useTranslation();
  const hostRef = useRef<HTMLDivElement>(null);
  const [customUrl, setCustomUrl] = useState(
    () => localStorage.getItem('asterloop.face.' + region + '.' + servant.id) ?? '',
  );
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    const node = hostRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!live || !entry.isIntersecting) return;
      observer.disconnect();
      void accountFace(servant.id, region, customUrl)
        .then((value) => {
          if (live) setAvatarUrl(value);
        })
        .catch(() => {
          if (live) setAvatarUrl(null);
        });
    });
    observer.observe(node);
    return () => {
      live = false;
      observer.disconnect();
    };
  }, [servant.id, region, customUrl]);

  const frame = portraitFrame(servant);
  const bBucket = bondBucket(servant.bond_level);
  return (
    <div ref={hostRef}>
      <FgoCardFrame
        frame={frame}
        name={displayName}
        avatarUrl={avatarUrl}
        level={servant.level}
        np={servant.np}
        bond={servant.bond_level}
        bondLimit={servant.bond_limit}
        bondBucket={bBucket}
        hoverTip={false}
        density={density}
        ariaLabel={`${displayName} · ${t('account.portrait')}`}
        onClick={() =>
          onSelect({
            servant,
            displayName,
            frame,
            region,
            url: customUrl,
            avatarUrl,
            setUrl: setCustomUrl,
          })
        }
      />
    </div>
  );
}

function StageThumb({
  id,
  region,
  name,
  url,
}: {
  id: number;
  region: GameDataRegion;
  name: string;
  url?: string;
}) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void accountFace(id, region, url)
      .then((value) => {
        if (live) setSrc(value);
      })
      .catch(() => {
        if (live) setSrc(null);
      });
    return () => {
      live = false;
    };
  }, [id, region, url]);

  return (
    <span className="ch-stage-thumb">
      {src ? (
        <img alt={name} src={src} onError={() => setSrc(null)} />
      ) : (
        <ServantFace id={id} name={name} region={region} size={56} localOnly />
      )}
    </span>
  );
}

function FaceDialog({
  servant,
  displayName,
  frame,
  region,
  url,
  avatarUrl,
  setUrl,
  close,
}: FaceSelection & { close: () => void }) {
  const { t } = useTranslation();
  const [options, setOptions] = useState<FaceOption[] | null>(null);
  const [activeUrl, setActiveUrl] = useState(url);
  const [previewUrl, setPreviewUrl] = useState<string | null>(avatarUrl);

  useEffect(() => {
    let active = true;
    void servantFaceOptions(servant.id, region).then(
      (rows) => {
        if (active) setOptions(rows ?? []);
      },
      () => {
        if (active) setOptions([]);
      },
    );
    return () => {
      active = false;
    };
  }, [servant.id, region]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') close();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [close]);

  function select(next: string) {
    const key = 'asterloop.face.' + region + '.' + servant.id;
    if (next) localStorage.setItem(key, next);
    else localStorage.removeItem(key);
    setActiveUrl(next);
    setUrl(next);
    void accountFace(servant.id, region, next)
      .then((resolved) => setPreviewUrl(resolved))
      .catch(() => {});
  }

  const clsDisplay = getServantClassDisplay(normalizeServantClassKey(servant.class));
  const activeSkills = servant.skills.slice(0, 3);
  const appendSkills = servant.skills.slice(3);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={displayName}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="modal ch-face-modal">
        <div className="modal__head">
          <strong
            style={{
              fontSize: 15,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {displayName}
          </strong>
          <button
            type="button"
            className="btn btn--sm btn--ghost"
            aria-label={t('account.closeFace')}
            onClick={close}
          >
            ✕
          </button>
        </div>

        <div className="modal__body">
          {/* 从者档案摘要 + 主动技能（及追加技能） */}
          <div className="ch-face-hero">
            <div className="ch-face-hero__thumb">
              <FgoCardFrame
                frame={frame}
                name={displayName}
                avatarUrl={previewUrl}
                density="compact"
                ariaLabel={displayName}
              />
            </div>

            <div className="ch-face-hero__meta">
              <div className="ch-face-hero__headline">
                {servant.rarity ?? '—'}★ · {clsDisplay} ·{' '}
                <span className="ch-face-hero__frame">{FRAME_LABELS[frame]}</span>
              </div>
              <div className="ch-face-hero__stats">
                Lv.{servant.level ?? '—'} · NP{servant.np ?? '—'} · {t('account.bond')}{' '}
                {servant.bond_level ?? '—'}/{servant.bond_limit ?? '—'}
                {(servant.grail_count ?? 0) > 0 ? ` · 圣杯 ×${servant.grail_count}` : ''}
              </div>
              <div className="ch-face-skills">
                <span className="ch-face-skills__label">{t('account.skills')}</span>
                {(activeSkills.length ? activeSkills : [null, null, null]).map((lv, idx) => (
                  <span key={idx} className="ch-skill-pill" title={`主动技能 ${idx + 1}`}>
                    {lv ?? '—'}
                  </span>
                ))}
              </div>
              {appendSkills.length > 0 && (
                <div className="ch-face-skills">
                  <span className="ch-face-skills__label">追加</span>
                  {appendSkills.map((lv, idx) => (
                    <span key={idx} className="ch-skill-pill" title={`追加技能 ${idx + 1}`}>
                      {lv ?? '—'}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 灵基阶段 / 灵衣头像切换 */}
          {options?.length ? (
            <div className="ch-face-stages">
              {options.map((o) => {
                const label =
                  o.kind === 'costume'
                    ? o.name || `${t('account.costume')} ${o.id}`
                    : t('account.stage' + o.id, { defaultValue: o.id });
                const isActive = activeUrl === o.url;
                return (
                  <button
                    key={o.kind + o.id}
                    type="button"
                    title={label}
                    className={`ch-stage-btn${isActive ? ' active' : ''}`}
                    aria-pressed={isActive}
                    onClick={() => select(o.url)}
                  >
                    <StageThumb id={servant.id} region={region} name={displayName} url={o.url} />
                    <span className="ch-stage-btn__label">{label}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <p style={{ margin: '4px 0', fontSize: 13, color: 'var(--text-secondary)' }}>
              {t(options ? 'account.faceMissing' : 'account.busy')}
            </p>
          )}
        </div>

        <div className="modal__foot">
          <button type="button" className="btn btn--sm" onClick={() => select('')}>
            {t('account.resetFace')}
          </button>
          <button type="button" className="btn btn--sm btn--primary" onClick={close}>
            完成
          </button>
        </div>
      </div>
    </div>
  );
}

interface ServantsWallProps {
  data: AccountSnapshot;
  catalog: BattleDisplayCatalog | null;
  bond: string;
  density: ChaldeaDensity;
  search: string;
  cls: string[];
  stars: string;
  grand: boolean;
  ascending: boolean;
  sort: AccountSort;
}

function ServantsWall({
  data,
  catalog,
  bond,
  density,
  search,
  cls,
  stars,
  grand,
  ascending,
  sort,
}: ServantsWallProps) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<FaceSelection | null>(null);

  const rows = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return accountGridRows(
      data.servants,
      normalizeServantClassKey,
      grand,
      sort,
      ascending,
      (s, key) => {
        if (
          (bond && bondBucket(s.bond_level) !== bond) ||
          (cls.length && !cls.includes(key)) ||
          (stars && String(s.rarity) !== stars)
        )
          return false;
        const meta = catalog?.servants[s.id];
        return (
          !keyword ||
          [s.name, s.id, s.collection_no, meta?.name, meta?.nameJp, ...(meta?.aliases ?? [])]
            .join(' ')
            .toLowerCase()
            .includes(keyword)
        );
      },
    );
  }, [data, catalog, search, cls, stars, sort, bond, grand, ascending]);

  return (
    <>
      {selected && <FaceDialog {...selected} close={() => setSelected(null)} />}
      {rows.length > 0 ? (
        <div className="svt-grid" data-density={density}>
          {rows.map((s) => (
            <ServantCardItem
              key={s.id}
              servant={s}
              displayName={catalog?.servants[s.id]?.name || s.name}
              region={data.region}
              density={density}
              onSelect={setSelected}
            />
          ))}
        </div>
      ) : (
        <div className="ch-empty-gallery">{t('account.none')}</div>
      )}
    </>
  );
}

interface ItemsWallProps {
  expanded: boolean;
  setExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  revision: number;
  data: AccountSnapshot;
  catalog: BattleDisplayCatalog | null;
  density: ChaldeaDensity;
  search: string;
  category: string;
  sort: string;
}

function ItemsWall({
  expanded,
  setExpanded,
  data,
  catalog,
  revision,
  density,
  search,
  category,
  sort,
}: ItemsWallProps) {
  const { t } = useTranslation();

  const keyword = search.trim().toLowerCase();

  const sections = [
    ['special'],
    ['gold'],
    ['silver'],
    ['bronze'],
    ['secret', 'magic', 'gem'],
    ['piece'],
    ['other'],
  ];

  const rows = useMemo(
    () =>
      data.items
        .map((row) => ({ ...row, ...materialInfo(row.id, catalog?.items?.[row.id]?.name) }))
        .filter(
          (r) =>
            (!category || r.group === category) &&
            (r.label.toLowerCase().includes(keyword) || String(r.id).includes(keyword)),
        )
        .sort(
          (a, b) =>
            (sort === 'quantity'
              ? b.count - a.count
              : materialGroups.indexOf(a.group) - materialGroups.indexOf(b.group)) || a.id - b.id,
        ),
    [data.items, catalog, category, keyword, sort],
  );

  if (!rows.length) {
    return <div className="ch-empty-gallery">{t('account.none')}</div>;
  }

  return (
    <>
      {(sort === 'quantity' ? [Array.from<string>(materialGroups)] : sections).map((groups) => {
        const list = rows.filter((row) => groups.includes(row.group));
        if (!list.length) return null;
        const misc = groups[0] === 'other' && !keyword && !category;
        const title = groups.map((k) => t('account.' + k)).join(' · ');
        return (
          <section key={groups[0]} className="mat-section">
            {sort !== 'quantity' && (
              <div className="mat-section__head">
                {misc ? (
                  <button
                    type="button"
                    className="btn btn--sm ch-mat-toggle"
                    aria-expanded={expanded}
                    onClick={() => setExpanded((v) => !v)}
                  >
                    {expanded ? '▾' : '▸'} {title} {list.length}
                  </button>
                ) : (
                  <>
                    <span>{title}</span>
                    <span className="ch-mat-count">{list.length}</span>
                  </>
                )}
                <span className="mat-section__line" aria-hidden="true" />
              </div>
            )}
            {(!misc || expanded) && (
              <div className="mat-grid" data-density={density}>
                {list.map((r) => (
                  <LazyMaterialTile
                    key={r.id}
                    id={r.id}
                    name={r.label}
                    count={r.count}
                    region={data.region}
                    revision={revision}
                    background={catalog?.items?.[r.id]?.background}
                    fallbackGroup={r.group}
                    size={density === 'compact' ? 'md' : 'lg'}
                    showLabel={density === 'large'}
                  />
                ))}
              </div>
            )}
          </section>
        );
      })}
    </>
  );
}

const classIcons = import.meta.glob<string>('../../assets/servant-classes/*.png', {
  eager: true,
  import: 'default',
});

function ClassFilter({
  choices,
  selected,
  change,
}: {
  choices: string[];
  selected: string[];
  change: (keys: string[]) => void;
}) {
  const { t } = useTranslation();
  const host = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!host.current?.contains(e.target as Node)) close();
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open, close]);
  useLayoutEffect(() => {
    if (!open) return;
    const panel = host.current?.querySelector<HTMLElement>('.ch-classes');
    panel?.querySelector('button')?.focus({ preventScroll: true });
    panel?.scrollIntoView({ block: 'nearest' });
  }, [open]);
  const icon = (key: string) => {
    const url = classIcons['../../assets/servant-classes/' + key + '.png'];
    return url ? (
      <img key={key} src={url} alt="" />
    ) : (
      <span key={key}>{getServantClassDisplay(key).slice(0, 2)}</span>
    );
  };
  const label = selected.length
    ? selected.map(getServantClassDisplay).join(', ')
    : t('account.classes');
  return (
    <div
      className="ch-class-filter"
      ref={host}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation();
          close();
          return;
        }
        const delta = (
          { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -5, ArrowDown: 5 } as Record<string, number>
        )[e.key];
        if (!delta) return;
        const buttons = Array.from(
          e.currentTarget.querySelectorAll<HTMLButtonElement>('.ch-classes-grid button'),
        );
        const i = buttons.indexOf(e.target as HTMLButtonElement);
        if (i >= 0) {
          e.preventDefault();
          buttons[i + delta]?.focus();
        }
      }}
    >
      <button
        ref={trigger}
        type="button"
        className="btn"
        aria-expanded={open}
        aria-label={label}
        title={label}
        onClick={() => setOpen(!open)}
      >
        {selected.length ? selected.slice(0, 3).map(icon) : label}
        {selected.length > 3 && '+' + (selected.length - 3)}
      </button>
      {open && (
        <div className="ch-classes" role="group" aria-label={t('account.classes')}>
          <div className="ch-classes-grid">
            {choices.map((key) => {
              const on = selected.includes(key);
              const name = getServantClassDisplay(key);
              return (
                <button
                  type="button"
                  key={key}
                  aria-label={name}
                  title={name}
                  aria-pressed={on}
                  onClick={() =>
                    change(on ? selected.filter((x) => x !== key) : [...selected, key])
                  }
                >
                  {icon(key)}
                </button>
              );
            })}
          </div>
          <button type="button" className="btn btn--sm" onClick={() => change([])}>
            {t('armilla.reset')}
          </button>
          <button type="button" className="btn btn--sm" onClick={close}>
            {t('account.closeFace')}
          </button>
        </div>
      )}
    </div>
  );
}
