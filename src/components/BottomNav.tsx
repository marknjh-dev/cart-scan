import { History, ListChecks, ScanLine } from 'lucide-react';
import { useAppState } from '../state/useAppState';

export function BottomNav() {
  const { activeTab, setActiveTab, listItems, cartItems } = useAppState();
  const cartUnits = cartItems.reduce((sum, ci) => sum + ci.quantity, 0);

  return (
    <nav className="bottom-nav" aria-label="Main navigation">
      <button
        id="nav-scan-cart"
        type="button"
        className={activeTab === 'scan-cart' ? 'active' : ''}
        onClick={() => setActiveTab('scan-cart')}
        aria-current={activeTab === 'scan-cart' ? 'page' : undefined}
      >
        <span className="nav-icon-wrap">
          <ScanLine size={20} />
          {cartUnits > 0 && <span className="nav-badge">{cartUnits}</span>}
        </span>
        <span>Scan &amp; Cart</span>
      </button>

      <button
        id="nav-list"
        type="button"
        className={activeTab === 'list' ? 'active' : ''}
        onClick={() => setActiveTab('list')}
        aria-current={activeTab === 'list' ? 'page' : undefined}
      >
        <span className="nav-icon-wrap">
          <ListChecks size={20} />
          {listItems.length > 0 && <span className="nav-badge">{listItems.length}</span>}
        </span>
        <span>List</span>
      </button>

      <button
        id="nav-history"
        type="button"
        className={activeTab === 'history' ? 'active' : ''}
        onClick={() => setActiveTab('history')}
        aria-current={activeTab === 'history' ? 'page' : undefined}
      >
        <span className="nav-icon-wrap">
          <History size={20} />
        </span>
        <span>History</span>
      </button>
    </nav>
  );
}
