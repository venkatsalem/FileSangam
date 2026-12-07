export interface FileEntry {
  name: string;
  path: string;
  isDir: boolean;
  isHidden: boolean;
  isSymlink: boolean;
  size: number;
  modifiedMs: number | null;
  extension: string;
}

export interface RootEntry {
  name: string;
  path: string;
  kind: string;
}

export interface QuickAccessEntry {
  name: string;
  path: string;
  icon: string;
  locked?: boolean;
}

export interface PathSegment {
  name: string;
  path: string;
}

export interface DirListing {
  path: string;
  parent: string | null;
  segments: PathSegment[];
  entries: FileEntry[];
}

export type SortField = "name" | "modifiedMs" | "extension" | "size";
export type SortDirection = "asc" | "desc";

export interface TabState {
  id: string;
  kind: "explorer" | "editor";
  title: string;
  path: string;
  parent: string | null;
  segments: PathSegment[];
  entries: FileEntry[];
  history: string[];
  historyIndex: number;
  selectedPaths: string[];
  filter: string;
  loading: boolean;
  error: string | null;
  editorContent?: string;
  editorSavedContent?: string;
  editorDirty?: boolean;
  editorSaving?: boolean;
}

export interface ClipboardState {
  mode: "copy" | "cut";
  paths: string[];
}
