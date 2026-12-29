import { useEffect, useRef, useState } from 'react';
import { Ban, Check, Sparkles, UserRound } from 'lucide-react';
import { useAppStore } from '@/stores/appStore';
import {
  ensureBackgroundGameDataRefresh,
  getAppleShortLabel,
  getBattleCatalogRevision,
  getEquipDisplayName,
  getServantDisplayName,
  isInvalidEquipId,
  isInvalidServantId,
  loadBattleCatalog,
  normalizeSchemeSlots,
  PERSONAL_APPLE_OPTIONS,
  resolveGameDataRegion,
  resolveMaafgoAssetUrl,
  subscribeBattleCatalog,
  type AppleCaseName,
  type BattleSchemeSummary,
  type GameDataRegion,
  type UnifiedBondPolicyState,
} from '@/services/maafgoFarmingService';

interface MaafgoAssetImgProps {
  kind: 'apple' | 'servant' | 'equip' | 'mystic';
  id: string | number | null | undefined;
  alt: string;
  region?: GameDataRegion;
  revision?: number;
  className?: string;
  fallback?: React.ReactNode;
}

/**
 * 复用 MaaFGO 真实图标资源（本地随包 -> 区服磁盘缓存 -> 按需联网补图）：
 * 仅在存在真实图片时渲染 <img>；缺图或未匹配 ID 时展示清晰 fallback（绝不伪造头像）。
 */
export function MaafgoAssetImg({
  kind,
  id,
  alt,
  region,
  revision,
  className,
  fallback = null,
}: MaafgoAssetImgProps) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setFailed(false);
    if (id === null || id === undefined || id === '') {
      setSrc(null);
      return;
    }
    void resolveMaafgoAssetUrl(kind, id, region, revision).then((url) => {
      if (active) setSrc(url);
    });
    return () => {
      active = false;
    };
  }, [kind, id, region, revision]);

  if (!src || failed) {
    return <>{fallback}</>;
  }

  return (
    <img src={src} alt={alt} className={className} loading="lazy" onError={() => setFailed(true)} />
  );
}

const APPLE_FALLBACK_META: Record<AppleCaseName, { kind: string; char: string }> = {
  none: { kind: 'no', char: '无' },
  gold: { kind: 'gold', char: '金' },
  silver: { kind: 'silver', char: '银' },
  copper: { kind: 'bronze', char: '铜' },
  blue: { kind: 'blue', char: '蓝' },
};

interface ApplePopoverPickerProps {
  value: AppleCaseName;
  onChange: (value: AppleCaseName) => void;
  disabled?: boolean;
  testIdPrefix: 'footer' | 'confirm';
}

/**
 * 苹果选择触发器 + 向上展开浮层（底座与确认弹窗共用，z-index: 90）：
 * 仅含「不用、金苹果、银苹果、铜苹果、蓝苹果」，图标直连真实 FGO 原图，严禁圣晶石。
 */
