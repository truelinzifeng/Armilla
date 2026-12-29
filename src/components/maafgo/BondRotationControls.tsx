import { t } from 'i18next';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { UserRound } from 'lucide-react';
import {
  getServantDisplayName,
  resolveMaafgoAssetUrl,
  type BattleDisplayCatalog,
  type GameDataRegion,
} from '@/services/maafgoFarmingService';
import { getServantClassDisplay } from './ServantPickerModal';

interface SquareServantAvatarProps {
  id: number;
  name: string;
  region: GameDataRegion;
  mini?: boolean;
}

function SquareServantAvatar({ id, name, region, mini = false }: SquareServantAvatarProps) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    setSrc(null);
    void resolveMaafgoAssetUrl('servant', id, region).then((url) => {
      if (!alive) return;
      if (url) setSrc(url);
      else setFailed(true);
    });
    return () => {
      alive = false;
    };
  }, [id, region]);

  if (!src || failed) {
    return (
      <div className="q-avatar__fallback">
        {!mini && <UserRound className="w-3.5 h-3.5 opacity-55 shrink-0" />}
        <span className="q-avatar__fallback-name">{name}</span>
      </div>
    );
  }

  return (
    <div className={mini ? 'confirm-bench-mini__img-wrap' : 'q-avatar__img-wrap'}>
      <img
        src={src}
        alt={name}
        draggable={false}
        loading="lazy"
        onError={() => setFailed(true)}
        className={mini ? 'confirm-bench-mini__img' : 'q-avatar__img'}
      />
    </div>
  );
}

interface SortableAvatarTileProps {
  skipped?: boolean;
  id: number;
  index: number;
  title: string;
  name: string;
  region: GameDataRegion;
  disabled: boolean;
  onTileClick: () => void;
}

function SortableAvatarTile({
  skipped,
  id,
  index,
  title,
  name,
  region,
  disabled,
  onTileClick,
}: SortableAvatarTileProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, disabled });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 20 : undefined,
  };

  const isNext = index === 0;

  return (
    <button
      ref={setNodeRef}
      type="button"
      data-testid={`bond-rot-avatar-${id}`}
      data-order-index={index}
      data-dragging={isDragging ? 'true' : 'false'}
      style={style}
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onTileClick}
      className={`q-avatar${isNext ? ' q-avatar--next' : ''}${isDragging ? ' q-avatar--dragging' : ''}`}
      {...attributes}
      {...listeners}
    >
      <SquareServantAvatar id={id} name={name} region={region} />
      {isNext ? (
        <span className="q-avatar__next-tag">下一位</span>
      ) : (
        <span className="q-avatar__idx">{index + 1}</span>
      )}
      {skipped && <span className="q-avatar__skipped">{t('runProgress.skipped')}</span>}
    </button>
  );
}

export interface BondCandidateAvatarGridProps {
  skippedIds?: number[];
  servantIds: number[];
  region: GameDataRegion;
  catalog?: BattleDisplayCatalog | null;
  editable?: boolean;
  disabled?: boolean;
  size?: 'md' | 'sm';
  testId?: string;
  onReorder?: (nextIds: number[]) => void;
  onOpenPicker?: () => void;
}

/**
 * 羁绊换人备选 1:1 头像队列：
 * - 首位标哑光黑曜石「下一位」顶标，其余标左上角顺序号；
 * - editable=true 时支持拖拽调序，轻点头像或末尾「＋」呼出选人弹窗；
 * - size="sm" 用于确认弹窗的极简缩略预览条。
 */
