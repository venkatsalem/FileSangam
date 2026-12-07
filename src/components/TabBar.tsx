import { FileCode2, Folder, Plus, X } from "lucide-react";
import type { TabState } from "../types/explorer";

interface TabBarProps {
  tabs: TabState[];
  activeTabId: string;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onAddTab: () => void;
}

export function TabBar({
  tabs,
  activeTabId,
  onSelectTab,
  onCloseTab,
  onAddTab,
}: TabBarProps) {
  return (
    <div className="tab-bar" role="tablist" aria-label="Explorer tabs">
      <div className="tab-brand" title="FileSangam — Explorer + Terminal">
        <span className="brand-dot" />
        <span className="brand-name">FileSangam</span>
      </div>

      <div className="tab-list">
        {tabs.map((tab) => {
          const isActive = tab.id === activeTabId;
          const isEditor = tab.kind === "editor";
          const isDirty = Boolean(isEditor && tab.editorDirty);
          return (
            <div
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              className={`tab-item ${isActive ? "active" : ""}`}
              onClick={() => onSelectTab(tab.id)}
              onAuxClick={(e) => {
                if (e.button === 1 && tabs.length > 1) {
                  e.preventDefault();
                  onCloseTab(tab.id);
                }
              }}
              title={tab.path || tab.title}
            >
              {isEditor ? (
                <FileCode2 size={13} className="tab-icon editor" />
              ) : (
                <Folder size={13} className="tab-icon" />
              )}
              <span className="tab-title">{tab.title || "Home"}</span>
              {isDirty && (
                <span className="tab-dirty-dot" title="Unsaved changes">
                  ●
                </span>
              )}
              {tabs.length > 1 && (
                <button
                  type="button"
                  className="tab-close"
                  aria-label={`Close ${tab.title}`}
                  title={`Close ${tab.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tab.id);
                  }}
                >
                  <X size={14} strokeWidth={2.5} />
                </button>
              )}
            </div>
          );
        })}

        <button
          type="button"
          className="tab-add"
          onClick={onAddTab}
          title="New Tab (Ctrl/Cmd+T)"
          aria-label="New Tab"
        >
          <Plus size={15} strokeWidth={2.25} />
        </button>
      </div>
    </div>
  );
}
