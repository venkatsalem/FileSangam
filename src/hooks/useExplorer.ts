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
  readTextFile,
  renameEntry,
  trashEntries,
  writeTextFile,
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

const QUICK_ACCESS_STORAGE_KEY = "filesangam.quickAccess.v1";

let tabCounter = 1;

function makeTabId(): string {
  return `tab-${tabCounter++}`;
}

function createEmptyTab(path: string): TabState {
  return {
    id: makeTabId(),
    kind: "explorer",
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

function createEditorTab(filePath: string): TabState {
  return {
    id: makeTabId(),
    kind: "editor",
    title: folderTitleFromPath(filePath),
    path: filePath,
    parent: null,
    segments: [],
    entries: [],
    history: [],
    historyIndex: -1,
    selectedPaths: [],
    filter: "",
    loading: true,
    error: null,
    editorContent: "",
    editorSavedContent: "",
    editorDirty: false,
    editorSaving: false,
  };
}

function samePath(a: string, b: string, platform: PlatformKind): boolean {
  if (platform === "windows") {
    return a.toLowerCase() === b.toLowerCase();
  }
  return a === b;
}

function saveQuickAccessToStorage(items: QuickAccessEntry[]): void {
  try {
    localStorage.setItem(QUICK_ACCESS_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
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

  const platformRef = useRef(platform);
  platformRef.current = platform;

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? tabs[0],
    [tabs, activeTabId]
  );

  const activeExplorerTab = useMemo(() => {
    if (activeTab.kind === "explorer") return activeTab;
    return tabs.find((t) => t.kind === "explorer") ?? activeTab;
  }, [activeTab, tabs]);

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
              kind: "explorer",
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
        const [plat, defaultQa, rts] = await Promise.all([
          getPlatform(),
          getQuickAccess(),
          listRoots(),
        ]);
        if (cancelled) return;
        setPlatform(plat);
        setRoots(rts);

        const homeDefault = defaultQa.find((q) => q.icon === "home") ?? defaultQa[0];
        const normalizedDefaults: QuickAccessEntry[] = defaultQa.map((q) => ({
          ...q,
          locked: q.icon === "home",
        }));

        let finalQa = normalizedDefaults;
        try {
          const savedRaw = localStorage.getItem(QUICK_ACCESS_STORAGE_KEY);
          if (savedRaw) {
            const parsed = JSON.parse(savedRaw);
            if (Array.isArray(parsed) && parsed.length > 0) {
              const validSaved: QuickAccessEntry[] = parsed
                .filter(
                  (item): item is QuickAccessEntry =>
                    Boolean(item && typeof item.path === "string" && typeof item.name === "string")
                )
                .map((item) => ({
                  name: item.name,
                  path: item.path,
                  icon: item.icon || "folder",
                  locked: item.icon === "home",
                }));

              if (homeDefault) {
                const withoutHome = validSaved.filter(
                  (q) => q.icon !== "home" && !samePath(q.path, homeDefault.path, plat)
                );
                finalQa = [{ ...homeDefault, locked: true }, ...withoutHome];
              } else if (validSaved.length > 0) {
                finalQa = validSaved;
              }
            }
          }
        } catch {
          finalQa = normalizedDefaults;
        }

        setQuickAccess(finalQa);
        saveQuickAccessToStorage(finalQa);

        const initialPath = homeDefault?.path || finalQa[0]?.path || rts[0]?.path || ".";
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

  const addQuickAccess = useCallback(
    async (dirPath: string, customName?: string) => {
      const listing = await listDir(dirPath, false, true);
      const resolvedPath = listing.path;
      const plat = platformRef.current;

      setQuickAccess((prev) => {
        if (prev.some((item) => samePath(item.path, resolvedPath, plat))) {
          flashStatus(`"${folderTitleFromPath(resolvedPath)}" is already in Quick Access`);
          return prev;
        }
        const entry: QuickAccessEntry = {
          name: customName?.trim() || folderTitleFromPath(resolvedPath),
          path: resolvedPath,
          icon: "folder",
          locked: false,
        };
        const next = [...prev, entry];
        saveQuickAccessToStorage(next);
        flashStatus(`Pinned "${entry.name}" to Quick Access`);
        return next;
      });
    },
    [flashStatus]
  );

  const removeQuickAccess = useCallback(
    (path: string) => {
      const plat = platformRef.current;
      setQuickAccess((prev) => {
        const target = prev.find((item) => samePath(item.path, path, plat));
        if (!target || target.locked || target.icon === "home") {
          return prev;
        }
        const next = prev.filter((item) => !samePath(item.path, path, plat));
        saveQuickAccessToStorage(next);
        flashStatus(`Removed "${target.name}" from Quick Access`);
        return next;
      });
    },
    [flashStatus]
  );

  const navigateTo = useCallback(
    async (path: string, tabId?: string) => {
      const current = tabsRef.current.find((t) => t.id === (tabId ?? activeTabId));
      if (current && current.kind === "explorer") {
        await loadDirectoryIntoTab(current.id, path, { pushHistory: true });
        return;
      }

      const existingExplorer = tabsRef.current.find((t) => t.kind === "explorer");
      if (existingExplorer) {
        setActiveTabId(existingExplorer.id);
        await loadDirectoryIntoTab(existingExplorer.id, path, { pushHistory: true });
      } else {
        const newTab = createEmptyTab(path);
        setTabs((prev) => [...prev, newTab]);
        setActiveTabId(newTab.id);
        await loadDirectoryIntoTab(newTab.id, path, { pushHistory: true });
      }
    },
    [activeTabId, loadDirectoryIntoTab]
  );

  const refresh = useCallback(
    async (tabId = activeTabId, selectPaths?: string[]) => {
      const target = tabsRef.current.find((t) => t.id === tabId);
      if (!target || !target.path || target.kind !== "explorer") return;
      await loadDirectoryIntoTab(tabId, target.path, {
        pushHistory: false,
        selectPaths: selectPaths ?? target.selectedPaths,
      });
    },
    [activeTabId, loadDirectoryIntoTab]
  );

  const goBack = useCallback(async () => {
    const tab = tabsRef.current.find((t) => t.id === activeTabId);
    if (!tab || tab.kind !== "explorer" || tab.historyIndex <= 0) return;
    const nextIdx = tab.historyIndex - 1;
    const nextPath = tab.history[nextIdx];
    setTabs((prev) =>
      prev.map((t) => (t.id === tab.id ? { ...t, historyIndex: nextIdx } : t))
    );
    await loadDirectoryIntoTab(tab.id, nextPath, { pushHistory: false });
  }, [activeTabId, loadDirectoryIntoTab]);

  const goForward = useCallback(async () => {
    const tab = tabsRef.current.find((t) => t.id === activeTabId);
    if (!tab || tab.kind !== "explorer" || tab.historyIndex >= tab.history.length - 1) return;
    const nextIdx = tab.historyIndex + 1;
    const nextPath = tab.history[nextIdx];
    setTabs((prev) =>
      prev.map((t) => (t.id === tab.id ? { ...t, historyIndex: nextIdx } : t))
    );
    await loadDirectoryIntoTab(tab.id, nextPath, { pushHistory: false });
  }, [activeTabId, loadDirectoryIntoTab]);

  const goUp = useCallback(async () => {
    const tab = tabsRef.current.find((t) => t.id === activeTabId);
    if (!tab || tab.kind !== "explorer" || !tab.parent) return;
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
    if (tab?.kind === "explorer" && tab.path) {
      await loadDirectoryIntoTab(tab.id, tab.path, {
        pushHistory: false,
        hiddenOverride: next,
      });
    }
  }, [activeTabId, loadDirectoryIntoTab]);

  const addTab = useCallback(
    async (initialPath?: string) => {
      const currentExplorer =
        tabsRef.current.find((t) => t.id === activeTabId && t.kind === "explorer") ??
        tabsRef.current.find((t) => t.kind === "explorer");
      const targetPath =
        initialPath ||
        currentExplorer?.path ||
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

  const openFileForEdit = useCallback(
    async (filePath: string) => {
      const plat = platformRef.current;
      const existing = tabsRef.current.find(
        (t) => t.kind === "editor" && samePath(t.path, filePath, plat)
      );
      if (existing) {
        setActiveTabId(existing.id);
        return;
      }

      const newTab = createEditorTab(filePath);
      setTabs((prev) => [...prev, newTab]);
      setActiveTabId(newTab.id);

      try {
        const content = await readTextFile(filePath);
        setTabs((prev) =>
          prev.map((t) =>
            t.id === newTab.id
              ? {
                  ...t,
                  loading: false,
                  error: null,
                  editorContent: content,
                  editorSavedContent: content,
                  editorDirty: false,
                }
              : t
          )
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        setTabs((prev) =>
          prev.map((t) =>
            t.id === newTab.id ? { ...t, loading: false, error: message } : t
          )
        );
      }
    },
    []
  );

  const updateEditorContent = useCallback((tabId: string, nextContent: string) => {
    setTabs((prev) =>
      prev.map((t) => {
        if (t.id !== tabId || t.kind !== "editor") return t;
        return {
          ...t,
          editorContent: nextContent,
          editorDirty: nextContent !== (t.editorSavedContent ?? ""),
        };
      })
    );
  }, []);

  const saveEditorTab = useCallback(
    async (tabId: string): Promise<boolean> => {
      const tab = tabsRef.current.find((t) => t.id === tabId);
      if (!tab || tab.kind !== "editor") return false;

      const contentToSave = tab.editorContent ?? "";
      setTabs((prev) =>
        prev.map((t) => (t.id === tabId ? { ...t, editorSaving: true, error: null } : t))
      );

      try {
        await writeTextFile(tab.path, contentToSave);
        setTabs((prev) =>
          prev.map((t) =>
            t.id === tabId
              ? {
                  ...t,
                  editorSaving: false,
                  editorSavedContent: contentToSave,
                  editorDirty: false,
                  error: null,
                }
              : t
          )
        );
        flashStatus(`Saved "${tab.title}"`);
        return true;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        setTabs((prev) =>
          prev.map((t) =>
            t.id === tabId ? { ...t, editorSaving: false, error: message } : t
          )
        );
        flashStatus(message);
        return false;
      }
    },
    [flashStatus]
  );

  const revertEditorTab = useCallback(
    async (tabId: string) => {
      const tab = tabsRef.current.find((t) => t.id === tabId);
      if (!tab || tab.kind !== "editor") return;
      try {
        const content = await readTextFile(tab.path);
        setTabs((prev) =>
          prev.map((t) =>
            t.id === tabId
              ? {
                  ...t,
                  loading: false,
                  error: null,
                  editorContent: content,
                  editorSavedContent: content,
                  editorDirty: false,
                }
              : t
          )
        );
        flashStatus(`Reverted "${tab.title}"`);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        flashStatus(message);
      }
    },
    [flashStatus]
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
      const targetDir = activeExplorerTab.path;
      if (!targetDir) return;
      const trimmed = name.trim();
      const created = await createDir(targetDir, trimmed);
      await refresh(activeExplorerTab.id, [created]);
      const hiddenNote =
        trimmed.startsWith(".") && !showHiddenRef.current
          ? " (hidden — toggle Show Hidden to view)"
          : "";
      flashStatus(`Created folder "${trimmed}"${hiddenNote}`);
    },
    [activeExplorerTab.id, activeExplorerTab.path, flashStatus, refresh]
  );

  const createFileAction = useCallback(
    async (name: string) => {
      const targetDir = activeExplorerTab.path;
      if (!targetDir) return;
      const trimmed = name.trim();
      const created = await createFile(targetDir, trimmed);
      await refresh(activeExplorerTab.id, [created]);
      const hiddenNote =
        trimmed.startsWith(".") && !showHiddenRef.current
          ? " (hidden — toggle Show Hidden to view)"
          : "";
      flashStatus(`Created file "${trimmed}"${hiddenNote}`);
    },
    [activeExplorerTab.id, activeExplorerTab.path, flashStatus, refresh]
  );

  const renameAction = useCallback(
    async (path: string, newName: string) => {
      const updated = await renameEntry(path, newName);
      await refresh(activeExplorerTab.id, [updated]);
      flashStatus(`Renamed to "${newName}"`);
    },
    [activeExplorerTab.id, flashStatus, refresh]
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
    if (!clipboard || clipboard.paths.length === 0 || !activeExplorerTab.path) return;
    try {
      const created =
        clipboard.mode === "copy"
          ? await copyEntries(clipboard.paths, activeExplorerTab.path)
          : await moveEntries(clipboard.paths, activeExplorerTab.path);
      if (clipboard.mode === "cut") {
        setClipboard(null);
      }
      await refresh(activeExplorerTab.id, created);
      flashStatus(
        `${clipboard.mode === "copy" ? "Copied" : "Moved"} ${created.length} item(s)`
      );
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    }
  }, [activeExplorerTab.id, activeExplorerTab.path, clipboard, flashStatus, refresh]);

  const trashSelection = useCallback(
    async (pathsToTrash?: string[]) => {
      const targets = pathsToTrash ?? activeTab.selectedPaths;
      if (targets.length === 0) return;
      try {
        await trashEntries(targets);
        await refresh(activeExplorerTab.id, []);
        flashStatus(`Moved ${targets.length} item(s) to Trash`);
      } catch (err) {
        flashStatus(err instanceof Error ? err.message : String(err));
      }
    },
    [activeExplorerTab.id, activeTab.selectedPaths, flashStatus, refresh]
  );

  return {
    platform,
    quickAccess,
    roots,
    tabs,
    activeTab,
    activeExplorerTab,
    visibleEntries,
    showHidden,
    sortField,
    sortDirection,
    clipboard,
    statusMessage,
    flashStatus,
    setActiveTabId,
    addQuickAccess,
    removeQuickAccess,
    navigateTo,
    refresh,
    goBack,
    goForward,
    goUp,
    toggleShowHidden,
    addTab,
    closeTab,
    openFileForEdit,
    updateEditorContent,
    saveEditorTab,
    revertEditorTab,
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
