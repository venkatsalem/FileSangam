import { useCallback, useEffect, useState } from "react";
import { FileList } from "./components/FileList";
import { Sidebar } from "./components/Sidebar";
import { StatusBar } from "./components/StatusBar";
import { TabBar } from "./components/TabBar";
import { TerminalPane } from "./components/TerminalPane";
import { Toolbar } from "./components/Toolbar";
import { useExplorer } from "./hooks/useExplorer";

interface PromptDialogState {
  kind: "folder" | "file";
  title: string;
  defaultValue: string;
}

export function App() {
  const explorer = useExplorer();
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [terminalOpen, setTerminalOpen] = useState<boolean>(true);
  const [focusAddressSignal, setFocusAddressSignal] = useState(0);
  const [focusFilterSignal, setFocusFilterSignal] = useState(0);
  const [cdSignal, setCdSignal] = useState<{ path: string; seq: number } | null>(null);
  const [promptDialog, setPromptDialog] = useState<PromptDialogState | null>(null);
  const [promptValue, setPromptValue] = useState("");
  const [promptError, setPromptError] = useState<string | null>(null);

  const isMac = explorer.platform === "macos";

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  const openCreatePrompt = useCallback((kind: "folder" | "file") => {
    const defaultValue = kind === "folder" ? "New Folder" : "untitled.txt";
    setPromptValue(defaultValue);
    setPromptError(null);
    setPromptDialog({
      kind,
      title: kind === "folder" ? "New Folder" : "New File",
      defaultValue,
    });
  }, []);

  const submitCreatePrompt = async () => {
    if (!promptDialog) return;
    try {
      if (promptDialog.kind === "folder") {
        await explorer.createFolderAction(promptValue);
      } else {
        await explorer.createFileAction(promptValue);
      }
      setPromptDialog(null);
    } catch (err) {
      setPromptError(err instanceof Error ? err.message : String(err));
    }
  };

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const modKey = isMac ? e.metaKey : e.ctrlKey;

      // Ctrl+` toggles docked terminal on both Windows & macOS
      if (e.ctrlKey && e.key === "`") {
        e.preventDefault();
        setTerminalOpen((o) => !o);
        return;
      }

      if (modKey && e.key.toLowerCase() === "t") {
        e.preventDefault();
        explorer.addTab();
        return;
      }

      if (modKey && e.key.toLowerCase() === "w" && explorer.tabs.length > 1) {
        e.preventDefault();
        explorer.closeTab(explorer.activeTab.id);
        return;
      }

      if ((modKey && e.key.toLowerCase() === "l") || (e.altKey && e.key.toLowerCase() === "d")) {
        e.preventDefault();
        setFocusAddressSignal((n) => n + 1);
        return;
      }

      if (modKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setFocusFilterSignal((n) => n + 1);
        return;
      }

      if (modKey && e.shiftKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        openCreatePrompt("folder");
        return;
      }

      if (
        (e.ctrlKey && e.key.toLowerCase() === "h") ||
        (isMac && e.metaKey && e.shiftKey && e.key === ".")
      ) {
        e.preventDefault();
        explorer.toggleShowHidden();
        return;
      }

      if (e.key === "F5" || (isMac && e.metaKey && e.key.toLowerCase() === "r")) {
        e.preventDefault();
        explorer.refresh();
        return;
      }

      if (
        (e.altKey && e.key === "ArrowLeft") ||
        (isMac && e.metaKey && e.key === "[")
      ) {
        e.preventDefault();
        explorer.goBack();
        return;
      }

      if (
        (e.altKey && e.key === "ArrowRight") ||
        (isMac && e.metaKey && e.key === "]")
      ) {
        e.preventDefault();
        explorer.goForward();
        return;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [explorer, isMac, openCreatePrompt]);

  const handleOpenTerminalHere = useCallback((dirPath: string) => {
    setTerminalOpen(true);
    setCdSignal((prev) => ({ path: dirPath, seq: (prev?.seq ?? 0) + 1 }));
  }, []);

  return (
    <div className="app-shell">
      <TabBar
        tabs={explorer.tabs}
        activeTabId={explorer.activeTab.id}
        onSelectTab={explorer.setActiveTabId}
        onCloseTab={explorer.closeTab}
        onAddTab={() => explorer.addTab()}
      />

      <Toolbar
        currentPath={explorer.activeTab.path}
        segments={explorer.activeTab.segments}
        canGoBack={explorer.activeTab.historyIndex > 0}
        canGoForward={
          explorer.activeTab.historyIndex >= 0 &&
          explorer.activeTab.historyIndex < explorer.activeTab.history.length - 1
        }
        canGoUp={Boolean(explorer.activeTab.parent)}
        filter={explorer.activeTab.filter}
        showHidden={explorer.showHidden}
        terminalOpen={terminalOpen}
        theme={theme}
        isMac={isMac}
        focusAddressSignal={focusAddressSignal}
        focusFilterSignal={focusFilterSignal}
        onBack={explorer.goBack}
        onForward={explorer.goForward}
        onUp={explorer.goUp}
        onRefresh={() => explorer.refresh()}
        onNavigate={(p) => explorer.navigateTo(p)}
        onFilterChange={explorer.setFilter}
        onToggleHidden={explorer.toggleShowHidden}
        onToggleTerminal={() => setTerminalOpen((o) => !o)}
        onToggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
        onNewFolder={() => openCreatePrompt("folder")}
        onNewFile={() => openCreatePrompt("file")}
      />

      <div className="workspace-split">
        <div className="explorer-main">
          <Sidebar
            quickAccess={explorer.quickAccess}
            roots={explorer.roots}
            currentPath={explorer.activeTab.path}
            showHidden={explorer.showHidden}
            onNavigate={(p) => explorer.navigateTo(p)}
          />

          <FileList
            entries={explorer.visibleEntries}
            selectedPaths={explorer.activeTab.selectedPaths}
            clipboard={explorer.clipboard}
            sortField={explorer.sortField}
            sortDirection={explorer.sortDirection}
            loading={explorer.activeTab.loading}
            error={explorer.activeTab.error}
            isMac={isMac}
            currentPath={explorer.activeTab.path}
            onSelect={explorer.setSelectedPaths}
            onOpen={explorer.openItem}
            onOpenInNewTab={(p) => explorer.addTab(p)}
            onGoUp={explorer.goUp}
            onSort={explorer.toggleSort}
            onRename={explorer.renameAction}
            onCut={explorer.cutSelection}
            onCopy={explorer.copySelection}
            onPaste={explorer.pasteClipboard}
            onTrash={explorer.trashSelection}
            onOpenTerminalHere={handleOpenTerminalHere}
          />
        </div>

        <TerminalPane
          visible={terminalOpen}
          cwd={explorer.activeTab.path}
          platform={explorer.platform}
          theme={theme}
          cdSignal={cdSignal}
          onClose={() => setTerminalOpen(false)}
        />
      </div>

      <StatusBar
        entries={explorer.visibleEntries}
        selectedPaths={explorer.activeTab.selectedPaths}
        currentPath={explorer.activeTab.path}
        statusMessage={explorer.statusMessage}
      />

      {promptDialog && (
        <div className="modal-backdrop" onClick={() => setPromptDialog(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3>{promptDialog.title}</h3>
            <input
              autoFocus
              className="modal-input"
              value={promptValue}
              onChange={(e) => setPromptValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  submitCreatePrompt();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setPromptDialog(null);
                }
              }}
            />
            {promptError && <div className="modal-error">{promptError}</div>}
            <div className="modal-actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setPromptDialog(null)}
              >
                Cancel
              </button>
              <button type="button" className="btn-primary" onClick={submitCreatePrompt}>
                Create
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
