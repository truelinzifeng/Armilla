import { useEffect, useState } from 'react';
import { LOGISTICS_BRIEFING_EVENT } from '@/services/runHistoryService';
import type { LogisticsRunBriefing } from '@/services/runBriefingParser';
import { RunBriefingModal } from './RunBriefingModal';
import { selectArmillaPage, useAppStore } from '@/stores/appStore';
import { AccountLibraryPage } from './AccountLibraryPage';
import { ArmillaHeader } from './ArmillaHeader';
import { ConnectionPopover } from './ConnectionPopover';
import { CustomFeaturePage } from './CustomFeaturePage';
import { FarmingPage } from './FarmingPage';
import { InfoModal } from './InfoModal';
import { LogisticsWorkspace } from './LogisticsWorkspace';
import { MorePage } from './MorePage';

export function MaafgoWorkspace() {
  const [infoOpen, setInfoOpen] = useState(false);

  // The task can finish after the user leaves the logistics tab.
  const [briefing, setBriefing] = useState<LogisticsRunBriefing | null>(null);
  useEffect(() => {
    const onBriefing = (event: Event) => {
      const { instanceId, briefing } = (event as CustomEvent).detail ?? {};
      if (briefing && instanceId === useAppStore.getState().getActiveInstance()?.id) {
        setBriefing(briefing);
      }
    };
    window.addEventListener(LOGISTICS_BRIEFING_EVENT, onBriefing);
    return () => window.removeEventListener(LOGISTICS_BRIEFING_EVENT, onBriefing);
  }, []);

  const armillaPage = useAppStore(selectArmillaPage);
  const activeCustomFeatureKey = useAppStore((s) => s.activeCustomFeatureKey);
  const utilityPanel = useAppStore((s) => s.utilityPanel);
  const toggleUtilityPanel = useAppStore((s) => s.toggleUtilityPanel);
  const setUtilityPanel = useAppStore((s) => s.setUtilityPanel);

  const renderContent = () => {
    switch (armillaPage) {
      case 'farming':
        return <FarmingPage />;
      case 'batch':
      case 'lottery':
      case 'fp_ce':
        return <LogisticsWorkspace />;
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
      <RunBriefingModal briefing={briefing} onClose={() => setBriefing(null)} />
    </div>
  );
}
