import { useState } from 'react';
import { selectArmillaPage, useAppStore } from '@/stores/appStore';
import type { BatchPage } from '@/utils/featureNavigation';
import { AccountLibraryPage } from './AccountLibraryPage';
import { ArmillaHeader } from './ArmillaHeader';
import { ConnectionPopover } from './ConnectionPopover';
import { CustomFeaturePage } from './CustomFeaturePage';
import { FarmingPage } from './FarmingPage';
import { FpCePage } from './FpCePage';
import { InfoModal } from './InfoModal';
import { LotteryPage } from './LotteryPage';
import { MorePage } from './MorePage';

const BATCH_SUBTABS: ReadonlyArray<{ id: BatchPage; label: string }> = [
  { id: 'lottery', label: '无限池' },
  { id: 'expball', label: '搓丸子' },
  { id: 'servant_up', label: '强化从者' },
];

function BatchWorkspaceBridge({
  subpage,
  onSelectSubpage,
}: {
  subpage: BatchPage;
  onSelectSubpage: (next: BatchPage) => void;
}) {
  return (
    <div
      data-armilla-scope="batch"
      style={{
        flex: 1,
        minHeight: 0,
        minWidth: 0,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <div className="logistics-body">
        <aside className="logistics-rail" aria-label="后勤整理子页">
          {BATCH_SUBTABS.map((item) => {
            const active = subpage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`rail-item${active ? ' active' : ''}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => onSelectSubpage(item.id)}
              >
                <span className="rail-item__label">{item.label}</span>
              </button>
            );
          })}
        </aside>

        <div className="logistics-content">
          {subpage === 'lottery' && <LotteryPage />}
          {subpage === 'expball' && <FpCePage />}
          {subpage === 'servant_up' && (
            <div className="page-scroll">
              <div className="page-container">
                <div className="card">
                  <div className="card-head">
                    <span className="card-title">强化从者</span>
                    <span className="badge">即将接入</span>
                  </div>
                  <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
                    后勤整理「强化从者」视图将在后续波次中接入，当前可先使用左侧「无限池」与「搓丸子」。
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function MaafgoWorkspace() {
  const [infoOpen, setInfoOpen] = useState(false);

  const armillaPage = useAppStore(selectArmillaPage);
  const activeBatchPage = useAppStore((s) => s.activeBatchPage);
  const setActiveBatchPage = useAppStore((s) => s.setActiveBatchPage);
  const activeCustomFeatureKey = useAppStore((s) => s.activeCustomFeatureKey);
  const utilityPanel = useAppStore((s) => s.utilityPanel);
  const toggleUtilityPanel = useAppStore((s) => s.toggleUtilityPanel);
  const setUtilityPanel = useAppStore((s) => s.setUtilityPanel);

  const renderContent = () => {
    switch (armillaPage) {
      case 'farming':
        return <FarmingPage />;
      case 'batch':
        return (
          <BatchWorkspaceBridge
            subpage={activeBatchPage ?? 'lottery'}
            onSelectSubpage={setActiveBatchPage}
          />
        );
      case 'lottery':
        return (
          <BatchWorkspaceBridge subpage="lottery" onSelectSubpage={setActiveBatchPage} />
        );
      case 'fp_ce':
        return (
          <BatchWorkspaceBridge subpage="expball" onSelectSubpage={setActiveBatchPage} />
        );
      case 'account':
        return <AccountLibraryPage />;
      case 'custom':
        return <CustomFeaturePage featureKey={activeCustomFeatureKey} />;
      case 'more':
        return <MorePage />;
    }
  };

  return (
    <div className="armilla-shell">
      <ArmillaHeader
        connOpen={utilityPanel === 'connection'}
        onToggleConn={() => toggleUtilityPanel('connection')}
        onOpenInfo={() => {
          setUtilityPanel(null);
          setInfoOpen(true);
        }}
      />

      <ConnectionPopover
        open={utilityPanel === 'connection'}
        onClose={() => setUtilityPanel(null)}
      />

      <InfoModal open={infoOpen} onClose={() => setInfoOpen(false)} />

      <main className="armilla-workspace-body">{renderContent()}</main>
    </div>
  );
}
