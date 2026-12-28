import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ClipboardPaste,
  ExternalLink,
  Package,
  FileUp,
  FolderOpen,
  Play,
  Settings2,
} from 'lucide-react';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { openUrl } from '@tauri-apps/plugin-opener';
import { open } from '@tauri-apps/plugin-dialog';

import { useAppStore } from '@/stores/appStore';
import { isTauri } from '@/utils/paths';
import { accountTools, useAccountLibrary, type AccountTools } from '@/services/accountLibrary';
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
  type GameDataRegion,
  type BattleDisplayCatalog,
} from '@/services/maafgoFarmingService';
import { compareBond, materialInfo, type AccountSnapshot } from '@/utils/accountLibrary';
import { materialGroups, materials } from '@/utils/accountMaterials';
import { FeaturePageShell } from './FeaturePageShell';
import {
  ServantFace,
  getServantClassDisplay,
  normalizeServantClassKey,
} from './ServantPickerModal';

export function AccountLibraryPage() {
  const region = useAppStore((s) => {
    const inst = s.getActiveInstance();
    return resolveGameDataRegion(
      (inst && s.selectedResource[inst.id]) ||
        inst?.resourceName ||
        s.projectInterface?.resource[0]?.name,
    );
  });
  return <Library key={region} region={region} />;
}

