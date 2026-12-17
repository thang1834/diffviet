fn main() {
    // Only run Tauri's build step for the GUI shell; the headless
    // (--no-default-features) build has no webview to configure.
    #[cfg(feature = "gui")]
    tauri_build::build();
}