export function BondCandidateAvatarGrid({
  skippedIds,
  servantIds,
  region,
  catalog,
  editable = false,
  disabled = false,
  size = 'md',
  testId = 'bond-rot-avatar-grid',
  onReorder,
  onOpenPicker,
}: BondCandidateAvatarGridProps) {
  const lastDragEndAtRef = useRef<number>(0);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const metaById = useMemo(() => {
    const map = new Map<number, { name: string; classText: string }>();
    for (const id of servantIds) {
      const item = catalog?.servants?.[String(id)];
      const name = item?.name || getServantDisplayName(id);
      const classText = item?.className ? getServantClassDisplay(item.className) : '';
      map.set(id, { name, classText });
    }
    return map;
  }, [servantIds, catalog]);

  const buildTooltip = (id: number, idx: number) => {
    const info = metaById.get(id);
    const name = info?.name ?? getServantDisplayName(id);
    const cls = info?.classText ? ` · ${info.classText}` : '';
    const suffix = editable && !disabled ? '（拖动调序，点击编辑名单）' : '';
    return `#${idx + 1} ${name}${cls}${suffix}`;
  };

  const handleDragEnd = (event: DragEndEvent) => {
    lastDragEndAtRef.current = Date.now();
    const { active, over } = event;
    if (!over || active.id === over.id || !onReorder) return;
    const oldIdx = servantIds.indexOf(Number(active.id));
    const newIdx = servantIds.indexOf(Number(over.id));
    if (oldIdx === -1 || newIdx === -1) return;
    onReorder(arrayMove(servantIds, oldIdx, newIdx));
  };

  const handleAvatarClick = () => {
    if (!editable || disabled || !onOpenPicker) return;
    if (Date.now() - lastDragEndAtRef.current < 180) return;
    onOpenPicker();
  };

  if (size === 'sm') {
    return (
      <div
        data-testid={testId}
        style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}
      >
        {servantIds.map((id, idx) => {
          const info = metaById.get(id);
          const name = info?.name ?? getServantDisplayName(id);
          const title = buildTooltip(id, idx);
          return (
            <div
              key={id}
              data-testid={`${testId}-item-${id}`}
              data-order-index={idx}
              title={title}
              className={`confirm-bench-mini${idx === 0 ? ' confirm-bench-mini--next' : ''}`}
            >
              <SquareServantAvatar id={id} name={name} region={region} mini />
            </div>
          );
        })}
      </div>
    );
  }

  if (!editable) {
    return (
      <div data-testid={testId} className="bench-grid">
        {servantIds.map((id, idx) => {
          const info = metaById.get(id);
          const name = info?.name ?? getServantDisplayName(id);
          const title = buildTooltip(id, idx);
          const isNext = idx === 0;
          return (
            <div
              key={id}
              data-testid={`${testId}-item-${id}`}
              data-order-index={idx}
              title={title}
              className={`q-avatar${isNext ? ' q-avatar--next' : ''}`}
              style={{ cursor: 'default' }}
            >
              <SquareServantAvatar id={id} name={name} region={region} />
              {isNext ? (
                <span className="q-avatar__next-tag">下一位</span>
              ) : (
                <span className="q-avatar__idx">{idx + 1}</span>
              )}
              {skippedIds?.includes(id) && (
                <span className="q-avatar__skipped">{t('runProgress.skipped')}</span>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
      onDragCancel={() => {
        lastDragEndAtRef.current = Date.now();
      }}
    >
      <SortableContext items={servantIds} strategy={rectSortingStrategy}>
        <div data-testid={testId} className="bench-grid">
          {servantIds.map((id, idx) => {
            const info = metaById.get(id);
            const name = info?.name ?? getServantDisplayName(id);
            return (
              <SortableAvatarTile
                skipped={skippedIds?.includes(id)}
                key={id}
                id={id}
                index={idx}
                name={name}
                title={buildTooltip(id, idx)}
                region={region}
                disabled={disabled}
                onTileClick={handleAvatarClick}
              />
            );
          })}

          <button
            type="button"
            data-testid="bond-rot-open-picker"
            disabled={disabled}
            onClick={() => !disabled && onOpenPicker?.()}
            title={servantIds.length > 0 ? '添加或编辑备选从者' : '添加备选从者'}
            aria-label="添加备选从者"
            className="q-avatar--add"
          >
            ＋
          </button>
        </div>
      </SortableContext>
    </DndContext>
  );
}