function Library({ region }: { region: GameDataRegion }) {
  const { t } = useTranslation();
  const { snapshot, importFile, importClipboard, loading, stage, error } =
    useAccountLibrary(region);
  const [tools, setTools] = useState<AccountTools | null>(null);
  const [settings, setSettings] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const revision = useSyncExternalStore(subscribeBattleCatalog, getBattleCatalogRevision);
  const [catalog, setCatalog] = useState<BattleDisplayCatalog | null>(null);
  const [view, setView] = useState<'servants' | 'items'>('servants');
  const [bond, setBond] = useState('');
  const running = useRef(false);
  const desktop = isTauri();

  useEffect(() => {
    if (!desktop) return;
    void accountTools('read')
      .then((paths) => {
        setTools(paths);
        if (!paths.script) setSettings(true);
      })
      .catch(() => setMessage(t('account.toolError')));
    ensureBackgroundGameDataRefresh(region);
  }, [desktop, region, t]);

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

  const perform = useCallback(
    async (
      action: 'clipboard' | 'file' | 'latest' | 'launch' | 'script' | 'directory' | 'clear',
      path?: string,
    ) => {
      if (running.current || loading) return;
      running.current = true;
      setBusy(true);
      setMessage('');
      try {
        if (action === 'clipboard') {
          await importClipboard();
        } else if (action === 'file' || action === 'latest') {
          const file =
            action === 'file'
              ? (path ?? (await open({ multiple: false, directory: false })))
              : undefined;
          if (action === 'file' && !file) return;
          await importFile(file ?? undefined);
        } else {
          setTools(await accountTools(action));
          if (action === 'launch') setMessage(t('account.started'));
        }
      } catch (error) {
        if (error === 'clipboardEmpty' || error === 'clipboardDenied' || error === 'tooLarge') {
          setMessage(t('account.' + error));
          return;
        }
        const key =
          error === 'region'
            ? 'wrongRegion'
            : error === 'directory'
              ? 'badDirectory'
              : error === 'empty'
                ? 'emptyDirectory'
                : action === 'clipboard' || action === 'file' || action === 'latest'
                  ? 'invalid'
                  : 'toolError';
        setMessage(t('account.' + key));
      } finally {
        running.current = false;
        setBusy(false);
      }
    },
    [loading, importFile, importClipboard, t],
  );

  useEffect(() => {
    if (!desktop) return;
    let alive = true;
    const listener = getCurrentWebviewWindow().onDragDropEvent(({ payload }) => {
      if (!alive || payload.type !== 'drop') return;
      if (payload.paths.length === 1) void perform('file', payload.paths[0]);
      else setMessage(t('account.oneFile'));
    });
    return () => {
      alive = false;
      void listener.then((off) => off()).catch(() => {});
    };
  }, [desktop, perform, t]);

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
  const disabled = busy || loading || !desktop;
  return (
    <FeaturePageShell
      title={t('account.title')}
      testId="account-library-page"
      hideFooter
      main={
        <div className="flex flex-col gap-3 text-text-primary">
          <section className="mg-card px-4 py-3 space-y-3">
            <div className="flex items-center flex-wrap gap-x-3 gap-y-1">
              <h2 className="font-semibold text-base">{t('account.title')}</h2>
              <span className="mg-badge">{region}</span>
              {snapshot && (
                <>
                  <span className="text-sm text-text-secondary">
                    {t('account.summary', {
                      servants: snapshot.servants.length,
                      items: snapshot.items.length,
                    })}
                  </span>
                  <span className="text-xs text-text-muted ml-auto">
                    {t('account.last')} {new Date(snapshot.importedAt).toLocaleString()}
                  </span>
                </>
              )}
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                className="mg-btn mg-btn--primary"
                disabled={disabled}
                onClick={() => void perform('clipboard')}
              >
                <ClipboardPaste size={16} />
                {t('account.clipboard')}
              </button>
              <div className="relative" ref={menuBox}>
                <button
                  ref={trigger}
                  className="mg-btn"
                  disabled={disabled}
                  aria-expanded={menu}
                  onClick={() => setMenu(!menu)}
                >
                  <FileUp size={16} />
                  {t('account.import')} ▾
                </button>
                {menu && (
                  <div className="absolute left-0 top-full mt-1 z-50 rounded-md border border-border bg-bg-primary shadow-lg p-1 w-48 text-[13px]">
                    <button
                      className="flex gap-2 items-center w-full hover:bg-bg-hover rounded p-2"
                      disabled={disabled}
                      onClick={() => {
                        setMenu(false);
                        void perform('file');
                      }}
                    >
                      <FileUp size={15} />
                      {t('account.pickFile')}
                    </button>
                    <button
                      className="flex gap-2 items-center w-full hover:bg-bg-hover rounded p-2"
                      disabled={disabled}
                      title={tools?.directory ?? undefined}
                      onClick={() => {
                        setMenu(false);
                        if (tools?.directory) void perform('latest');
                        else setSettings(true);
                      }}
                    >
                      <FolderOpen size={15} />
                      {t('account.latest')}
                    </button>
                  </div>
                )}
              </div>
              <button
                className="mg-btn"
                disabled={disabled}
                title={tools?.script ?? undefined}
                onClick={() => (tools?.script ? void perform('launch') : setSettings(true))}
              >
                <Play size={15} />
                {t('account.launch')}
              </button>
              <button
                className="mg-btn mg-btn--ghost"
                disabled={disabled}
                aria-expanded={settings}
                onClick={() => setSettings(!settings)}
              >
                <Settings2 size={16} />
                {t('account.tools')}
              </button>
            </div>
            {settings && (
              <div className="border-t border-border pt-2 text-[13px] text-text-secondary space-y-2">
                <strong>{t('account.guide')}</strong>
                <ol className="list-decimal pl-5 space-y-1">
                  {['step1', 'step2', 'step3'].map((k) => (
                    <li key={k}>{t('account.' + k)}</li>
                  ))}
                </ol>
                <button
                  className="mg-btn mg-btn--sm"
                  disabled={!desktop}
                  onClick={() =>
                    void openUrl('https://github.com/L-Molish/PaperMoon-FGOHelper/releases').catch(
                      () => setMessage(t('account.openError')),
                    )
                  }
                >
                  <ExternalLink size={14} />
                  {t('account.paperMoon')}
                </button>
                <p>{t('account.privacy')}</p>
                {(['script', 'directory'] as const).map((key) => (
                  <div key={key} className="flex items-center gap-2">
                    <button
                      className="mg-btn mg-btn--sm"
                      disabled={disabled}
                      onClick={() => void perform(key)}
                    >
                      {t('account.' + key)}
                    </button>
                    <span className="truncate" title={tools?.[key] ?? undefined}>
                      {tools?.[key] || t('account.notSet')}
                    </span>
                  </div>
                ))}
                {(tools?.script || tools?.directory) && (
                  <button
                    className="mg-btn mg-btn--ghost mg-btn--sm"
                    disabled={disabled}
                    onClick={() => void perform('clear')}
                  >
                    {t('account.clear')}
                  </button>
                )}
              </div>
            )}
            {loading ? (
              <div role="status" className="text-xs text-text-secondary">
                {t('account.' + (stage || 'busy'))} · {t('account.background')}
                <progress
                  className="block w-full h-1.5 mt-2 accent-accent"
                  aria-label={t('account.busy')}
                />
              </div>
            ) : (
              (busy || message || error || stage) && (
                <p role="status" className="text-[13px] text-text-secondary">
                  {busy ? t('account.busy') : message || t('account.' + (error || stage))}
                </p>
              )
            )}
            <FaceMeter region={region} />
          </section>
          {snapshot && (
            <Overview
              revision={revision}
              data={snapshot}
              catalog={catalog}
              bond={bond}
              choose={(key) => {
                setView('servants');
                setBond(bond === key && view === 'servants' ? '' : key);
              }}
            />
          )}
          {snapshot ? (
            <section className="mg-card p-3">
              <div className="mg-seg mb-3">
                {(['servants', 'items'] as const).map((k) => (
                  <button
                    key={k}
                    className="mg-seg__item"
                    data-active={view === k}
                    aria-pressed={view === k}
                    onClick={() => setView(k)}
                  >
                    {t('account.' + k)} · {snapshot[k].length}
                  </button>
                ))}
              </div>
              {view === 'servants' ? (
                <Servants bond={bond} data={snapshot} catalog={catalog} />
              ) : (
                <Items revision={revision} data={snapshot} catalog={catalog} />
              )}
            </section>
          ) : (
            <section className="mg-card py-12 px-6 text-center text-sm text-text-secondary">
              <FileUp size={26} className="mx-auto mb-3 text-text-muted" />
              <p>{t(!desktop ? 'account.desktop' : loading ? 'account.busy' : 'account.empty')}</p>
              <p className="mt-2 text-xs text-text-muted">{t('account.privacy')}</p>
            </section>
          )}
        </div>
      }
    />
  );
}

