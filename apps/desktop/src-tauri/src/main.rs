// Prevents an extra console window on Windows in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    #[cfg(feature = "gui")]
    diffviet_desktop_lib::run();

    #[cfg(not(feature = "gui"))]
    {
        eprintln!(
            "diffviet-desktop was built without the `gui` feature; \
             rebuild with default features on a machine with webview \
             system libraries (webkit2gtk-4.1 on Linux)."
        );
        std::process::exit(2);
    }
}
