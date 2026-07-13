import { FileText, X } from 'lucide-react';
import type { KeyboardEvent, MouseEvent } from 'react';
import type { DocumentTab } from '../types';

type DocumentTabsProps = {
  tabs: DocumentTab[];
  activeTabId: string;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
};

export function DocumentTabs({ tabs, activeTabId, onSelectTab, onCloseTab }: DocumentTabsProps) {
  return (
    <nav className="document-tab-strip" aria-label="Preview tabs">
      {tabs.map((tab) => (
        <button
          className={`document-tab ${tab.id === activeTabId ? 'active' : ''}`}
          key={tab.id}
          type="button"
          onClick={() => onSelectTab(tab.id)}
        >
          <FileText size={13} />
          <span>{tab.title}</span>
          <span
            className="tab-close"
            role="button"
            tabIndex={0}
            aria-label={`Close ${tab.title}`}
            onClick={(event: MouseEvent<HTMLSpanElement>) => {
              event.stopPropagation();
              onCloseTab(tab.id);
            }}
            onKeyDown={(event: KeyboardEvent<HTMLSpanElement>) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                event.stopPropagation();
                onCloseTab(tab.id);
              }
            }}
          >
            <X size={11} />
          </span>
        </button>
      ))}
    </nav>
  );
}