interface ViewProps {
  data: AccountSnapshot;
  catalog: BattleDisplayCatalog | null;
}

const buckets = ['maxBond', 'highBond', 'nineBond', 'otherBond'] as const;
function groupOf(n: number | null) {
  return n === 15
    ? 'maxBond'
    : n != null && n >= 10
      ? 'highBond'
      : n === 9
        ? 'nineBond'
        : 'otherBond';
}
const colors = {
  maxBond: 'text-amber-700 dark:text-amber-300',
  highBond: 'text-accent',
  nineBond: 'text-emerald-700 dark:text-emerald-300',
  otherBond: 'text-text-secondary',
};
function Overview({
  revision,
  data,
  catalog,
  bond,
  choose,
}: ViewProps & { revision: number; bond: string; choose: (key: string) => void }) {
  const { t } = useTranslation();
  const counts = new Map(data.items.map((i) => [i.id, i.count]));
  const tea = data.items.filter(
    ({ id }) =>
      materials[id]?.[0] === '占星茶壶' ||
      /占星茶壶|星見のティーポット/.test(catalog?.items?.[id]?.name ?? ''),
  );
  const teaId = tea[0]?.id ?? 94065901;
  return (
    <section className="mg-card p-3 space-y-3">
      <div className="grid grid-cols-4 xl:grid-cols-8 gap-2">
        {[100, 101, 102, 104, teaId, 1000, 6999, 7999].map((id) => {
          const label = id === teaId ? t('account.tea') : materials[id][0];
          return (
            <div
              key={id}
              className="flex items-center gap-1.5 rounded-md bg-bg-secondary px-1.5 py-2"
            >
              <ItemIcon revision={revision} id={id} label={label} region={data.region} />
              <div className="min-w-0">
                <div className="truncate text-xs text-text-secondary" title={label}>
                  {label}
                </div>
                <strong className="tabular-nums text-base">
                  {(id === teaId
                    ? tea.reduce((n, x) => n + x.count, 0)
                    : (counts.get(id) ?? 0)
                  ).toLocaleString()}
                </strong>
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-2 items-center text-[13px]">
        <span className="text-text-secondary mr-1">{t('account.distribution')}</span>
        {buckets.map((key) => (
          <button
            key={key}
            aria-pressed={key === bond}
            className={
              'rounded-full px-3 py-1 border cursor-pointer hover:bg-bg-hover ' +
              (key === bond ? 'border-accent bg-bg-secondary ' : 'border-border ') +
              colors[key]
            }
            onClick={() => choose(key)}
          >
            {t('account.' + key)}{' '}
            <b className="ml-2 tabular-nums">
              {data.servants.filter((s) => groupOf(s.bond_level) === key).length}
            </b>
          </button>
        ))}
      </div>
    </section>
  );
}
function Portrait({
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
  const ref = useRef<HTMLSpanElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      void accountFace(id, region, url)
        .then((value) => {
          if (live) setSrc(value);
        })
        .catch(() => {
          if (live) setSrc(null);
        });
    });
    observer.observe(ref.current!);
    return () => {
      live = false;
      observer.disconnect();
    };
  }, [id, region, url]);
  return (
    <span ref={ref} className="block size-[60px] overflow-hidden rounded">
      {src ? (
        <img className="size-full object-cover" alt={name} src={src} onError={() => setSrc(null)} />
      ) : (
        <ServantFace id={id} name={name} region={region} size={60} localOnly />
      )}
    </span>
  );
}

function AccountPortrait({
  id,
  region,
  name,
}: {
  id: number;
  region: GameDataRegion;
  name: string;
}) {
  const { t } = useTranslation();
  const key = 'asterloop.face.' + region + '.' + id;
  const [url, setUrl] = useState(() => localStorage.getItem(key) ?? '');
  const dialog = useRef<HTMLDialogElement>(null);
  const [options, setOptions] = useState<FaceOption[] | null>(null);
  function show() {
    dialog.current?.showModal();
    setOptions(null);
    void servantFaceOptions(id, region)
      .then((rows) => setOptions(rows ?? []))
      .catch(() => setOptions([]));
  }
  function select(next: string) {
    if (next) localStorage.setItem(key, next);
    else localStorage.removeItem(key);
    setUrl(next);
    dialog.current?.close();
  }
  return (
    <>
      <button
        type="button"
        className="shrink-0 cursor-pointer rounded hover:ring-2 ring-accent"
        onClick={show}
        title={t('account.portrait')}
        aria-label={name + ' · ' + t('account.portrait')}
      >
        <Portrait key={url} id={id} name={name} region={region} url={url} />
      </button>
      <dialog
        ref={dialog}
        aria-label={t('account.portrait')}
        className="m-auto rounded-lg bg-bg-primary text-text-primary border border-border p-4 w-[370px] max-h-[70vh] shadow-xl backdrop:bg-black/30"
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close();
        }}
      >
        <div className="flex justify-between items-center gap-2">
          <strong className="truncate">{name}</strong>
          <button
            className="mg-btn mg-btn--ghost mg-btn--sm"
            onClick={() => dialog.current?.close()}
          >
            {t('account.closeFace')}
          </button>
        </div>
        {options?.length ? (
          <div className="grid grid-cols-4 gap-2 my-3">
            {options.map((o) => {
              const label =
                o.kind === 'costume'
                  ? o.name || t('account.costume') + ' ' + o.id
                  : t('account.stage' + o.id, { defaultValue: o.id });
              return (
                <button
                  key={o.kind + o.id}
                  title={label}
                  className="grid justify-items-center p-1 rounded hover:bg-bg-hover aria-pressed:ring-2 ring-accent cursor-pointer"
                  aria-pressed={url === o.url}
                  onClick={() => select(o.url)}
                >
                  <Portrait id={id} region={region} name={name} url={o.url} />
                  <span className="text-xs truncate w-full mt-1">{label}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="my-3 text-sm">{t(options ? 'account.faceMissing' : 'account.busy')}</p>
        )}
        <button className="mg-btn w-full" onClick={() => select('')}>
          {t('account.resetFace')}
        </button>
      </dialog>
    </>
  );
}

function Servants({ data, catalog, bond }: ViewProps & { bond: string }) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [cls, setCls] = useState('');
  const [grand, setGrand] = useState(false);
  const [grail, setGrail] = useState('allGrails');
  const [stars, setStars] = useState('');
  const [sort, setSort] = useState('bondDesc');

  const classes = [...new Set(data.servants.map((s) => normalizeServantClassKey(s.class)))].filter(
    Boolean,
  );
  const rows = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return data.servants
      .filter((s) => {
        if (
          (grand && !s.is_grand) ||
          (grail === 'fed' && !s.grail_count) ||
          (grail === 'unfed' && !!s.grail_count) ||
          (grail === 'hundred' && s.level !== 100) ||
          (grail === 'beyond' && ((s.level ?? 0) < 102 || (s.level ?? 0) > 118)) ||
          (grail === 'capped' && s.level !== 120) ||
          (bond && groupOf(s.bond_level) !== bond) ||
          (cls && normalizeServantClassKey(s.class) !== cls) ||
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
      })
      .sort((a, b) => {
        const byNo = (a.collection_no ?? a.id) - (b.collection_no ?? b.id);
        if (sort === 'number') return byNo;
        if (sort === 'level') return (b.level ?? -1) - (a.level ?? -1) || byNo;
        if (sort === 'stars') return (b.rarity ?? -1) - (a.rarity ?? -1) || byNo;
        return compareBond(a, b, sort === 'bondAsc') || byNo;
      });
  }, [data, catalog, search, cls, stars, sort, bond, grand, grail]);

  return (
    <>
      <div className="flex items-center gap-2 flex-wrap mb-3">
        <input
          type="search"
          className="mg-input grow min-w-36"
          placeholder={t('account.search')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="mg-select"
          aria-label={t('account.classes')}
          value={cls}
          onChange={(e) => setCls(e.target.value)}
        >
          <option value="">{t('account.classes')}</option>
          {classes.map((c) => (
            <option key={c} value={c}>
              {getServantClassDisplay(c)}
            </option>
          ))}
        </select>
        <select
          className="mg-select"
          aria-label={t('account.allStars')}
          value={stars}
          onChange={(e) => setStars(e.target.value)}
        >
          <option value="">{t('account.allStars')}</option>
          {[5, 4, 3, 2, 1, 0].map((n) => (
            <option key={n} value={n}>
              {n}★
            </option>
          ))}
        </select>
        <select
          className="mg-select"
          value={grail}
          aria-label={t('account.allGrails')}
          onChange={(e) => setGrail(e.target.value)}
        >
          {['allGrails', 'fed', 'hundred', 'beyond', 'capped', 'unfed'].map((k) => (
            <option key={k} value={k}>
              {t('account.' + k)}
            </option>
          ))}
        </select>
        <button
          className={'mg-btn ' + (grand ? 'mg-btn--primary' : '')}
          aria-pressed={grand}
          onClick={() => setGrand(!grand)}
        >
          {t('account.grand')}
        </button>
        <select
          className="mg-select"
          aria-label={t('account.sort')}
          value={sort}
          onChange={(e) => setSort(e.target.value)}
        >
          {['bondDesc', 'bondAsc', 'level', 'number', 'stars'].map((k) => (
            <option key={k} value={k}>
              {t('account.' + k)}
            </option>
          ))}
        </select>
      </div>
      <div className="grid gap-2 grid-cols-[repeat(auto-fill,minmax(min(100%,216px),1fr))]">
        {rows.map((s) => (
          <article
            key={s.id}
            className="al-owned flex items-center gap-2.5 p-2 rounded-md"
            data-tier={
              s.is_grand
                ? 'grand'
                : s.grail_count
                  ? (s.level ?? 0) >= 120
                    ? 'full'
                    : 'fed'
                  : (s.rarity ?? 0)
            }
          >
            <AccountPortrait id={s.id} name={s.name} region={data.region} />
            <div className="min-w-0 text-[12px] text-text-secondary tabular-nums leading-[18px]">
              <h3 className="truncate font-semibold text-[13px] text-text-primary" title={s.name}>
                {catalog?.servants[s.id]?.name || s.name}
              </h3>
              <div className="flex gap-1 flex-wrap">
                {s.is_grand && <b className="al-crown">{t('account.grand')}</b>}
                {!!s.grail_count && (
                  <b className="al-cup">{t('account.grails', { count: s.grail_count })}</b>
                )}
              </div>
              <div>
                Lv.{s.level ?? '—'} · NP
                {s.np ?? '—'}
              </div>
              <div className={colors[groupOf(s.bond_level)]}>
                {t('account.bond')} {s.bond_level ?? '—'}/{s.bond_limit ?? '—'}
              </div>
              <div>
                {t('account.skills')} {s.skills.map((n) => n ?? '—').join('/')}
              </div>
            </div>
          </article>
        ))}
      </div>
      {!rows.length && (
        <p className="text-center text-sm py-6 text-text-muted">{t('account.none')}</p>
      )}
    </>
  );
}

function FaceMeter({ region }: { region: GameDataRegion }) {
  const { t } = useTranslation();
  const { done, total } = useSyncExternalStore(subscribeFaces, () => faceProgress(region));
  if (done >= total) return null;
  return (
    <div className="text-xs text-text-secondary tabular-nums">
      <div className="flex justify-between">
        <span>{t('account.faces')}</span>
        <span>
          {done} / {total} · {Math.floor((done * 100) / total)}%
        </span>
      </div>
      <progress
        className="block w-full h-1.5 mt-1 accent-accent"
        aria-label={t('account.faces')}
        value={done}
        max={total}
      />
    </div>
  );
}
function ItemIcon({
  id,
  label,
  region,
  revision,
}: {
  revision: number;
  id: number;
  label: string;
  region: GameDataRegion;
}) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting || !alive) return;
      observer.disconnect();
      void resolveMaafgoAssetUrl('item', id, region, undefined, false)
        .then((url) => {
          if (alive) setSrc(url);
        })
        .catch(() => {
          if (alive) setSrc(null);
        });
    });
    observer.observe(anchor.current!);
    return () => {
      alive = false;
      observer.disconnect();
    };
  }, [id, region, revision]);
  return (
    <span ref={anchor} className="block size-9 shrink-0">
      {src ? (
        <img src={src} alt="" width={36} height={36} onError={() => setSrc(null)} />
      ) : (
        <span title={label} className="grid place-items-center size-9 text-text-muted">
          <Package size={20} />
        </span>
      )}
    </span>
  );
}

