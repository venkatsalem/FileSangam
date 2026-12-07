import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  copyEntries,
  createDir,
  createFile,
  folderTitleFromPath,
  getPlatform,
  getQuickAccess,
  listDir,
  listRoots,
  moveEntries,
  openEntry,
  renameEntry,
  trashEntries,
  type PlatformKind,
} from "../lib/api";
import type {
  ClipboardState,
  FileEntry,
  QuickAccessEntry,
  RootEntry,
  SortDirection,
  SortField,
  TabState,
} from "../types/explorer";

let tabCounter = 1;

function makeTabId(): string {
  return `tab-${tabCounter++}`;
}

function createEmptyTab(path: string): TabState {
  return {
    id: makeTabId(),
    title: folderTitleFromPath(path),
    path,
    parent: null,
    segments: [],
    entries: [],
    history: path ? [path] : [],
    historyIndex: path ? 0 : -1,
    selectedPaths: [],
    filter: "",
    loading: false,
    error: null,
  };
}

export function useExplorer() {
  const [platform, setPlatform] = useState<PlatformKind>("windows");
  const [quickAccess, setQuickAccess] = useState<QuickAccessEntry[]>([]);
  const [roots, setRoots] = useState<RootEntry[]>([]);
  const [tabs, setTabs] = useState<TabState[]>([createEmptyTab("")]);
  const [activeTabId, setActiveTabId] = useState<string>(tabs[0].id);
  const [showHidden, setShowHidden] = useState<boolean>(false);
  const [sortField, setSortField] = useState<SortField>("name");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
  const [clipboard, setClipboard] = useState<ClipboardState | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? tabs[0],
    [tabs, activeTabId]
  );

  const showHiddenRef = useRef(showHidden);
  showHiddenRef.current = showHidden;

  const flashStatus = useCallback((msg: string) => {
    setStatusMessage(msg);
  }, []);

  useEffect(() => {
    if (!statusMessage) return;
    const timer = setTimeout(() => setStatusMessage(null), 3500);
    return () => clearTimeout(timer);
  }, [statusMessage]);

  const loadDirectoryIntoTab = useCallback(
    async (
      tabId: string,
      targetPath: string,
      options: { pushHistory?: boolean; selectPaths?: string[]; hiddenOverride?: boolean } = {}
    ) => {
      const { pushHistory = true, selectPaths = [], hiddenOverride } = options;
      const effectiveHidden = hiddenOverride ?? showHiddenRef.current;

      setTabs((prev) =>
        prev.map((t) => (t.id === tabId ? { ...t, loading: true, error: null } : t))
      );

      try {
        const listing = await listDir(targetPath, effectiveHidden, false);
        setTabs((prev) =>
          prev.map((t) => {
            if (t.id !== tabId) return t;
            let history = t.history;
            let historyIndex = t.historyIndex;

            if (pushHistory) {
              const currentAtCursor = history[historyIndex];
              if (currentAtCursor !== listing.path) {
                const sliced = history.slice(0, historyIndex + 1);
                history = [...sliced, listing.path];
                historyIndex = history.length - 1;
              }
            }

            return {
              ...t,
              path: listing.path,
              title: folderTitleFromPath(listing.path),
              parent: listing.parent,
              segments: listing.segments,
              entries: listing.entries,
              history,
              historyIndex,
              selectedPaths: selectPaths,
              loading: false,
              error: null,
            };
          })
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        setTabs((prev) =>
          prev.map((t) => (t.id === tabId ? { ...t, loading: false, error: message } : t))
        );
      }
    },
    []
  );

  // Initial bootstrap: platform, Quick Access, Roots, initial directory
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [plat, qa, rts] = await Promise.all([
          getPlatform(),
          getQuickAccess(),
          listRoots(),
        ]);
        if (cancelled) return;
        setPlatform(plat);
        setQuickAccess(qa);
        setRoots(rts);

        const initialPath = qa[0]?.path || rts[0]?.path || ".";
        const firstTabId = tabsRef.current[0].id;
        await loadDirectoryIntoTab(firstTabId, initialPath, { pushHistory: true });
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        setTabs((prev) =>
          prev.map((t, i) => (i === 0 ? { ...t, error: msg, loading: false } : t))
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadDirectoryIntoTab]);

  const navigateTo = useCallback(
    async (path: string, tabId = activeTabId) => {
      await loadDirectoryIntoTab(tabId, path, { pushHistory: true });
    },
    [activeTabId, loadDirectoryIntoTab]
  );

  const refresh = useCallback(
    async (tabId = activeTabId, selectPaths?: string[]) => {
      const target = tabsRef.current.find((t) => t.id === tabId);
      if (!target || !target.path) return;
      await loadDirectoryIntoTab(tabId, target.path, {
        pushHistory: false,
        selectPaths: selectPaths ?? target.selectedPaths,
      });
    },
    [activeTabId, loadDirectoryIntoTab]
  );

  const goBack = useCallback(async () => {
    const tab = tabsRef.current.find((t) => t.id === activeTabId);
    if (!tab || tab.historyIndex <= 0) return;
    const nextIdx = tab.historyIndex - 1;
    const nextPath = tab.history[nextIdx];
    setTabs((prev) =>
      prev.map((t) => (t.id === tab.id ? { ...t, historyIndex: nextIdx } : t))
    );
    await loadDirectoryIntoTab(tab.id, nextPath, { pushHistory: false });
  }, [activeTabId, loadDirectoryIntoTab]);

  const goForward = useCallback(async () => {
    const tab = tabsRef.current.find((t) => t.id === activeTabId);
    if (!tab || tab.historyIndex >= tab.history.length - 1) return;
    const nextIdx = tab.historyIndex + 1;
    const nextPath = tab.history[nextIdx];
    setTabs((prev) =>
      prev.map((t) => (t.id === tab.id ? { ...t, historyIndex: nextIdx } : t))
    );
    await loadDirectoryIntoTab(tab.id, nextPath, { pushHistory: false });
  }, [activeTabId, loadDirectoryIntoTab]);

  const goUp = useCallback(async () => {
    const tab = tabsRef.current.find((t) => t.id === activeTabId);
    if (!tab || !tab.parent) return;
    const prevFolder = tab.path;
    await loadDirectoryIntoTab(tab.id, tab.parent, {
      pushHistory: true,
      selectPaths: [prevFolder],
    });
  }, [activeTabId, loadDirectoryIntoTab]);

  const toggleShowHidden = useCallback(async () => {
    const next = !showHiddenRef.current;
    setShowHidden(next);
    const tab = tabsRef.current.find((t) => t.id === activeTabId);
    if (tab?.path) {
      await loadDirectoryIntoTab(tab.id, tab.path, {
        pushHistory: false,
        hiddenOverride: next,
      });
    }
  }, [activeTabId, loadDirectoryIntoTab]);

  const addTab = useCallback(
    async (initialPath?: string) => {
      const targetPath =
        initialPath ||
        tabsRef.current.find((t) => t.id === activeTabId)?.path ||
        quickAccess[0]?.path ||
        roots[0]?.path ||
        ".";
      const newTab = createEmptyTab(targetPath);
      setTabs((prev) => [...prev, newTab]);
      setActiveTabId(newTab.id);
      await loadDirectoryIntoTab(newTab.id, targetPath, { pushHistory: true });
    },
    [activeTabId, loadDirectoryIntoTab, quickAccess, roots]
  );

  const closeTab = useCallback(
    (tabId: string) => {
      setTabs((prev) => {
        if (prev.length <= 1) return prev;
        const idx = prev.findIndex((t) => t.id === tabId);
        const nextTabs = prev.filter((t) => t.id !== tabId);
        if (tabId === activeTabId) {
          const fallback = nextTabs[Math.max(0, idx - 1)] ?? nextTabs[0];
          setActiveTabId(fallback.id);
        }
        return nextTabs;
      });
    },
    [activeTabId]
  );

  const setFilter = useCallback(
    (filter: string) => {
      setTabs((prev) =>
        prev.map((t) => (t.id === activeTabId ? { ...t, filter } : t))
      );
    },
    [activeTabId]
  );

  const setSelectedPaths = useCallback(
    (paths: string[]) => {
      setTabs((prev) =>
        prev.map((t) => (t.id === activeTabId ? { ...t, selectedPaths: paths } : t))
      );
    },
    [activeTabId]
  );

  const toggleSort = useCallback(
    (field: SortField) => {
      if (sortField === field) {
        setSortDirection((d) => (d === "asc" ? "desc" : "asc"));
      } else {
        setSortField(field);
        setSortDirection(field === "modifiedMs" || field === "size" ? "desc" : "asc");
      }
    },
    [sortField]
  );

  const visibleEntries = useMemo(() => {
    const query = activeTab.filter.trim().toLowerCase();
    const filtered = query
      ? activeTab.entries.filter((e) => e.name.toLowerCase().includes(query))
      : activeTab.entries;

    const sorted = [...filtered].sort((a, b) => {
      // Folders always first (Windows Explorer behavior)
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;

      let cmp = 0;
      switch (sortField) {
        case "name":
          cmp = a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true });
          break;
        case "modifiedMs":
          cmp = (a.modifiedMs ?? 0) - (b.modifiedMs ?? 0);
          break;
        case "extension":
          cmp = a.extension.localeCompare(b.extension, undefined, { sensitivity: "base" });
          if (cmp === 0) cmp = a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
          break;
        case "size":
          cmp = a.size - b.size;
          break;
      }
      return sortDirection === "asc" ? cmp : -cmp;
    });

    return sorted;
  }, [activeTab.entries, activeTab.filter, sortField, sortDirection]);

  const openItem = useCallback(
    async (entry: FileEntry) => {
      if (entry.isDir) {
        await navigateTo(entry.path);
      } else {
        try {
          await openEntry(entry.path);
        } catch (err) {
          flashStatus(err instanceof Error ? err.message : String(err));
        }
      }
    },
    [flashStatus, navigateTo]
  );

  const createFolderAction = useCallback(
    async (name: string) => {
      if (!activeTab.path) return;
      const created = await createDir(activeTab.path, name);
      await refresh(activeTab.id, [created]);
      flashStatus(`Created folder "${name}"`);
    },
    [activeTab.id, activeTab.path, flashStatus, refresh]
  );

  const createFileAction = useCallback(
    async (name: string) => {
      if (!activeTab.path) return;
      const created = await createFile(activeTab.path, name);
      await refresh(activeTab.id, [created]);
      flashStatus(`Created file "${name}"`);
    },
    [activeTab.id, activeTab.path, flashStatus, refresh]
  );

  const renameAction = useCallback(
    async (path: string, newName: string) => {
      const updated = await renameEntry(path, newName);
      await refresh(activeTab.id, [updated]);
      flashStatus(`Renamed to "${newName}"`);
    },
    [activeTab.id, flashStatus, refresh]
  );

  const copySelection = useCallback(() => {
    if (activeTab.selectedPaths.length === 0) return;
    setClipboard({ mode: "copy", paths: [...activeTab.selectedPaths] });
    flashStatus(`Copied ${activeTab.selectedPaths.length} item(s)`);
  }, [activeTab.selectedPaths, flashStatus]);

  const cutSelection = useCallback(() => {
    if (activeTab.selectedPaths.length === 0) return;
    setClipboard({ mode: "cut", paths: [...activeTab.selectedPaths] });
    flashStatus(`Cut ${activeTab.selectedPaths.length} item(s)`);
  }, [activeTab.selectedPaths, flashStatus]);

  const pasteClipboard = useCallback(async () => {
    if (!clipboard || clipboard.paths.length === 0 || !activeTab.path) return;
    try {
      const created =
        clipboard.mode === "copy"
          ? await copyEntries(clipboard.paths, activeTab.path)
          : await moveEntries(clipboard.paths, activeTab.path);
      if (clipboard.mode === "cut") {
        setClipboard(null);
      }
      await refresh(activeTab.id, created);
      flashStatus(
        `${clipboard.mode === "copy" ? "Copied" : "Moved"} ${created.length} item(s)`
      );
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    }
  }, [activeTab.id, activeTab.path, clipboard, flashStatus, refresh]);

  const trashSelection = useCallback(
    async (pathsToTrash?: string[]) => {
      const targets = pathsToTrash ?? activeTab.selectedPaths;
      if (targets.length === 0) return;
      try {
        await trashEntries(targets);
        await refresh(activeTab.id, []);
        flashStatus(`Moved ${targets.length} item(s) to Trash`);
      } catch (err) {
        flashStatus(err instanceof Error ? err.message : String(err));
      }
    },
    [activeTab.id, activeTab.selectedPaths, flashStatus, refresh]
  );

  return {
    platform,
    quickAccess,
    roots,
    tabs,
    activeTab,
    visibleEntries,
    showHidden,
    sortField,
    sortDirection,
    clipboard,
    statusMessage,
    flashStatus,
    setActiveTabId,
    navigateTo,
    refresh,
    goBack,
    goForward,
    goUp,
    toggleShowHidden,
    addTab,
    closeTab,
    setFilter,
    setSelectedPaths,
    toggleSort,
    openItem,
    createFolderAction,
    createFileAction,
    renameAction,
    copySelection,
    cutSelection,
    pasteClipboard,
    trashSelection,
  };
}