export function ApplePopoverPicker({
  value,
  onChange,
  disabled = false,
  testIdPrefix,
}: ApplePopoverPickerProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  const currentOpt =
    PERSONAL_APPLE_OPTIONS.find((item) => item.value === value) ?? PERSONAL_APPLE_OPTIONS[0];

  const renderAppleIcon = (opt: (typeof PERSONAL_APPLE_OPTIONS)[number]) => {
    const meta = APPLE_FALLBACK_META[opt.value];
    if (!opt.assetId) {
      return (
        <span className="apple-icon" data-kind={meta.kind}>
          <Ban className="w-2.5 h-2.5" />
        </span>
      );
    }
    return (
      <span className="apple-img-wrap">
        <MaafgoAssetImg
          kind="apple"
          id={opt.assetId}
          alt={opt.label}
          className="apple-img"
          fallback={
            <span className="apple-icon" data-kind={meta.kind}>
              {meta.char}
            </span>
          }
        />
      </span>
    );
  };

  return (
    <div className="apple-picker" ref={rootRef}>
      <button
        type="button"
        data-testid={`${testIdPrefix}-apple-trigger`}
        data-apple-value={value}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`apple-trigger${testIdPrefix === 'confirm' ? ' apple-trigger--sm' : ''}`}
      >
        {renderAppleIcon(currentOpt)}
        <span>{getAppleShortLabel(value)}</span>
        <span
          aria-hidden="true"
          style={{ fontSize: 10, color: 'var(--text-muted)', lineHeight: 1 }}
        >
          {open ? '▴' : '▾'}
        </span>
      </button>

      <div
        role="listbox"
        aria-label="选择体力恢复苹果"
        data-testid={`${testIdPrefix}-apple-popover`}
        className={`apple-popover${testIdPrefix === 'confirm' ? ' apple-popover--right' : ''}${open ? ' open' : ''}`}
      >
        {PERSONAL_APPLE_OPTIONS.map((opt) => {
          const selected = opt.value === value;
          return (
            <button
              key={opt.value}
              type="button"
              role="option"
              aria-selected={selected}
              data-testid={`${testIdPrefix}-apple-opt-${opt.value}`}
              data-selected={selected ? 'true' : 'false'}
              onClick={() => {
                onChange(opt.value);
                setOpen(false);
              }}
              className={`apple-opt${selected ? ' active' : ''}`}
            >
              {renderAppleIcon(opt)}
              <span>{opt.label}</span>
              {selected && <Check className="w-3.5 h-3.5 apple-opt__check" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface TeapotToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  testId: string;
  label?: string;
}

/** 占星茶壶切面粉晶开关（.switch.armilla-sw--rose，底座与确认弹窗共用） */
export function TeapotToggle({
  checked,
  onChange,
  disabled = false,
  testId,
  label = '使用茶壶',
}: TeapotToggleProps) {
  const switchBtn = (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      data-testid={testId}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="switch armilla-sw--rose"
    />
  );

  if (!label) return switchBtn;

  return (
    <label
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 7,
        cursor: disabled ? 'not-allowed' : 'pointer',
        userSelect: 'none',
      }}
    >
      <span style={{ fontSize: 12.5, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
        {label}
      </span>
      {switchBtn}
    </label>
  );
}

interface TeamPreviewStripProps {
  policy?: UnifiedBondPolicyState;
  scheme: BattleSchemeSummary | null;
  compact?: boolean;
  linkedSlot?: number | null;
  onHoverSlot?: (slotNum: number | null) => void;
}

interface BondTagItem {
  label: string;
  warn: boolean;
}

function buildConfirmBondTags(
  slotNum: number,
  isEmpty: boolean,
  isSupport: boolean,
  policy?: UnifiedBondPolicyState,
): BondTagItem[] {
  if (!policy || isEmpty || isSupport || policy.hasLegacyConflict) return [];
  const tags: BondTagItem[] = [];
  if (policy.tenPlusAction !== 'none' && policy.tenPlusSlots.includes(slotNum)) {
    if (policy.tenPlusAction === 'flame') {
      tags.push({ label: '10+ 梦火', warn: true });
    } else if (policy.tenPlusAction === 'rotate') {
      tags.push({ label: '10+ 换人', warn: false });
    } else if (policy.tenPlusAction === 'stop') {
      tags.push({ label: '10+ 停止', warn: false });
    }
  }
  if (policy.nineAction !== 'off' && policy.nineSlots.includes(slotNum)) {
    if (policy.nineAction === 'rotate') {
      tags.push({ label: '9 级换人', warn: false });
    } else if (policy.nineAction === 'stop') {
      tags.push({ label: '9 级停止', warn: false });
    }
  }
  return tags;
}

/**
 * 6 人 1:1 正方形头像预览条（前三 | 后三）：
 * - 助战位统一顶标「助战」（禁用 冠/冠位）；
 * - 层一（compact=false）严守 52×52px 纯头像框，支持与右翼号位方格双向悬停高亮；
 * - 确认弹窗（compact=true）为 64×64px 正方形头像框 + 下方直挂生效羁绊标签。
 */
export function TeamPreviewStrip({
  scheme,
  policy,
  compact = false,
  linkedSlot = null,
  onHoverSlot,
}: TeamPreviewStripProps) {
  const instance = useAppStore((s) => s.getActiveInstance());
  const selectedResource = useAppStore((s) => s.selectedResource);
  const projectInterface = useAppStore((s) => s.projectInterface);
  const currentResName =
    (instance ? selectedResource[instance.id] : undefined) ||
    instance?.resourceName ||
    projectInterface?.resource[0]?.name ||
    '';
  const activeRegion = resolveGameDataRegion(currentResName);

  const [catalogRev, setCatalogRev] = useState(() => getBattleCatalogRevision());
  useEffect(() => {
    const unsub = subscribeBattleCatalog(() => setCatalogRev(getBattleCatalogRevision()));
    void loadBattleCatalog(activeRegion);
    ensureBackgroundGameDataRefresh(activeRegion);
    return unsub;
  }, [activeRegion]);

  if (!scheme) return null;
  const slots = normalizeSchemeSlots(scheme);
  const frontSlots = slots.slice(0, 3);
  const backSlots = slots.slice(3, 6);

  const renderAvatarInner = (
    slot: (typeof slots)[number],
    isEmpty: boolean,
    servantName: string,
    isConfirm: boolean,
  ) => {
    const imgClass = isConfirm ? 'confirm-face__img' : 'pure-face__img';
    const fallbackClass = isConfirm ? 'confirm-face__fallback' : 'pure-face__fallback';
    const nameClass = isConfirm ? 'confirm-face__fallback-name' : 'pure-face__fallback-name';

    if (isEmpty) {
      return <span>空位</span>;
    }
    if (slot.svtId) {
      return (
        <div className={isConfirm ? 'confirm-face__img-wrap' : 'pure-face__img-wrap'}>
          <MaafgoAssetImg
            kind="servant"
            id={slot.svtId}
            alt={servantName}
            region={activeRegion}
            revision={catalogRev}
            className={imgClass}
            fallback={
              <div className={fallbackClass} data-testid={`team-slot-fallback-${slot.index}`}>
                <UserRound className="w-4 h-4 opacity-60 shrink-0" />
                <span className={nameClass}>{servantName}</span>
              </div>
            }
          />
        </div>
      );
    }
    return (
      <div className={fallbackClass}>
        <Sparkles className="w-4 h-4 opacity-75 shrink-0" />
        <span className={nameClass}>助战</span>
      </div>
    );
  };

  const renderSlot = (slot: (typeof slots)[number]) => {
    const slotNum = slot.index + 1;
    const isEmpty = !slot.svtId && !slot.isSupport;
    const servantInvalid = isInvalidServantId(slot.svtId);
    const equipInvalid = isInvalidEquipId(slot.equipId);
    const servantName = slot.svtId
      ? getServantDisplayName(slot.svtId)
      : slot.isSupport
        ? '不限从者'
        : '空位';
    const equipName = getEquipDisplayName(slot.equipId);
    const title = isEmpty
      ? `第 ${slotNum} 位：空位`
      : `${slot.role === 'front' ? '前排' : '后备'} ${slotNum} 位：${servantName}${slot.isSupport ? '（助战）' : ''}${slot.equipId ? ` · ${equipName}${slot.equipLimitBreak ? '(满破)' : ''}` : ''}`;

    if (compact) {
      const tags = buildConfirmBondTags(slotNum, isEmpty, slot.isSupport, policy);
      return (
        <div
          key={slot.index}
          className="confirm-slot-col"
          data-testid={`team-slot-${slot.index}`}
          data-empty={isEmpty ? 'true' : 'false'}
          data-support={slot.isSupport ? 'true' : 'false'}
          data-invalid-servant={servantInvalid ? 'true' : 'false'}
          data-invalid-equip={equipInvalid ? 'true' : 'false'}
          title={title}
        >
          <div
            className={`confirm-face${slot.isSupport ? ' confirm-face--sup' : ''}${isEmpty ? ' confirm-face--empty' : ''}`}
          >
            {renderAvatarInner(slot, isEmpty, servantName, true)}
            {slot.isSupport && <span className="pure-face__sup">助战</span>}
          </div>
          {tags.length > 0 && (
            <div className="confirm-bond-tags">
              {tags.map((tag) => (
                <span
                  key={tag.label}
                  className={`confirm-bond-pill${tag.warn ? ' confirm-bond-pill--warn' : ''}`}
                >
                  {tag.label}
                </span>
              ))}
            </div>
          )}
        </div>
      );
    }

    const isLinked = linkedSlot === slotNum;
    return (
      <div
        key={slot.index}
        data-testid={`team-slot-${slot.index}`}
        data-empty={isEmpty ? 'true' : 'false'}
        data-support={slot.isSupport ? 'true' : 'false'}
        data-invalid-servant={servantInvalid ? 'true' : 'false'}
        data-invalid-equip={equipInvalid ? 'true' : 'false'}
        title={title}
        onMouseEnter={() => onHoverSlot?.(slotNum)}
        onMouseLeave={() => onHoverSlot?.(null)}
        className={`pure-face${slot.isSupport ? ' pure-face--sup' : ''}${isEmpty ? ' pure-face--empty' : ''}${isLinked ? ' linked' : ''}`}
      >
        {renderAvatarInner(slot, isEmpty, servantName, false)}
        {slot.isSupport && <span className="pure-face__sup">助战</span>}
      </div>
    );
  };

  if (compact) {
    return (
      <div className="confirm-team-pure" data-testid="confirm-team-preview">
        <div className="confirm-team-group">{frontSlots.map(renderSlot)}</div>
        <span className="confirm-team-div" aria-hidden="true" />
        <div className="confirm-team-group">{backSlots.map(renderSlot)}</div>
      </div>
    );
  }

  return (
    <div className="team-line-6" data-testid="active-team-preview">
      <div className="team-line-6__group">{frontSlots.map(renderSlot)}</div>
      <span className="team-line-6__div" aria-hidden="true" />
      <div className="team-line-6__group">{backSlots.map(renderSlot)}</div>
    </div>
  );
}