function Items({ data, catalog, revision }: ViewProps & { revision: number }) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState('standard');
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
  const rows = data.items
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
    );
  return (
    <>
      <div className="flex gap-2 flex-wrap mb-3">
        <input
          type="search"
          className="mg-input grow min-w-36"
          placeholder={t('account.searchItem')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="mg-select"
          aria-label={t('account.categories')}
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">{t('account.categories')}</option>
          {materialGroups.map((k) => (
            <option key={k} value={k}>
              {t('account.' + k)}
            </option>
          ))}
        </select>
        <select
          className="mg-select"
          aria-label={t('account.sort')}
          value={sort}
          onChange={(e) => setSort(e.target.value)}
        >
          <option value="standard">{t('account.standard')}</option>
          <option value="quantity">{t('account.quantity')}</option>
        </select>
      </div>
      {(sort === 'quantity' ? [Array.from<string>(materialGroups)] : sections).map((groups) => {
        const list = rows.filter((row) => groups.includes(row.group));
        if (!list.length) return null;
        const misc = groups[0] === 'other' && !keyword && !category;
        const title = groups.map((k) => t('account.' + k)).join(' · ');
        return (
          <section key={groups[0]} className="mb-4">
            {sort !== 'quantity' && (
              <h3 className="text-[13px] font-semibold mb-2 flex gap-2 items-center">
                {misc ? (
                  <button
                    className="mg-btn mg-btn--sm"
                    aria-expanded={expanded}
                    onClick={() => setExpanded(!expanded)}
                  >
                    {expanded ? '▾' : '▸'} {title}
                  </button>
                ) : (
                  title
                )}
                <span className="text-text-muted font-normal">{list.length}</span>
              </h3>
            )}
            {(!misc || expanded) && (
              <div className="grid gap-1.5 grid-cols-[repeat(auto-fill,minmax(112px,1fr))]">
                {list.map((r) => (
                  <article
                    key={r.id}
                    className="rounded-md border border-border bg-bg-secondary px-2 py-1.5"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <ItemIcon
                        revision={revision}
                        id={r.id}
                        label={r.label}
                        region={data.region}
                      />
                      <strong className="text-sm tabular-nums">{r.count.toLocaleString()}</strong>
                    </div>
                    <div title={r.label} className="truncate text-xs mt-1 text-text-secondary">
                      {r.label}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        );
      })}
      {!rows.length && (
        <p className="text-center text-sm py-6 text-text-muted">{t('account.none')}</p>
      )}
    </>
  );
}
