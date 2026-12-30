import { t } from 'i18next';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  formatSchemeMeta,
  getServantDisplayName,
  type BattleSchemeSummary,
} from '@/services/maafgoFarmingService';

export interface SchemePaletteModalProps {
  open: boolean;
  schemes: BattleSchemeSummary[];
  selectedFilename: string;
  duplicateNames: Set<string>;
  loading: boolean;
  disabled?: boolean;
  onSelect: (filename: string) => void;
  onRefresh: () => void;
  onNewScheme: () => void;
  onClose: () => void;
}

export function SchemePaletteModal({
  open,
  schemes,
  selectedFilename,
  duplicateNames,
  loading,
  disabled = false,
  onSelect,
  onRefresh,
  onNewScheme,
  onClose,
}: SchemePaletteModalProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return schemes;
    return schemes.filter((scheme) => {
      if (
        scheme.displayName.toLowerCase().includes(q) ||
        scheme.filename.toLowerCase().includes(q)
      ) {
        return true;
      }
      const svtIds =
        scheme.slots && scheme.slots.length > 0
          ? scheme.slots.map((s) => s.svtId)
          : scheme.servantIds;
      return svtIds.some((id) => {
        if (!id) return false;
        const name = getServantDisplayName(id).toLowerCase();
        return name.includes(q) || String(id).includes(q);
      });
    });
  }, [schemes, query]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      data-testid="scheme-palette-modal"
      role="dialog"
      aria-modal="true"
      aria-label="选择本地方案"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal modal--wide" data-testid="scheme-list-card" style={{ maxWidth: 560 }}>
        <div className="modal__head">
          <strong style={{ fontSize: 15 }}>选择本地方案</strong>
          <button
            type="button"
            className="btn btn--sm btn--ghost"
            onClick={onClose}
            aria-label="关闭"
          >
            ✕
          </button>
        </div>

        <div className="modal__body" style={{ gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              ref={inputRef}
              type="text"
              data-testid="scheme-search-input"
              className="input"
              placeholder="搜索方案名称或从者…"
              style={{ flex: 1, height: 34 }}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button
                type="button"
                data-testid="scheme-search-clear"
                className="btn btn--sm btn--ghost"
                aria-label={t('logs.clear')}
                onClick={() => {
                  setQuery('');
                  inputRef.current?.focus();
                }}
              >
                ✕
              </button>
            )}
            <button
              type="button"
              data-testid="refresh-schemes-btn"
              className="btn btn--sm"
              disabled={loading}
              title="刷新本地目录"
              onClick={onRefresh}
            >
              {loading ? '刷新中…' : '↻ 刷新'}
            </button>
            <button
              type="button"
              className="btn btn--sm"
              disabled={disabled}
              onClick={() => {
                onClose();
                onNewScheme();
              }}
            >
              ＋ 新建
            </button>
          </div>

          <div className="scheme-palette-grid" data-testid="scheme-list">
            {filtered.length === 0 ? (
              <div className="scheme-palette-empty">
                {schemes.length === 0 ? '暂无本地方案' : '没有匹配的方案'}
              </div>
            ) : (
              filtered.map((scheme) => {
                const active = selectedFilename === scheme.filename;
                const isDup = duplicateNames.has(scheme.displayName);
                const label = isDup ? `${scheme.displayName} (${scheme.filename})` : scheme.displayName;
                return (
                  <button
                    key={scheme.filename}
                    type="button"
                    data-testid={`scheme-item-${scheme.filename}`}
                    data-selected={active ? 'true' : 'false'}
                    disabled={disabled}
                    title={
                      scheme.parseError
                        ? `${label} · 文件损坏：${scheme.parseError}`
                        : `${label} · ${formatSchemeMeta(scheme)}`
                    }
                    onClick={() => {
                      if (disabled) return;
                      onSelect(scheme.filename);
                      onClose();
                    }}
                    className={`scheme-palette-item${active ? ' active' : ''}`}
                  >
                    <span className="scheme-palette-item__name">{label}</span>
                    {scheme.parseError && (
                      <span className="scheme-palette-item__meta" style={{ color: 'var(--gem-ruby)' }}>
                        损坏
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
