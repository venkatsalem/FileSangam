import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  File,
  FileCode2,
  FileImage,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Pencil,
  Pin,
  Terminal,
} from "lucide-react";
import { formatBytes, formatTimestamp } from "../lib/api";
import type { ClipboardState, FileEntry, SortDirection, SortField } from "../types/explorer";

interface FileListProps {
  entries: FileEntry[];
  selectedPaths: string[];
  clipboard: ClipboardState | null;
  sortField: SortField;
  sortDirection: SortDirection;
  loading: boolean;
  error: string | null;
  isMac: boolean;
  onSelect: (paths: string[]) => void;
  onOpen: (entry: FileEntry) => void;
  onOpenInNewTab: (path: string) => void;
  onGoUp: () => void;
  onSort: (field: SortField) => void;
  onRename: (path: string, newName: string) => Promise<void>;
  onCut: () => void;
  onCopy: () => void;
  onPaste: () => void;
  onTrash: (paths: string[]) => void;
  onOpenTerminalHere: (dirPath: string) => void;
  onEditFile: (filePath: string) => void;
  onPinQuickAccess: (dirPath: string) => void;
  onNewFolder: () => void;
  onNewFile: () => void;
  onFocusFilter: () => void;
  focusListSignal: number;
  currentPath: string;
}

const CODE_EXTS = new Set(["ts", "tsx", "js", "jsx", "rs", "py", "json", "toml", "yml", "yaml", "css", "html", "sh", "ps1"]);
const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "gif", "webp", "svg", "ico", "bmp"]);
const TEXT_EXTS = new Set(["md", "txt", "log", "csv"]);

function EntryIcon({ entry }: { entry: FileEntry }) {
  if (entry.isDir) return <Folder size={16} className="entry-icon folder" />;
  if (CODE_EXTS.has(entry.extension)) return <FileCode2 size={16} className="entry-icon code" />;
  if (IMAGE_EXTS.has(entry.extension)) return <FileImage size={16} className="entry-icon image" />;
  if (TEXT_EXTS.has(entry.extension)) return <FileText size={16} className="entry-icon text" />;
  return <File size={16} className="entry-icon" />;
}

interface ContextMenuState {
  x: number;
  y: number;
  entry: FileEntry | null;
}

