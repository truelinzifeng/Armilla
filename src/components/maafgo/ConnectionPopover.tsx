import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ConnectionPanel } from '@/components/ConnectionPanel';

export interface ConnectionPopoverProps {
  open: boolean;
  onClose: () => void;
}

/**
 * 顶栏左翼设备连接浮层（锚定于 .meta-pill 下方，对应规格 T18）：
 * - 严格保持 `<ConnectionPanel alwaysExpanded />` 常驻挂载（关闭时 display: none），
 *   确保应用启动自动重连、ADB 轮询与异常状态上报完全不受开关状态影响；
 * - 支持点击外部遮罩与按 Escape 键收起。
 */
export function ConnectionPopover({ open, onClose }: ConnectionPopoverProps) {
  const { t } = useTranslation();

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  return (
    <>
      {open && (
        <div
          data-testid="utility-panel-backdrop"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 35,
            background: 'rgba(15, 20, 28, 0.14)',
          }}
          onClick={onClose}
        />
      )}

      <div
        data-testid="utility-drawer-connection"
        role="dialog"
        aria-label={t('connection.title')}
        aria-hidden={!open}
        className="popover"
        style={open ? undefined : { display: 'none' }}
      >
        <div style={{ overflowY: 'auto', minHeight: 0, flex: 1 }}>
          <ConnectionPanel alwaysExpanded onClose={onClose} />
        </div>
      </div>
    </>
  );
}

export default ConnectionPopover;
