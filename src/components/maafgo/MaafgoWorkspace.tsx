import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LOGISTICS_BRIEFING_EVENT } from '@/services/runHistoryService';
import type { LogisticsRunBriefing } from '@/services/runBriefingParser';
import { RunBriefingModal } from './RunBriefingModal';
import { selectArmillaPage, useAppStore } from '@/stores/appStore';
import { AccountLibraryPage, type LibraryView } from './AccountLibraryPage';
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

  // Keep only view state between visits. Inactive pages must release their listeners.
  const libraryViews = useRef(new Map<string, LibraryView>());
  const body = useRef<HTMLElement>(null);
  const positions = useRef(new Map<string, number>());
  const batch = useAppStore((s) => s.activeBatchPage);
  const pageKey = armillaPage === 'batch' ? (batch ?? 'lottery') : armillaPage;
  useLayoutEffect(() => {
    const scroll = body.current?.querySelector('.page-scroll');
    if (!scroll) return;
    scroll.scrollTop = positions.current.get(pageKey) ?? 0;
    const save = () => positions.current.set(pageKey, scroll.scrollTop);
    scroll.addEventListener('scroll', save);
    return () => scroll.removeEventListener('scroll', save);
  }, [pageKey]);

  const renderContent = () => {
    switch (armillaPage) {
      case 'farming':
        return <FarmingPage />;
      case 'batch':
      case 'lottery':
      case 'fp_ce':
        return <LogisticsWorkspace />;
      case 'account':
        return <AccountLibraryPage views={libraryViews.current} />;
      case 'custom':
        return <CustomFeaturePage featureKey={activeCustomFeatureKey} />;
      case 'more':
        return <MorePage />;
    }
  };

  return (
    <div
      className="armilla-shell"
      onKeyDown={(event) => {
        const button = event.target;
        if (!(button instanceof HTMLButtonElement) || !button.matches('.seg > .seg__item')) return;
        const items = Array.from(
          button.parentElement!.querySelectorAll<HTMLButtonElement>('button:enabled'),
        );
        const i = items.indexOf(button);
        const index = (
          { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: items.length - 1 } as Record<
            string,
            number
          >
        )[event.key];
        if (index == null || !items.length) return;
        event.preventDefault();
        const next = items[(index + items.length) % items.length];
        next.focus();
        next.click();
      }}
    >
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

      <main ref={body} className="armilla-workspace-body">
        {renderContent()}
      </main>
      <RunBriefingModal briefing={briefing} onClose={() => setBriefing(null)} />
    </div>
  );
}
