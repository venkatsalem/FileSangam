# FileSangam

Lightweight cross-platform **Windows-Explorer-style file manager** with an **integrated docked terminal** for **macOS** and **Windows**, built with **Tauri v2 + React + TypeScript + Rust (`portable-pty`)**.

## Features

- **Windows Explorer Navigation**
  - Collapsible Quick Access & lazy-expanding Folder Tree sidebar
  - Clickable breadcrumb bar that switches to an editable path input (`Ctrl/Cmd+L` or `Alt+D`)
  - Fast Back, Forward, and Parent/Up navigation (`Backspace`, `Alt+Up` / `Cmd+Up`, `Enter`)
  - Multi-tab browsing (`Ctrl/Cmd+T`, `Ctrl/Cmd+W`)
  - Folders-first Details view with sorting by Name, Date Modified, Type, and Size
  - Cut / Copy / Paste, inline Rename (`F2`), New Folder (`Ctrl/Cmd+Shift+N`), New File, Move to Trash (`Delete` / `Cmd+Backspace`), Show Hidden (`Ctrl+H` / `Cmd+Shift+.`), and instant Filter (`Ctrl/Cmd+F`)
- **Docked Interactive Terminal (`Ctrl+\``)**
  - Real PTY shell inside the same window (`zsh` on macOS, `PowerShell` on Windows)
  - Optional **Auto-sync folder** mode (`cd` automatically follows your Explorer navigation) + one-click **cd here** and **Restart** controls
  - Resizable splitter + Dark/Light themes

## Keyboard Shortcuts

| Action | Windows | macOS |
|---|---|---|
| Toggle Docked Terminal | `Ctrl + \`` | `Ctrl + \`` |
| Go to Parent Folder | `Backspace` or `Alt + Up` | `Cmd + Up` |
| Open Selected Folder / File | `Enter` | `Enter` or `Cmd + Down` |
| Back / Forward | `Alt + Left` / `Alt + Right` | `Cmd + [` / `Cmd + ]` |
| Edit Address Bar | `Ctrl + L` or `Alt + D` | `Cmd + L` |
| Filter Current Folder | `Ctrl + F` | `Cmd + F` |
| New Tab / Close Tab | `Ctrl + T` / `Ctrl + W` | `Cmd + T` / `Cmd + W` |
| New Folder | `Ctrl + Shift + N` | `Cmd + Shift + N` |
| Rename | `F2` | `F2` |
| Cut / Copy / Paste | `Ctrl + X / C / V` | `Cmd + X / C / V` |
| Move to Trash | `Delete` | `Cmd + Backspace` |
| Toggle Hidden Files | `Ctrl + H` | `Cmd + Shift + .` |
| Refresh | `F5` | `F5` or `Cmd + R` |

## Prerequisites & Local Build

### Both Platforms
- **Node.js** 20+
- **Rust** (`rustup` / `cargo` stable)

### macOS
```bash
# Install Xcode Command Line Tools if needed
xcode-select --install

npm install
npm run tauri dev      # Run in development
npm run tauri build    # Build .app and .dmg bundle
```

### Windows
- **Microsoft Visual Studio C++ Build Tools** (Desktop development with C++)
- **WebView2 Runtime** (pre-installed on Windows 10/11)

```powershell
npm install
npm run tauri dev      # Run in development
npm run tauri build    # Build .exe / .msi installer
```

## Desktop Shortcuts & Clean Build

Create desktop and app-menu shortcuts (automatically runs a Tauri release build if the binary/app bundle is not built yet):

```bash
npm run shortcut                  # Desktop + Start Menu (Windows) or /Applications + Desktop alias (macOS)
npm run shortcut -- --build       # Force rebuild before creating/updating shortcuts
npm run shortcut -- --desktop     # Desktop shortcut/alias only
npm run shortcut -- --startmenu   # Start Menu shortcut only (Windows)
npm run shortcut -- --applications # Install into /Applications only (macOS)
```

Clean build artifacts:

```bash
npm run clean                     # Remove dist and Rust build artifacts (src-tauri/target)
npm run clean -- --keep-rust      # Remove dist/ bundles while keeping Rust target cache
```
