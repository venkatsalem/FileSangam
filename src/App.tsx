import { useCallback, useEffect, useRef, useState } from "react";
import { EditorPane } from "./components/EditorPane";
import { FileList } from "./components/FileList";
import { Sidebar } from "./components/Sidebar";
import { StatusBar } from "./components/StatusBar";
import { TabBar } from "./components/TabBar";
import { TerminalPane } from "./components/TerminalPane";
import { Toolbar } from "./components/Toolbar";
import { useExplorer } from "./hooks/useExplorer";
import {
  isTauriRuntime,
  listExternalApps,
  openEntry,
  openWithApp,
  revealInOsExplorer,
  type ExternalApp,
} from "./lib/api";

interface PromptDialogState {
  kind: "folder" | "file" | "quickAccess";
  title: string;
  defaultValue: string;
}

export function App() {
  const explorer = useExplorer();
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [terminalOpen, setTerminalOpen] = useState<boolean>(false);
  const [externalApps, setExternalApps] = useState<ExternalApp[]>([]);
  const [focusAddressSignal, setFocusAddressSignal] = useState(0);
  const [focusFilterSignal, setFocusFilterSignal] = useState(0);
  const [focusListSignal, setFocusListSignal] = useState(0);
  const [cdSignal, setCdSignal] = useState<{ path: string; seq: number } | null>(null);
  const [promptDialog, setPromptDialog] = useState<PromptDialogState | null>(null);
  const [promptValue, setPromptValue] = useState("");
  const [promptError, setPromptError] = useState<string | null>(null);
  const [promptSubmitting, setPromptSubmitting] = useState(false);
  const [unsavedCloseTabId, setUnsavedCloseTabId] = useState<string | null>(null);
  const promptInputRef = useRef<HTMLInputElement>(null);

  const isMac = explorer.platform === "macos";
  const isEditorActive = explorer.activeTab.kind === "editor";
  const explorerTab = explorer.activeExplorerTab;

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    listExternalApps()
      .then((apps) => setExternalApps(apps))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!promptDialog) return;
    const dialogKind = promptDialog.kind;
    const initialVal = promptDialog.defaultValue;
    const raf = requestAnimationFrame(() => {
      const input = promptInputRef.current;
      if (!input) return;
      input.focus();
      if (dialogKind === "file") {
        const dotIdx = initialVal.lastIndexOf(".");
        if (dotIdx > 0) {
          input.setSelectionRange(0, dotIdx);
          return;
        }
      }
      input.select();
    });
    return () => cancelAnimationFrame(raf);
  }, [promptDialog]);

  const openCreatePrompt = useCallback((kind: "folder" | "file") => {
    const defaultValue = kind === "folder" ? "New Folder" : "untitled.txt";
    setPromptValue(defaultValue);
    setPromptError(null);
    setPromptSubmitting(false);
    setPromptDialog({
      kind,
      title: kind === "folder" ? "New Folder" : "New File",
      defaultValue,
    });
  }, []);

  const openQuickAccessPrompt = useCallback(() => {
    const defaultValue = explorerTab.path || "";
    setPromptValue(defaultValue);
    setPromptError(null);
    setPromptSubmitting(false);
    setPromptDialog({
      kind: "quickAccess",
      title: "Add Directory to Quick Access",
      defaultValue,
    });
  }, [explorerTab.path]);

  const submitPrompt = async () => {
    if (!promptDialog || promptSubmitting) return;
    setPromptSubmitting(true);
    setPromptError(null);
    try {
      if (promptDialog.kind === "folder") {
        await explorer.createFolderAction(promptValue);
      } else if (promptDialog.kind === "file") {
        await explorer.createFileAction(promptValue);
      } else {
        await explorer.addQuickAccess(promptValue);
      }
      setPromptDialog(null);
    } catch (err) {
      setPromptError(err instanceof Error ? err.message : String(err));
    } finally {
      setPromptSubmitting(false);
    }
  };

  const requestCloseTab = useCallback(
    (tabId: string) => {
      if (explorer.tabs.length <= 1) return;
      const target = explorer.tabs.find((t) => t.id === tabId);
      if (target && target.kind === "editor" && target.editorDirty) {
        setUnsavedCloseTabId(tabId);
        return;
      }
      explorer.closeTab(tabId);
    },
    [explorer]
  );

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

      if (modKey && e.key.toLowerCase() === "s" && explorer.activeTab.kind === "editor") {
        e.preventDefault();
        if (explorer.activeTab.editorDirty && !explorer.activeTab.editorSaving) {
          explorer.saveEditorTab(explorer.activeTab.id);
        }
        return;
      }

      if (modKey && e.key.toLowerCase() === "t") {
        e.preventDefault();
        explorer.addTab();
        return;
      }

      if (modKey && e.key.toLowerCase() === "w" && explorer.tabs.length > 1) {
        e.preventDefault();
        requestCloseTab(explorer.activeTab.id);
        return;
      }

      if ((modKey && e.key.toLowerCase() === "l") || (e.altKey && e.key.toLowerCase() === "d")) {
        e.preventDefault();
        setFocusAddressSignal((n) => n + 1);
        return;
      }

      if (modKey && e.key.toLowerCase() === "f" && explorer.activeTab.kind === "explorer") {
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
  }, [explorer, isMac, openCreatePrompt, requestCloseTab]);

  const handleOpenTerminalHere = useCallback((dirPath: string) => {
    setTerminalOpen(true);
    setCdSignal((prev) => ({ path: dirPath, seq: (prev?.seq ?? 0) + 1 }));
  }, []);

  const handleFocusFileList = useCallback(
    (selectFirst: boolean) => {
      if (selectFirst && explorer.visibleEntries.length > 0) {
        const visibleSet = new Set(explorer.visibleEntries.map((e) => e.path));
        const hasVisibleSelection = explorer.activeTab.selectedPaths.some((p) =>
          visibleSet.has(p)
        );
        if (!hasVisibleSelection) {
          explorer.setSelectedPaths([explorer.visibleEntries[0].path]);
        }
      }
      setFocusListSignal((n) => n + 1);
    },
    [explorer]
  );

  const handleRevealParentFolder = useCallback(() => {
    const filePath = explorer.activeTab.path;
    const sepIdx = Math.max(filePath.lastIndexOf("/"), filePath.lastIndexOf("\\"));
    if (sepIdx > 0) {
      let dir = filePath.slice(0, sepIdx);
      if (/^[A-Za-z]:$/.test(dir)) dir += "\\";
      explorer.navigateTo(dir);
    }
  }, [explorer]);

  const unsavedTab = unsavedCloseTabId
    ? explorer.tabs.find((t) => t.id === unsavedCloseTabId) ?? null
    : null;

  return (
    <div className="app-shell">
      <TabBar
        tabs={explorer.tabs}
        activeTabId={explorer.activeTab.id}
        onSelectTab={explorer.setActiveTabId}
        onCloseTab={requestCloseTab}
        onAddTab={() => explorer.addTab()}
      />

      <Toolbar
        currentPath={explorerTab.path}
        segments={explorerTab.segments}
        canGoBack={!isEditorActive && explorerTab.historyIndex > 0}
        canGoForward={
          !isEditorActive &&
          explorerTab.historyIndex >= 0 &&
          explorerTab.historyIndex < explorerTab.history.length - 1
        }
        canGoUp={!isEditorActive && Boolean(explorerTab.parent)}
        filter={explorerTab.filter}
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
        onFocusFileList={handleFocusFileList}
      />

      <div className="workspace-split">
        <div className="explorer-main">
          <Sidebar
            quickAccess={explorer.quickAccess}
            roots={explorer.roots}
            currentPath={explorerTab.path}
            showHidden={explorer.showHidden}
            onNavigate={(p) => explorer.navigateTo(p)}
            onRequestAddQuickAccess={openQuickAccessPrompt}
            onRemoveQuickAccess={explorer.removeQuickAccess}
          />

          {isEditorActive ? (
            <EditorPane
              path={explorer.activeTab.path}
              title={explorer.activeTab.title}
              content={explorer.activeTab.editorContent ?? ""}
              dirty={Boolean(explorer.activeTab.editorDirty)}
              saving={Boolean(explorer.activeTab.editorSaving)}
              loading={explorer.activeTab.loading}
              error={explorer.activeTab.error}
              isMac={isMac}
              externalApps={externalApps}
              onChange={(next) =>
                explorer.updateEditorContent(explorer.activeTab.id, next)
              }
              onSave={() => explorer.saveEditorTab(explorer.activeTab.id)}
              onRevert={() => explorer.revertEditorTab(explorer.activeTab.id)}
              onRevealFolder={handleRevealParentFolder}
              onRevealInOs={() => {
                revealInOsExplorer(explorer.activeTab.path).catch((err) => {
                  explorer.flashStatus(err instanceof Error ? err.message : String(err));
                });
              }}
              onOpenDefault={() => {
                openEntry(explorer.activeTab.path).catch((err) => {
                  explorer.flashStatus(err instanceof Error ? err.message : String(err));
                });
              }}
              onOpenWithApp={(app) => {
                openWithApp(explorer.activeTab.path, app.id, app.path).catch((err) => {
                  explorer.flashStatus(err instanceof Error ? err.message : String(err));
                });
              }}
            />
          ) : (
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
              onEditFile={explorer.openFileForEdit}
              onFocusFilter={() => setFocusFilterSignal((n) => n + 1)}
              focusListSignal={focusListSignal}
              onNewFolder={() => openCreatePrompt("folder")}
              onNewFile={() => openCreatePrompt("file")}
              onPinQuickAccess={(dirPath) => {
                explorer.addQuickAccess(dirPath).catch((err) => {
                  explorer.flashStatus(err instanceof Error ? err.message : String(err));
                });
              }}
            />
          )}
        </div>

        <TerminalPane
          visible={terminalOpen}
          cwd={explorerTab.path}
          platform={explorer.platform}
          theme={theme}
          cdSignal={cdSignal}
          onClose={() => setTerminalOpen(false)}
        />
      </div>

      <StatusBar
        entries={isEditorActive ? [] : explorer.visibleEntries}
        selectedPaths={isEditorActive ? [] : explorer.activeTab.selectedPaths}
        currentPath={explorer.activeTab.path}
        statusMessage={explorer.statusMessage}
      />

      {promptDialog && (
        <div className="modal-backdrop" onClick={() => !promptSubmitting && setPromptDialog(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3>{promptDialog.title}</h3>
            <input
              ref={promptInputRef}
              autoFocus
              className="modal-input"
              value={promptValue}
              placeholder={
                promptDialog.kind === "quickAccess" ? "Enter directory path..." : undefined
              }
              disabled={promptSubmitting}
              onChange={(e) => setPromptValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  submitPrompt();
                } else if (e.key === "Escape" && !promptSubmitting) {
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
                disabled={promptSubmitting}
                onClick={() => setPromptDialog(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={promptSubmitting}
                onClick={submitPrompt}
              >
                {promptDialog.kind === "quickAccess" ? "Pin" : "Create"}
              </button>
            </div>
          </div>
        </div>
      )}

      {unsavedTab && (
        <div className="modal-backdrop" onClick={() => setUnsavedCloseTabId(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3>Unsaved Changes</h3>
            <p className="modal-desc">
              Save changes to <strong>{unsavedTab.title}</strong> before closing?
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setUnsavedCloseTabId(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-secondary danger-text"
                onClick={() => {
                  const id = unsavedTab.id;
                  setUnsavedCloseTabId(null);
                  explorer.closeTab(id);
                }}
              >
                Don&apos;t Save
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={async () => {
                  const id = unsavedTab.id;
                  const saved = await explorer.saveEditorTab(id);
                  if (saved) {
                    setUnsavedCloseTabId(null);
                    explorer.closeTab(id);
                  }
                }}
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
