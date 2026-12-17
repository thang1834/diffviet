# DiffViet Desktop (features 65-67, ADR-0008)

Tauri 2 shell that reuses the Nuxt frontend (`apps/web`, built output at
`apps/web/.output/public`) and the shared Rust core
(`crates/diffviet-core`) — no forked business logic. The frontend talks
to Rust through `window.__TAURI__` (`app.withGlobalTauri: true`, bridge
in `apps/web/app/utils/desktop.ts`), so `apps/web` needs no
`@tauri-apps/api` dependency.

## What works

- **#65 Native dialogs + file open/save.** `pick_file` / `pick_folder` /
  `pick_save_file` commands wrap `tauri-plugin-dialog` on the Rust side;
  `read_text_file` (64 MiB cap) and `save_text_file` (explicit
  confirm-overwrite, previous content kept as `.bak`) do the I/O.
  Capabilities stay minimal: `core:default` only — the frontend holds
  no dialog/fs/shell plugin permissions.
- **#66 Folder sync UI** at `/desktop/sync` (vi/en/zh): pick two
  folders, preview the two-way plan (copies + conflicts), confirm,
  apply; the report lists copies, `.bak` backups and skipped
  conflicts. Files are never deleted; same/nested roots are refused.
  On plain web the page explains the desktop app is required.
- **#67 Large files + merge3 UI** at `/desktop/large`: streaming
  line-hash diff with progress events (`large-diff-progress`) and a
  cancel button, chunked line preview (200 lines per chunk), and
  three-way merge of files on disk with save-back through the native
  save dialog. Core logic: `crates/diffviet-core/src/large.rs`
  (`diff_large_files_with_progress`, `read_lines_range`).

## CI build (unsigned installers)

`.github/workflows/desktop.yml` builds the real GUI separately from the
main CI: `workflow_dispatch` + pushes to `main` touching
`apps/desktop/**`, `apps/web/**`, `crates/diffviet-core/**`,
`packages/**` or the lockfile. Matrix (fail-fast off): Linux x64
(ubuntu-22.04, deb + AppImage), Windows x64 (NSIS + MSI), macOS arm64
(dmg + app). Installers are uploaded as
`diffviet-desktop-<platform>-unsigned` artifacts (14-day retention).

## Status / caveats

- **Not signed, not released.** No installer signing, notarization,
  update channel or publishing is set up; that is the release gate in
  `docs/06-operations-customers/app-release-rules.md` section 4
  (certificates first). CI artifacts are unsigned on purpose.
- `identifier` in `src-tauri/tauri.conf.json` is `vn.diffviet.desktop` —
  a placeholder reverse-domain id. Override it at build time without
  editing the file:
  `npm run tauri -- build --config '{"identifier":"com.example.diffviet"}'`
  (CI does this from the `DIFFVIET_DESKTOP_IDENTIFIER` repository
  variable when set). Confirm the official identifier before any
  release, because changing it later breaks update continuity.
- Icons in `src-tauri/icons/` are resized from
  `apps/web/public/icons/icon-512.png` (exact 32/128/256 PNGs plus
  generated `icon.ico` / `icon.icns`). Regenerate from a 1024 px source
  with `npm run tauri icon <source-1024.png>` before a real release.
- Sync has no persisted baseline yet, so files that differ on both
  sides always surface as conflicts (by design, see
  `crates/diffviet-core/src/sync.rs`).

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
npm ci            # repo root: web dependencies
cd apps/desktop
npm install
npm run dev       # tauri dev: starts ../web dev server, opens the window
npm run build     # tauri build: generates ../web static output, bundles app
```

## Headless check (no webview libraries needed)

Command logic is separated from Tauri types behind the default `gui`
feature, so it can be verified on a plain CI box:

```bash
cargo test --manifest-path src-tauri/Cargo.toml --no-default-features
```

The GUI itself (`cargo check` with default features, bundling) needs
the system webview libraries above; the desktop CI workflow is the
reference build for that.

## Benchmark (feature 67)

`cargo run --release --manifest-path crates/diffviet-core/Cargo.toml
--example bench_large -- 200000` — synthetic 200,000-line files, 5% of
lines edited per side. Recorded 2026-12-17 on the dev VM (shared
1.5 vCPU, so treat as order-of-magnitude, not a release gate):

```text
lines=200000 file_bytes=7688890 edited_per_side=5%
stream-hash 2 files: 100.35ms
diff: 229.38ms added=20000 removed=20000 unchanged=180000 similarity=0.9000 deadline_exceeded=false
merge3: 822.54ms clean=true conflicts=0 merged_bytes=7588890
```
