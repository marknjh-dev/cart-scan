import { useState } from 'react';
import { BottomNav } from './components/BottomNav';
import { FinishTripModal } from './components/FinishTripModal';
import { Header } from './components/Header';
import { HistoryView } from './components/HistoryView';
import { ScanCartView } from './components/ScanCartView';
import { SettingsModal } from './components/SettingsModal';
import { ShoppingListView } from './components/ShoppingListView';
import { StickyTotalBar } from './components/StickyTotalBar';
import { Toast } from './components/Toast';
import { useAppState } from './state/useAppState';

export function App() {
  const { hydrated, activeTab } = useAppState();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [finishTripOpen, setFinishTripOpen] = useState(false);

  if (!hydrated) {
    return (
      <div className="app-shell" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <span className="spinner" style={{ width: 22, height: 22, color: 'var(--accent)' }} />
      </div>
    );
  }

  const showStickyTotal = activeTab === 'scan-cart' || activeTab === 'list';

  return (
    <div className="app-shell">
      <Header onOpenSettings={() => setSettingsOpen(true)} />

      <main className={`app-main ${showStickyTotal ? '' : 'no-sticky-total'}`}>
        {activeTab === 'scan-cart' && (
          <ScanCartView onFinishTrip={() => setFinishTripOpen(true)} />
        )}
        {activeTab === 'list' && <ShoppingListView />}
        {activeTab === 'history' && <HistoryView />}
      </main>

      {showStickyTotal && <StickyTotalBar />}
      <Toast />
      <BottomNav />

      {settingsOpen && <SettingsModal onClose={() => setSettingsOpen(false)} />}
      {finishTripOpen && <FinishTripModal onClose={() => setFinishTripOpen(false)} />}
    </div>
  );
}
