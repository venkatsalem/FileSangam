import { formatBytes } from "../lib/api";
import type { FileEntry } from "../types/explorer";

interface StatusBarProps {
  entries: FileEntry[];
  selectedPaths: string[];
  currentPath: string;
  statusMessage: string | null;
}

export function StatusBar({
  entries,
  selectedPaths,
  currentPath,
  statusMessage,
}: StatusBarProps) {
  const selectedSet = new Set(selectedPaths);
  const selectedFilesSize = entries
    .filter((e) => selectedSet.has(e.path) && !e.isDir)
    .reduce((sum, e) => sum + e.size, 0);

  return (
    <footer className="status-bar">
      <div className="status-left">
        <span>{entries.length} items</span>
        {selectedPaths.length > 0 && (
          <span>
            {" "}
            · {selectedPaths.length} selected
            {selectedFilesSize > 0 ? ` (${formatBytes(selectedFilesSize)})` : ""}
          </span>
        )}
        {statusMessage && <span className="status-toast"> · {statusMessage}</span>}
      </div>
      <div className="status-right" title={currentPath}>
        {currentPath}
      </div>
    </footer>
  );
}
