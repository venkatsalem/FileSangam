import { invoke } from "@tauri-apps/api/core";
import type { DirListing, QuickAccessEntry, RootEntry } from "../types/explorer";

export type PlatformKind = "macos" | "windows" | "linux";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function detectClientPlatform(): PlatformKind {
  const nav = typeof navigator !== "undefined" ? navigator.platform.toLowerCase() : "";
  if (nav.includes("mac")) return "macos";
  if (nav.includes("win")) return "windows";
  return "linux";
}

export async function getPlatform(): Promise<PlatformKind> {
  if (!isTauriRuntime()) return detectClientPlatform();
  const p = await invoke<string>("get_platform");
  if (p === "macos" || p === "windows" || p === "linux") return p;
  return detectClientPlatform();
}

export async function getQuickAccess(): Promise<QuickAccessEntry[]> {
  return invoke<QuickAccessEntry[]>("get_quick_access");
}

export async function listRoots(): Promise<RootEntry[]> {
  return invoke<RootEntry[]>("list_roots");
}

export async function listDir(
  path: string,
  showHidden: boolean,
  dirsOnly = false
): Promise<DirListing> {
  return invoke<DirListing>("list_dir", { path, showHidden, dirsOnly });
}

export async function createDir(parent: string, name: string): Promise<string> {
  return invoke<string>("create_dir", { parent, name });
}

export async function createFile(parent: string, name: string): Promise<string> {
  return invoke<string>("create_file", { parent, name });
}

export async function renameEntry(path: string, newName: string): Promise<string> {
  return invoke<string>("rename_entry", { path, newName });
}

export async function copyEntries(sources: string[], destDir: string): Promise<string[]> {
  return invoke<string[]>("copy_entries", { sources, destDir });
}

export async function moveEntries(sources: string[], destDir: string): Promise<string[]> {
  return invoke<string[]>("move_entries", { sources, destDir });
}

export async function trashEntries(paths: string[]): Promise<void> {
  return invoke<void>("trash_entries", { paths });
}

export async function openEntry(path: string): Promise<void> {
  return invoke<void>("open_entry", { path });
}

export async function readTextFile(path: string): Promise<string> {
  return invoke<string>("read_text_file", { path });
}

export interface ExternalApp {
  id: string;
  name: string;
  path: string;
}

export async function writeTextFile(path: string, content: string): Promise<void> {
  return invoke<void>("write_text_file", { path, content });
}

export async function listExternalApps(): Promise<ExternalApp[]> {
  return invoke<ExternalApp[]>("list_external_apps");
}

export async function revealInOsExplorer(path: string): Promise<void> {
  return invoke<void>("reveal_in_os_explorer", { path });
}

export async function openWithApp(
  path: string,
  appId: string,
  appPath: string
): Promise<void> {
  return invoke<void>("open_with_app", { path, appId, appPath });
}

export async function ptySpawn(cwd: string, cols: number, rows: number): Promise<string> {
  return invoke<string>("pty_spawn", {
    cwd,
    cols: Math.max(2, Math.floor(cols)),
    rows: Math.max(2, Math.floor(rows)),
  });
}

export async function ptyWrite(id: string, data: string): Promise<void> {
  return invoke<void>("pty_write", { id, data });
}

export async function ptyResize(id: string, cols: number, rows: number): Promise<void> {
  return invoke<void>("pty_resize", {
    id,
    cols: Math.max(2, Math.floor(cols)),
    rows: Math.max(2, Math.floor(rows)),
  });
}

export async function ptyCd(id: string, path: string): Promise<void> {
  return invoke<void>("pty_cd", { id, path });
}

export async function ptyKill(id: string): Promise<void> {
  return invoke<void>("pty_kill", { id });
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / Math.pow(1024, i);
  return `${val >= 10 || i === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[i]}`;
}

export function formatTimestamp(ms: number | null): string {
  if (ms === null) return "";
  const d = new Date(ms);
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function folderTitleFromPath(path: string): string {
  const cleaned = path.replace(/[\\/]+$/, "");
  if (!cleaned) return path || "/";
  if (/^[A-Za-z]:$/.test(cleaned)) return `${cleaned}\\`;
  const parts = cleaned.split(/[\\/]/);
  return parts[parts.length - 1] || cleaned;
}
