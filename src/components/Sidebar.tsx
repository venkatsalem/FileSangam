import { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Download,
  FileText,
  Folder,
  FolderOpen,
  HardDrive,
  Home,
  Monitor,
  Plus,
  X,
} from "lucide-react";
import { listDir } from "../lib/api";
import type { FileEntry, QuickAccessEntry, RootEntry } from "../types/explorer";

interface SidebarProps {
  quickAccess: QuickAccessEntry[];
  roots: RootEntry[];
  currentPath: string;
  showHidden: boolean;
  onNavigate: (path: string) => void;
  onRequestAddQuickAccess: () => void;
  onRemoveQuickAccess: (path: string) => void;
}

function QuickIcon({ kind }: { kind: string }) {
  switch (kind) {
    case "home":
      return <Home size={15} className="sidebar-icon accent" />;
    case "monitor":
      return <Monitor size={15} className="sidebar-icon accent" />;
    case "file-text":
      return <FileText size={15} className="sidebar-icon accent" />;
    case "download":
      return <Download size={15} className="sidebar-icon accent" />;
    default:
      return <Folder size={15} className="sidebar-icon accent" />;
  }
}

interface TreeNodeProps {
  name: string;
  path: string;
  depth: number;
  isRoot?: boolean;
  currentPath: string;
  showHidden: boolean;
  onNavigate: (path: string) => void;
}

function TreeNode({
  name,
  path,
  depth,
  isRoot = false,
  currentPath,
  showHidden,
  onNavigate,
}: TreeNodeProps) {
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [children, setChildren] = useState<FileEntry[] | null>(null);

  const isCurrent = currentPath.toLowerCase() === path.toLowerCase();

  const toggleExpand = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (expanded) {
      setExpanded(false);
      return;
    }
    setExpanded(true);
    if (children === null) {
      setLoading(true);
      try {
        const res = await listDir(path, showHidden, true);
        setChildren(res.entries);
      } catch {
        setChildren([]);
      } finally {
        setLoading(false);
      }
    }
  };

  return (
    <div className="tree-node">
      <div
        className={`sidebar-row ${isCurrent ? "active" : ""}`}
        style={{ paddingLeft: `${8 + depth * 14}px` }}
        onClick={() => onNavigate(path)}
        title={path}
      >
        <button
          type="button"
          className="tree-chevron-btn"
          onClick={toggleExpand}
          aria-label={expanded ? `Collapse ${name}` : `Expand ${name}`}
        >
          {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        </button>
        {isRoot ? (
          <HardDrive size={14} className="sidebar-icon" />
        ) : expanded ? (
          <FolderOpen size={14} className="sidebar-icon folder" />
        ) : (
          <Folder size={14} className="sidebar-icon folder" />
        )}
        <span className="sidebar-label">{name}</span>
      </div>

      {expanded && (
        <div className="tree-children">
          {loading && (
            <div
              className="tree-status"
              style={{ paddingLeft: `${26 + depth * 14}px` }}
            >
              Loading...
            </div>
          )}
          {!loading &&
            children &&
            children.map((child) => (
              <TreeNode
                key={child.path}
                name={child.name}
                path={child.path}
                depth={depth + 1}
                currentPath={currentPath}
                showHidden={showHidden}
                onNavigate={onNavigate}
              />
            ))}
        </div>
      )}
    </div>
  );
}

export function Sidebar({
  quickAccess,
  roots,
  currentPath,
  showHidden,
  onNavigate,
  onRequestAddQuickAccess,
  onRemoveQuickAccess,
}: SidebarProps) {
  return (
    <aside className="sidebar" aria-label="Navigation Pane">
      <div className="sidebar-section">
        <div className="sidebar-heading">Drives &amp; Tree</div>
        {roots.map((root) => (
          <TreeNode
            key={root.path}
            name={root.name}
            path={root.path}
            depth={0}
            isRoot
            currentPath={currentPath}
            showHidden={showHidden}
            onNavigate={onNavigate}
          />
        ))}
      </div>

      <div className="sidebar-section">
        <div className="sidebar-heading-row">
          <span className="sidebar-heading">Quick Access</span>
          <button
            type="button"
            className="sidebar-add-btn"
            onClick={onRequestAddQuickAccess}
            title="Add directory to Quick Access"
            aria-label="Add directory to Quick Access"
          >
            <Plus size={13} strokeWidth={2.5} />
          </button>
        </div>

        {quickAccess.map((item) => {
          const isCurrent = currentPath.toLowerCase() === item.path.toLowerCase();
          const isLocked = Boolean(item.locked) || item.icon === "home";
          return (
            <div
              key={item.path}
              className={`sidebar-row quick-row ${isCurrent ? "active" : ""}`}
              onClick={() => onNavigate(item.path)}
              title={item.path}
            >
              <QuickIcon kind={item.icon} />
              <span className="sidebar-label">{item.name}</span>
              {!isLocked && (
                <button
                  type="button"
                  className="quick-remove-btn"
                  aria-label={`Remove ${item.name} from Quick Access`}
                  title={`Remove ${item.name} from Quick Access`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveQuickAccess(item.path);
                  }}
                >
                  <X size={12} strokeWidth={2.5} />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
