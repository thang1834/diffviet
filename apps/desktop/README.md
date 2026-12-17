# DiffViet Desktop (feature 65, ADR-0008)

Tauri 2 shell that reuses the Nuxt frontend (`apps/web`, built output at
`apps/web/.output/public`) and the shared Rust core
(`crates/diffviet-core`) — no forked business logic.

## Status / caveats

- **Not signed, not released.** No installer signing or publishing is set
  up; that is a separate gate (certificates, update channel).
- `identifier` in `src-tauri/tauri.conf.json` is `vn.diffviet.desktop` —
  a placeholder reverse-domain id. The official domain/identifier still
  needs to be confirmed before any release, because changing it later
  breaks update continuity.
- Icons in `src-tauri/icons/` are placeholders copied from
  `apps/web/public/icons/` (192/512 px sources, so `32x32.png` and
  `128x128.png` are not yet exact sizes). Regenerate with
  `npm run tauri icon <source-1024.png>` before bundling.
- No file-dialog/fs/shell plugins yet: capabilities are `core:default`
  only, and file access goes through the validated Rust commands
  (`read_text_file`, `scan_folder_diff`, `sync_plan`, `sync_apply`,
  `large_file_diff`, `merge3` in `src-tauri/src/commands.rs`).

## Prerequisites

- Rust (stable) + Node 24.
- `@tauri-apps/cli` v2: `cd apps/desktop && npm install`
- System webview libraries:
  - Linux (Debian/Ubuntu): `libwebkit2gtk-4.1-dev libgtk-3-dev
    libayatana-appindicator3-dev librsvg2-dev build-essential curl wget
    file libxdo-dev libssl-dev`
  - macOS: Xcode Command Line Tools.
  - Windows: Microsoft C++ Build Tools + WebView2 runtime.

## Run / build

```bash
cd apps/desktop
npm install
npm run dev     # tauri dev: starts ../web dev server, opens the window
npm run build   # tauri build: generates ../web static output, bundles app
```

## Headless check (no webview libraries needed)

Command logic is separated from Tauri types behind the default `gui`
feature, so it can be verified on a plain CI box:

```bash
cargo test --manifest-path src-tauri/Cargo.toml --no-default-features
```