export function FileList({
  entries,
  selectedPaths,
  clipboard,
  sortField,
  sortDirection,
  loading,
  error,
  isMac,
  onSelect,
  onOpen,
  onOpenInNewTab,
  onGoUp,
  onSort,
  onRename,
  onCut,
  onCopy,
  onPaste,
  onTrash,
  onOpenTerminalHere,
  onEditFile,
  onPinQuickAccess,
  onNewFolder,
  onNewFile,
  onFocusFilter,
  focusListSignal,
  currentPath,
}: FileListProps) {
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [menuPos, setMenuPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const [typeAheadQuery, setTypeAheadQuery] = useState("");
  const lastAnchorRef = useRef<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);
  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const typeAheadTimerRef = useRef<number | null>(null);

  const selectedSet = new Set(selectedPaths);
  const cutSet = new Set(clipboard?.mode === "cut" ? clipboard.paths : []);

  useEffect(() => {
    if (renamingPath) {
      requestAnimationFrame(() => {
        const input = renameInputRef.current;
        if (!input) return;
        input.focus();
        const dotIdx = renameDraft.lastIndexOf(".");
        if (dotIdx > 0) {
          input.setSelectionRange(0, dotIdx);
        } else {
          input.select();
        }
      });
    }
  }, [renamingPath]);

  useEffect(() => {
    if (!contextMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (contextMenuRef.current?.contains(e.target as Node)) return;
      setContextMenu(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setContextMenu(null);
        listRef.current?.focus();
      }
    };
    const close = () => setContextMenu(null);
    window.addEventListener("mousedown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("blur", close);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("mousedown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("blur", close);
      window.removeEventListener("resize", close);
    };
  }, [contextMenu]);

  useLayoutEffect(() => {
    if (!contextMenu) return;
    const el = contextMenuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 8;
    let left = contextMenu.x;
    let top = contextMenu.y;

    if (left + rect.width + pad > window.innerWidth) {
      left = Math.max(pad, window.innerWidth - rect.width - pad);
    }
    if (top + rect.height + pad > window.innerHeight) {
      const flipped = contextMenu.y - rect.height;
      top =
        flipped >= pad
          ? flipped
          : Math.max(pad, window.innerHeight - rect.height - pad);
    }

    setMenuPos({ left, top });
  }, [contextMenu]);

  useEffect(() => {
    setTypeAheadQuery("");
    if (typeAheadTimerRef.current !== null) {
      window.clearTimeout(typeAheadTimerRef.current);
      typeAheadTimerRef.current = null;
    }
  }, [currentPath]);

  useEffect(() => {
    return () => {
      if (typeAheadTimerRef.current !== null) {
        window.clearTimeout(typeAheadTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (focusListSignal > 0) {
      listRef.current?.focus();
    }
  }, [focusListSignal]);

  useEffect(() => {
    const lastSelected = selectedPaths[selectedPaths.length - 1];
    if (!lastSelected) return;
    rowRefs.current.get(lastSelected)?.scrollIntoView({ block: "nearest" });
  }, [selectedPaths]);

  const startRename = (entry: FileEntry) => {
    setRenamingPath(entry.path);
    setRenameDraft(entry.name);
  };

  const commitRename = async () => {
    if (!renamingPath) return;
    const targetPath = renamingPath;
    const nextName = renameDraft.trim();
    setRenamingPath(null);
    if (!nextName) return;
    try {
      await onRename(targetPath, nextName);
    } catch {
      // handled via status / error
    }
  };

  const handleRowClick = (entry: FileEntry, idx: number, e: React.MouseEvent) => {
    const modKey = isMac ? e.metaKey : e.ctrlKey;
    if (e.shiftKey && lastAnchorRef.current) {
      const anchorIdx = entries.findIndex((it) => it.path === lastAnchorRef.current);
      if (anchorIdx !== -1) {
        const [start, end] = anchorIdx < idx ? [anchorIdx, idx] : [idx, anchorIdx];
        onSelect(entries.slice(start, end + 1).map((it) => it.path));
        return;
      }
    }
    if (modKey) {
      if (selectedSet.has(entry.path)) {
        onSelect(selectedPaths.filter((p) => p !== entry.path));
      } else {
        onSelect([...selectedPaths, entry.path]);
      }
      lastAnchorRef.current = entry.path;
      return;
    }
    onSelect([entry.path]);
    lastAnchorRef.current = entry.path;
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (renamingPath) return;

    const modKey = isMac ? e.metaKey : e.ctrlKey;

    if (e.key === "ArrowDown" && !e.altKey && !e.metaKey) {
      e.preventDefault();
      if (entries.length === 0) return;
      const lastSelected = selectedPaths[selectedPaths.length - 1];
      const curIdx = entries.findIndex((it) => it.path === lastSelected);
      const nextIdx = curIdx < 0 ? 0 : Math.min(entries.length - 1, curIdx + 1);
      onSelect([entries[nextIdx].path]);
      lastAnchorRef.current = entries[nextIdx].path;
      return;
    }

    if (e.key === "ArrowUp" && !e.altKey && !e.metaKey) {
      e.preventDefault();
      if (entries.length === 0) return;
      const lastSelected = selectedPaths[selectedPaths.length - 1];
      const curIdx = entries.findIndex((it) => it.path === lastSelected);
      const nextIdx = curIdx <= 0 ? 0 : curIdx - 1;
      onSelect([entries[nextIdx].path]);
      lastAnchorRef.current = entries[nextIdx].path;
      return;
    }

    if (
      e.key === "Backspace" && !isMac ||
      (e.altKey && e.key === "ArrowUp") ||
      (isMac && e.metaKey && e.key === "ArrowUp")
    ) {
      e.preventDefault();
      onGoUp();
      return;
    }

    if (e.key === "Enter" || (isMac && e.metaKey && e.key === "ArrowDown")) {
      if (selectedPaths.length === 1) {
        const item = entries.find((it) => it.path === selectedPaths[0]);
        if (item) {
          e.preventDefault();
          onOpen(item);
        }
      }
      return;
    }

    if (e.key === "F2" && selectedPaths.length === 1) {
      const item = entries.find((it) => it.path === selectedPaths[0]);
      if (item) {
        e.preventDefault();
        startRename(item);
      }
      return;
    }

    if (modKey && e.key.toLowerCase() === "e" && selectedPaths.length === 1) {
      const item = entries.find((it) => it.path === selectedPaths[0]);
      if (item && !item.isDir) {
        e.preventDefault();
        onEditFile(item.path);
      }
      return;
    }

    if (modKey && e.key.toLowerCase() === "a") {
      e.preventDefault();
      onSelect(entries.map((it) => it.path));
      return;
    }

    if (modKey && e.key.toLowerCase() === "x") {
      e.preventDefault();
      onCut();
      return;
    }

    if (modKey && e.key.toLowerCase() === "c") {
      e.preventDefault();
      onCopy();
      return;
    }

    if (modKey && e.key.toLowerCase() === "v") {
      e.preventDefault();
      onPaste();
      return;
    }

    if (e.key === "Delete" || (isMac && e.metaKey && e.key === "Backspace")) {
      if (selectedPaths.length > 0) {
        e.preventDefault();
        onTrash(selectedPaths);
      }
      return;
    }

    if (e.key === "Escape" && typeAheadQuery) {
      e.preventDefault();
      setTypeAheadQuery("");
      if (typeAheadTimerRef.current !== null) {
        window.clearTimeout(typeAheadTimerRef.current);
        typeAheadTimerRef.current = null;
      }
      return;
    }

    if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      if (e.key === "/") {
        e.preventDefault();
        setTypeAheadQuery("");
        onFocusFilter();
        return;
      }

      if (e.key.length === 1 && (e.key !== " " || typeAheadQuery.length > 0)) {
        e.preventDefault();
        const ch = e.key.toLowerCase();

        if (typeAheadTimerRef.current !== null) {
          window.clearTimeout(typeAheadTimerRef.current);
        }
        typeAheadTimerRef.current = window.setTimeout(() => {
          setTypeAheadQuery("");
          typeAheadTimerRef.current = null;
        }, 1100);

        let match: FileEntry | undefined;
        let nextQuery = typeAheadQuery + ch;

        if (typeAheadQuery.length === 1 && typeAheadQuery === ch) {
          nextQuery = ch;
          const lastSelected = selectedPaths[selectedPaths.length - 1];
          const curIdx = entries.findIndex((it) => it.path === lastSelected);
          if (entries.length > 0) {
            for (let offset = 1; offset <= entries.length; offset++) {
              const candidate = entries[(Math.max(-1, curIdx) + offset) % entries.length];
              if (candidate.name.toLowerCase().startsWith(ch)) {
                match = candidate;
                break;
              }
            }
          }
        } else {
          match =
            entries.find((it) => it.name.toLowerCase().startsWith(nextQuery)) ??
            entries.find((it) => it.name.toLowerCase().includes(nextQuery));
        }

        setTypeAheadQuery(nextQuery);
        if (match) {
          onSelect([match.path]);
          lastAnchorRef.current = match.path;
        }
      }
    }
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) return null;
    return sortDirection === "asc" ? <ArrowUp size={12} /> : <ArrowDown size={12} />;
  };

  return (
    <div
      ref={listRef}
      className="file-list-container"
      tabIndex={0}
      onKeyDown={handleKeyDown}
    >
      <div
        className="file-list-header"
        onContextMenu={(e) => {
          e.preventDefault();
        }}
      >
        <button type="button" className="col-header col-name" onClick={() => onSort("name")}>
          <span>Name</span>
          {renderSortIcon("name")}
        </button>
        <button
          type="button"
          className="col-header col-modified"
          onClick={() => onSort("modifiedMs")}
        >
          <span>Date modified</span>
          {renderSortIcon("modifiedMs")}
        </button>
        <button
          type="button"
          className="col-header col-type"
          onClick={() => onSort("extension")}
        >
          <span>Type</span>
          {renderSortIcon("extension")}
        </button>
        <button type="button" className="col-header col-size" onClick={() => onSort("size")}>
          <span>Size</span>
          {renderSortIcon("size")}
        </button>
      </div>

      <div
        className="file-list-body"
        onClick={() => onSelect([])}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onSelect([]);
          listRef.current?.focus();
          setMenuPos({ left: e.clientX, top: e.clientY });
          setContextMenu({ x: e.clientX, y: e.clientY, entry: null });
        }}
      >
        {error && <div className="list-banner error">{error}</div>}
        {loading && entries.length === 0 && (
          <div className="list-banner">Loading directory...</div>
        )}
        {!loading && !error && entries.length === 0 && (
          <div className="list-banner">This folder is empty.</div>
        )}

        {entries.map((entry, idx) => {
          const isSelected = selectedSet.has(entry.path);
          const isCut = cutSet.has(entry.path);
          const isRenaming = renamingPath === entry.path;

          return (
            <div
              key={entry.path}
              ref={(el) => {
                if (el) {
                  rowRefs.current.set(entry.path, el);
                } else {
                  rowRefs.current.delete(entry.path);
                }
              }}
              className={`file-row ${isSelected ? "selected" : ""} ${
                entry.isHidden ? "hidden-entry" : ""
              } ${isCut ? "cut-entry" : ""}`}
              onClick={(e) => {
                e.stopPropagation();
                listRef.current?.focus();
                handleRowClick(entry, idx, e);
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                onOpen(entry);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!selectedSet.has(entry.path)) {
                  onSelect([entry.path]);
                }
                setMenuPos({ left: e.clientX, top: e.clientY });
                setContextMenu({ x: e.clientX, y: e.clientY, entry });
              }}
            >
              <div className="cell col-name">
                <EntryIcon entry={entry} />
                {isRenaming ? (
                  <input
                    ref={renameInputRef}
                    className="rename-input"
                    value={renameDraft}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onBlur={commitRename}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === "Enter") {
                        e.preventDefault();
                        commitRename();
                      } else if (e.key === "Escape") {
                        e.preventDefault();
                        setRenamingPath(null);
                      }
                    }}
                  />
                ) : (
                  <span className="entry-name">{entry.name}</span>
                )}
                {!entry.isDir && !isRenaming && (
                  <button
                    type="button"
                    className="row-edit-btn"
                    title="Edit in Tab (Ctrl/Cmd+E)"
                    aria-label={`Edit ${entry.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onEditFile(entry.path);
                    }}
                  >
                    <Pencil size={12} />
                  </button>
                )}
              </div>
              <div className="cell col-modified">{formatTimestamp(entry.modifiedMs)}</div>
              <div className="cell col-type">
                {entry.isDir
                  ? "File folder"
                  : entry.extension
                    ? `${entry.extension.toUpperCase()} File`
                    : "File"}
              </div>
              <div className="cell col-size">
                {entry.isDir ? "" : formatBytes(entry.size)}
              </div>
            </div>
          );
        })}
      </div>

      {contextMenu && (
        <div
          ref={contextMenuRef}
          className="context-menu"
          style={{ top: menuPos.top, left: menuPos.left }}
          onClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
        >
          {!contextMenu.entry && (
            <>
              <button
                type="button"
                className="ctx-item"
                disabled={!currentPath}
                onClick={() => {
                  setContextMenu(null);
                  onNewFolder();
                }}
              >
                <FolderPlus size={14} />
                <span>New Folder</span>
                <span className="ctx-shortcut">{isMac ? "⌘⇧N" : "Ctrl+Shift+N"}</span>
              </button>
              <button
                type="button"
                className="ctx-item"
                disabled={!currentPath}
                onClick={() => {
                  setContextMenu(null);
                  onNewFile();
                }}
              >
                <FilePlus size={14} />
                <span>New File</span>
              </button>
            </>
          )}
          {contextMenu.entry && (
            <>
              {!contextMenu.entry.isDir && (
                <button
                  type="button"
                  className="ctx-item"
                  onClick={() => {
                    onEditFile(contextMenu.entry!.path);
                    setContextMenu(null);
                  }}
                >
                  <Pencil size={14} />
                  <span>Edit in Tab</span>
                </button>
              )}
              <button
                type="button"
                className="ctx-item"
                onClick={() => {
                  onOpen(contextMenu.entry!);
                  setContextMenu(null);
                }}
              >
                <FolderOpen size={14} />
                <span>Open</span>
              </button>
              {contextMenu.entry.isDir && (
                <>
                  <button
                    type="button"
                    className="ctx-item"
                    onClick={() => {
                      onOpenInNewTab(contextMenu.entry!.path);
                      setContextMenu(null);
                    }}
                  >
                    <span>Open in New Tab</span>
                  </button>
                  <button
                    type="button"
                    className="ctx-item"
                    onClick={() => {
                      onPinQuickAccess(contextMenu.entry!.path);
                      setContextMenu(null);
                    }}
                  >
                    <Pin size={14} />
                    <span>Pin to Quick Access</span>
                  </button>
                </>
              )}
              <div className="ctx-sep" />
              <button
                type="button"
                className="ctx-item"
                onClick={() => {
                  onCut();
                  setContextMenu(null);
                }}
              >
                <span>Cut</span>
              </button>
              <button
                type="button"
                className="ctx-item"
                onClick={() => {
                  onCopy();
                  setContextMenu(null);
                }}
              >
                <span>Copy</span>
              </button>
            </>
          )}
          {clipboard && clipboard.paths.length > 0 && (
            <>
              {!contextMenu.entry && <div className="ctx-sep" />}
              <button
                type="button"
                className="ctx-item"
                disabled={!currentPath}
                onClick={() => {
                  onPaste();
                  setContextMenu(null);
                }}
              >
                <span>Paste ({clipboard.paths.length})</span>
              </button>
            </>
          )}
          {contextMenu.entry && (
            <>
              <button
                type="button"
                className="ctx-item"
                onClick={() => {
                  startRename(contextMenu.entry!);
                  setContextMenu(null);
                }}
              >
                <span>Rename (F2)</span>
              </button>
              <button
                type="button"
                className="ctx-item"
                onClick={() => {
                  navigator.clipboard?.writeText(contextMenu.entry!.path);
                  setContextMenu(null);
                }}
              >
                <span>Copy Full Path</span>
              </button>
            </>
          )}
          <div className="ctx-sep" />
          <button
            type="button"
            className="ctx-item"
            disabled={!contextMenu.entry?.isDir && !currentPath}
            onClick={() => {
              const targetDir = contextMenu.entry?.isDir
                ? contextMenu.entry.path
                : currentPath;
              onOpenTerminalHere(targetDir);
              setContextMenu(null);
            }}
          >
            <Terminal size={14} />
            <span>cd Terminal Here</span>
          </button>
          {contextMenu.entry && (
            <>
              <div className="ctx-sep" />
              <button
                type="button"
                className="ctx-item danger"
                onClick={() => {
                  onTrash(selectedPaths.length > 0 ? selectedPaths : [contextMenu.entry!.path]);
                  setContextMenu(null);
                }}
              >
                <span>Move to Trash</span>
              </button>
            </>
          )}
        </div>
      )}

      {typeAheadQuery && (
        <div className="typeahead-pill" aria-live="polite">
          <span className="typeahead-label">Jump:</span>
          <span className="typeahead-query">{typeAheadQuery}</span>
        </div>
      )}
    </div>
  );
}
