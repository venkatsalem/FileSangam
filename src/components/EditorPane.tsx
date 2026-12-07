import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  ExternalLink,
  FileCode2,
  FolderOpen,
  FolderSearch,
  RotateCcw,
  Save,
} from "lucide-react";
import type { ExternalApp } from "../lib/api";

interface EditorPaneProps {
  path: string;
  title: string;
  content: string;
  dirty: boolean;
  saving: boolean;
  loading: boolean;
  error: string | null;
  isMac: boolean;
  externalApps: ExternalApp[];
  onChange: (next: string) => void;
  onSave: () => void;
  onRevert: () => void;
  onRevealFolder: () => void;
  onRevealInOs: () => void;
  onOpenDefault: () => void;
  onOpenWithApp: (app: ExternalApp) => void;
}

export function EditorPane({
  path,
  title,
  content,
  dirty,
  saving,
  loading,
  error,
  isMac,
  externalApps,
  onChange,
  onSave,
  onRevert,
  onRevealFolder,
  onRevealInOs,
  onOpenDefault,
  onOpenWithApp,
}: EditorPaneProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const gutterRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  const lineCount = useMemo(() => {
    if (!content) return 1;
    let lines = 1;
    for (let i = 0; i < content.length; i++) {
      if (content.charCodeAt(i) === 10) lines++;
    }
    return lines;
  }, [content]);

  const handleScroll = () => {
    if (gutterRef.current && textareaRef.current) {
      gutterRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const modKey = isMac ? e.metaKey : e.ctrlKey;
    if (modKey && e.key.toLowerCase() === "s") {
      e.preventDefault();
      if (dirty && !saving) onSave();
      return;
    }

    if (e.key === "Tab") {
      e.preventDefault();
      const el = e.currentTarget;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const next = content.slice(0, start) + "  " + content.slice(end);
      onChange(next);
      requestAnimationFrame(() => {
        el.selectionStart = el.selectionEnd = start + 2;
      });
    }
  };

  const regularApps = externalApps.filter((a) => a.id !== "windows-open-with");
  const openWithPicker = externalApps.find((a) => a.id === "windows-open-with");

  return (
    <div className="editor-pane">
      <div className="editor-header">
        <div className="editor-file-info">
          <FileCode2 size={15} className="editor-file-icon" />
          <span className="editor-filename">{title}</span>
          <span className="editor-filepath" title={path}>
            {path}
          </span>
          {dirty && <span className="editor-unsaved-badge">Unsaved</span>}
        </div>

        <div className="editor-actions">
          <div ref={dropdownRef} className="editor-dropdown-wrap">
            <button
              type="button"
              className="editor-btn"
              onClick={() => setMenuOpen((o) => !o)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              title="Open folder or open file in external app"
            >
              <FolderOpen size={13} />
              <span>Open</span>
              <ChevronDown size={13} />
            </button>

            {menuOpen && (
              <div className="editor-dropdown-menu" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  className="ctx-item"
                  onClick={() => {
                    setMenuOpen(false);
                    onRevealFolder();
                  }}
                >
                  <FolderOpen size={14} />
                  <span>Open Folder in FileSangam</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="ctx-item"
                  onClick={() => {
                    setMenuOpen(false);
                    onRevealInOs();
                  }}
                >
                  <FolderSearch size={14} />
                  <span>{isMac ? "Reveal in Finder" : "Reveal in Explorer"}</span>
                </button>

                <div className="ctx-sep" />

                <button
                  type="button"
                  role="menuitem"
                  className="ctx-item"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenDefault();
                  }}
                >
                  <ExternalLink size={14} />
                  <span>Open with Default App</span>
                </button>

                {regularApps.map((app) => (
                  <button
                    key={app.id}
                    type="button"
                    role="menuitem"
                    className="ctx-item"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenWithApp(app);
                    }}
                  >
                    <ExternalLink size={14} />
                    <span>Open in {app.name}</span>
                  </button>
                ))}

                {openWithPicker && (
                  <>
                    <div className="ctx-sep" />
                    <button
                      type="button"
                      role="menuitem"
                      className="ctx-item"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenWithApp(openWithPicker);
                      }}
                    >
                      <ExternalLink size={14} />
                      <span>{openWithPicker.name}</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {dirty && (
            <button
              type="button"
              className="editor-btn"
              onClick={onRevert}
              disabled={saving}
              title="Discard unsaved changes and reload from disk"
            >
              <RotateCcw size={13} />
              <span>Revert</span>
            </button>
          )}

          <button
            type="button"
            className={`editor-btn primary ${dirty ? "dirty" : ""}`}
            disabled={!dirty || saving || loading || Boolean(error)}
            onClick={onSave}
            title={`Explicitly save file (${isMac ? "Cmd+S" : "Ctrl+S"}) — auto-save is disabled`}
          >
            <Save size={13} />
            <span>{saving ? "Saving..." : "Save"}</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="list-banner">Loading file...</div>
      ) : error ? (
        <div className="list-banner error">{error}</div>
      ) : (
        <div className="editor-body">
          <div ref={gutterRef} className="editor-gutter" aria-hidden="true">
            {Array.from({ length: lineCount }, (_, idx) => (
              <div key={idx + 1} className="editor-line-num">
                {idx + 1}
              </div>
            ))}
          </div>
          <textarea
            ref={textareaRef}
            className="editor-textarea"
            value={content}
            onChange={(e) => onChange(e.target.value)}
            onScroll={handleScroll}
            onKeyDown={handleKeyDown}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
          />
        </div>
      )}
    </div>
  );
}
