import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { FitAddon } from "@xterm/addon-fit";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { Terminal as XTerm } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { FolderSync, RotateCw, Terminal, X } from "lucide-react";
import { isTauriRuntime, ptyCd, ptyKill, ptyResize, ptySpawn, ptyWrite, type PlatformKind } from "../lib/api";

interface TerminalPaneProps {
  visible: boolean;
  cwd: string;
  platform: PlatformKind;
  theme: "dark" | "light";
  cdSignal: { path: string; seq: number } | null;
  onClose: () => void;
}

export function TerminalPane({
  visible,
  cwd,
  platform,
  theme,
  cdSignal,
  onClose,
}: TerminalPaneProps) {
  const [height, setHeight] = useState(260);
  const [autoSync, setAutoSync] = useState(true);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [shellExited, setShellExited] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const xtermRef = useRef<XTerm | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const lastSyncedCwdRef = useRef<string>("");
  const spawningRef = useRef<boolean>(false);

  const shellLabel =
    platform === "windows" ? "PowerShell" : platform === "macos" ? "zsh" : "bash";

  const fitAndResize = useCallback(() => {
    const fitAddon = fitAddonRef.current;
    const term = xtermRef.current;
    if (!fitAddon || !term) return;
    try {
      fitAddon.fit();
      if (sessionIdRef.current) {
        ptyResize(sessionIdRef.current, term.cols, term.rows).catch(() => {});
      }
    } catch {
      // ignore layout timing errors when hidden
    }
  }, []);

  const startShell = useCallback(
    async (startDir: string) => {
      if (spawningRef.current || !xtermRef.current) return;
      spawningRef.current = true;
      setShellExited(false);

      try {
        if (sessionIdRef.current) {
          const oldId = sessionIdRef.current;
          sessionIdRef.current = null;
          setSessionId(null);
          await ptyKill(oldId).catch(() => {});
        }

        if (!isTauriRuntime()) {
          xtermRef.current.writeln(
            "\x1b[33m[FileSangam] Interactive PTY shell requires the Tauri desktop runtime.\x1b[0m"
          );
          return;
        }

        fitAddonRef.current?.fit();
        const cols = xtermRef.current.cols || 80;
        const rows = xtermRef.current.rows || 20;
        const id = await ptySpawn(startDir || ".", cols, rows);
        sessionIdRef.current = id;
        setSessionId(id);
        lastSyncedCwdRef.current = startDir;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        xtermRef.current?.writeln(`\r\n\x1b[31m[Failed to start shell: ${msg}]\x1b[0m`);
      } finally {
        spawningRef.current = false;
      }
    },
    []
  );

  // Initialize xterm instance once on mount
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const term = new XTerm({
      cursorBlink: true,
      fontSize: 13,
      fontFamily:
        "'JetBrains Mono', 'Cascadia Code', 'SF Mono', Menlo, Consolas, monospace",
      scrollback: 5000,
      allowProposedApi: true,
    });
    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.loadAddon(new WebLinksAddon());
    term.open(el);

    xtermRef.current = term;
    fitAddonRef.current = fitAddon;

    const dataDisposable = term.onData((data) => {
      if (sessionIdRef.current) {
        ptyWrite(sessionIdRef.current, data).catch(() => {});
      }
    });

    const observer = new ResizeObserver(() => {
      fitAndResize();
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      dataDisposable.dispose();
      if (sessionIdRef.current) {
        ptyKill(sessionIdRef.current).catch(() => {});
        sessionIdRef.current = null;
      }
      term.dispose();
      xtermRef.current = null;
      fitAddonRef.current = null;
    };
  }, [fitAndResize]);

  // Apply theme colors to xterm
  useEffect(() => {
    const term = xtermRef.current;
    if (!term) return;
    term.options.theme =
      theme === "dark"
        ? {
            background: "#0f141c",
            foreground: "#e2e8f0",
            cursor: "#38bdf8",
            selectionBackground: "rgba(56, 189, 248, 0.28)",
          }
        : {
            background: "#f8fafc",
            foreground: "#0f172a",
            cursor: "#0284c7",
            selectionBackground: "rgba(2, 132, 199, 0.22)",
          };
  }, [theme]);

  // Subscribe to PTY output & exit events
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let cancelled = false;
    let unlistenOut: (() => void) | undefined;
    let unlistenExit: (() => void) | undefined;

    listen<{ id: string; data: string }>("pty-output", (event) => {
      if (cancelled) return;
      if (event.payload.id === sessionIdRef.current) {
        xtermRef.current?.write(event.payload.data);
      }
    }).then((fn) => {
      if (cancelled) {
        fn();
      } else {
        unlistenOut = fn;
      }
    });

    listen<{ id: string }>("pty-exit", (event) => {
      if (cancelled) return;
      if (event.payload.id === sessionIdRef.current) {
        sessionIdRef.current = null;
        setSessionId(null);
        setShellExited(true);
        xtermRef.current?.writeln("\r\n\x1b[33m[Shell exited. Click Restart to launch a new one.]\x1b[0m");
      }
    }).then((fn) => {
      if (cancelled) {
        fn();
      } else {
        unlistenExit = fn;
      }
    });

    return () => {
      cancelled = true;
      unlistenOut?.();
      unlistenExit?.();
    };
  }, []);

  // Spawn shell lazily the first time terminal becomes visible (once cwd is known)
  useEffect(() => {
    let rafId = 0;
    if (visible && cwd && !sessionIdRef.current && !shellExited) {
      rafId = requestAnimationFrame(() => {
        fitAndResize();
        startShell(cwd);
      });
    } else if (visible) {
      rafId = requestAnimationFrame(() => {
        fitAndResize();
        xtermRef.current?.focus();
      });
    }
    return () => cancelAnimationFrame(rafId);
  }, [visible, cwd, shellExited, fitAndResize, startShell]);

  // Auto-sync cd when active explorer path changes
  useEffect(() => {
    if (!visible || !autoSync || !sessionId || !cwd) return;
    if (lastSyncedCwdRef.current === cwd) return;
    lastSyncedCwdRef.current = cwd;
    ptyCd(sessionId, cwd).catch(() => {});
  }, [visible, autoSync, sessionId, cwd]);

  // Explicit "cd Terminal Here" signal from context menu
  useEffect(() => {
    if (!cdSignal || !sessionIdRef.current) return;
    lastSyncedCwdRef.current = cdSignal.path;
    ptyCd(sessionIdRef.current, cdSignal.path).catch(() => {});
    xtermRef.current?.focus();
  }, [cdSignal]);

  const handleSplitterMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startHeight = height;

    const onMove = (ev: MouseEvent) => {
      const delta = startY - ev.clientY;
      setHeight(Math.max(140, Math.min(560, startHeight + delta)));
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      fitAndResize();
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  return (
    <section
      className={`terminal-pane ${visible ? "" : "hidden-pane"}`}
      style={{ height: visible ? `${height}px` : "0px" }}
      aria-label="Docked Terminal"
    >
      <div
        className="terminal-splitter"
        onMouseDown={handleSplitterMouseDown}
        title="Drag to resize terminal"
      />

      <div className="terminal-header">
        <div className="terminal-title">
          <Terminal size={14} />
          <span>Terminal ({shellLabel})</span>
          <span className="terminal-cwd" title={cwd}>
            {cwd}
          </span>
        </div>

        <div className="terminal-actions">
          <label className="sync-toggle" title="Automatically cd terminal when navigating folders">
            <input
              type="checkbox"
              checked={autoSync}
              onChange={(e) => setAutoSync(e.target.checked)}
            />
            <span>Auto-sync folder</span>
          </label>

          <button
            type="button"
            className="term-btn"
            disabled={!sessionId || !cwd}
            onClick={() => {
              if (sessionId && cwd) {
                lastSyncedCwdRef.current = cwd;
                ptyCd(sessionId, cwd).catch(() => {});
                xtermRef.current?.focus();
              }
            }}
            title="cd terminal to current folder"
          >
            <FolderSync size={13} />
            <span>cd here</span>
          </button>

          <button
            type="button"
            className="term-btn"
            onClick={() => {
              xtermRef.current?.clear();
              startShell(cwd);
            }}
            title="Restart shell"
          >
            <RotateCw size={13} />
            <span>Restart</span>
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            title="Hide Terminal (Ctrl+`)"
            aria-label="Hide Terminal"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      <div ref={containerRef} className="terminal-body" />
    </section>
  );
}
