import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronRight,
  Eye,
  EyeOff,
  FilePlus,
  FolderPlus,
  Moon,
  RefreshCw,
  Search,
  Sun,
  Terminal,
} from "lucide-react";
import type { PathSegment } from "../types/explorer";

interface ToolbarProps {
  currentPath: string;
  segments: PathSegment[];
  canGoBack: boolean;
  canGoForward: boolean;
  canGoUp: boolean;
  filter: string;
  showHidden: boolean;
  terminalOpen: boolean;
  theme: "dark" | "light";
  isMac: boolean;
  focusAddressSignal: number;
  focusFilterSignal: number;
  onBack: () => void;
  onForward: () => void;
  onUp: () => void;
  onRefresh: () => void;
  onNavigate: (path: string) => void;
  onFilterChange: (value: string) => void;
  onToggleHidden: () => void;
  onToggleTerminal: () => void;
  onToggleTheme: () => void;
  onNewFolder: () => void;
  onNewFile: () => void;
  onFocusFileList: (selectFirst: boolean) => void;
}

export function Toolbar({
  currentPath,
  segments,
  canGoBack,
  canGoForward,
  canGoUp,
  filter,
  showHidden,
  terminalOpen,
  theme,
  isMac,
  focusAddressSignal,
  focusFilterSignal,
  onBack,
  onForward,
  onUp,
  onRefresh,
  onNavigate,
  onFilterChange,
  onToggleHidden,
  onToggleTerminal,
  onToggleTheme,
  onNewFolder,
  onNewFile,
  onFocusFileList,
}: ToolbarProps) {
  const [editingPath, setEditingPath] = useState(false);
  const [draftPath, setDraftPath] = useState(currentPath);
  const pathInputRef = useRef<HTMLInputElement>(null);
  const filterInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraftPath(currentPath);
  }, [currentPath]);

  useEffect(() => {
    if (focusAddressSignal > 0) {
      setDraftPath(currentPath);
      setEditingPath(true);
    }
  }, [focusAddressSignal, currentPath]);

  useEffect(() => {
    if (editingPath) {
      requestAnimationFrame(() => {
        pathInputRef.current?.focus();
        pathInputRef.current?.select();
      });
    }
  }, [editingPath]);

  useEffect(() => {
    if (focusFilterSignal > 0) {
      filterInputRef.current?.focus();
      filterInputRef.current?.select();
    }
  }, [focusFilterSignal]);

  const commitPath = () => {
    const trimmed = draftPath.trim();
    setEditingPath(false);
    if (trimmed && trimmed !== currentPath) {
      onNavigate(trimmed);
    }
  };

  return (
    <div className="toolbar">
      <div className="nav-buttons">
        <button
          type="button"
          className="icon-btn"
          disabled={!canGoBack}
          onClick={onBack}
          title={isMac ? "Back (Cmd+[)" : "Back (Alt+Left)"}
          aria-label="Back"
        >
          <ArrowLeft size={16} />
        </button>
        <button
          type="button"
          className="icon-btn"
          disabled={!canGoForward}
          onClick={onForward}
          title={isMac ? "Forward (Cmd+])" : "Forward (Alt+Right)"}
          aria-label="Forward"
        >
          <ArrowRight size={16} />
        </button>
        <button
          type="button"
          className="icon-btn"
          disabled={!canGoUp}
          onClick={onUp}
          title={isMac ? "Up to Parent (Cmd+Up / Backspace)" : "Up to Parent (Alt+Up / Backspace)"}
          aria-label="Up to parent folder"
        >
          <ArrowUp size={16} />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={onRefresh}
          title="Refresh (F5 / Cmd+R)"
          aria-label="Refresh"
        >
          <RefreshCw size={15} />
        </button>
      </div>

      {/* Clickable breadcrumbs that switch to editable address input */}
      <div
        className={`address-bar ${editingPath ? "editing" : ""}`}
        onClick={() => {
          if (!editingPath) {
            setDraftPath(currentPath);
            setEditingPath(true);
          }
        }}
        title="Click or press Ctrl/Cmd+L to edit path"
      >
        {editingPath ? (
          <input
            ref={pathInputRef}
            className="address-input"
            value={draftPath}
            onChange={(e) => setDraftPath(e.target.value)}
            onBlur={commitPath}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitPath();
              } else if (e.key === "Escape") {
                e.preventDefault();
                setDraftPath(currentPath);
                setEditingPath(false);
              }
            }}
            spellCheck={false}
          />
        ) : (
          <div className="breadcrumbs">
            {segments.map((seg, idx) => (
              <span key={seg.path} className="crumb-group">
                {idx > 0 && <ChevronRight size={13} className="crumb-sep" />}
                <button
                  type="button"
                  className="crumb-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    onNavigate(seg.path);
                  }}
                >
                  {seg.name}
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="filter-box">
        <Search size={14} className="filter-icon" />
        <input
          ref={filterInputRef}
          className="filter-input"
          value={filter}
          onChange={(e) => onFilterChange(e.target.value)}
          placeholder={isMac ? "Filter (Cmd+F or /)" : "Filter (Ctrl+F or /)"}
          aria-label="Filter current folder"
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "Enter") {
              e.preventDefault();
              onFocusFileList(true);
            } else if (e.key === "Escape") {
              e.preventDefault();
              if (filter) {
                onFilterChange("");
              }
              onFocusFileList(false);
            }
          }}
        />
      </div>

      <div className="action-buttons">
        <button
          type="button"
          className="icon-btn"
          onClick={onNewFolder}
          title="New Folder (Ctrl/Cmd+Shift+N)"
          aria-label="New Folder"
        >
          <FolderPlus size={16} />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={onNewFile}
          title="New Empty File"
          aria-label="New File"
        >
          <FilePlus size={16} />
        </button>
        <button
          type="button"
          className={`icon-btn ${showHidden ? "active" : ""}`}
          onClick={onToggleHidden}
          title={showHidden ? "Hide Hidden Files" : "Show Hidden Files"}
          aria-label="Toggle Hidden Files"
        >
          {showHidden ? <Eye size={16} /> : <EyeOff size={16} />}
        </button>
        <button
          type="button"
          className={`terminal-toggle-btn ${terminalOpen ? "active" : ""}`}
          onClick={onToggleTerminal}
          title="Toggle Docked Terminal (Ctrl+`)"
          aria-label="Toggle Docked Terminal"
        >
          <Terminal size={15} />
          <span>Terminal</span>
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={onToggleTheme}
          title={`Switch to ${theme === "dark" ? "Light" : "Dark"} Theme`}
          aria-label="Toggle Theme"
        >
          {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
        </button>
      </div>
    </div>
  );
}
