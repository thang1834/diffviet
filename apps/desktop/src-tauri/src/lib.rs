//! DiffViet desktop shell (Tauri 2, feature 65, ADR-0008).
//!
//! The webview loads the shared Nuxt frontend (`apps/web/.output/public`);
//! native capabilities are limited to the validated commands in
//! [`commands`], which delegate to diffviet-core. No dialog/fs/shell
//! plugins: file picking is left to a later slice so the permission
//! surface stays minimal (`capabilities/default.json` = core defaults).

pub mod commands;

#[cfg(feature = "gui")]
mod gui {
    use diffviet_core::{LargeDiffStats, Merge3Result, SyncPlan, SyncReport};

    use crate::commands::{self, FolderDiffResult};

    #[tauri::command]
    pub fn read_text_file(path: String) -> Result<String, String> {
        commands::read_text_file(&path)
    }

    #[tauri::command]
    pub fn scan_folder_diff(left: String, right: String) -> Result<FolderDiffResult, String> {
        commands::scan_folder_diff(&left, &right)
    }

    #[tauri::command]
    pub fn sync_plan(left: String, right: String) -> Result<SyncPlan, String> {
        commands::sync_plan(&left, &right)
    }

    #[tauri::command]
    pub fn sync_apply(left: String, right: String, confirm: bool) -> Result<SyncReport, String> {
        commands::sync_apply(&left, &right, confirm)
    }

    #[tauri::command]
    pub fn large_file_diff(left: String, right: String) -> Result<LargeDiffStats, String> {
        commands::large_file_diff(&left, &right)
    }

    #[tauri::command]
    pub fn merge3(base: String, left: String, right: String) -> Result<Merge3Result, String> {
        commands::merge3(&base, &left, &right)
    }

    pub fn run() {
        tauri::Builder::default()
            .invoke_handler(tauri::generate_handler![
                read_text_file,
                scan_folder_diff,
                sync_plan,
                sync_apply,
                large_file_diff,
                merge3
            ])
            .run(tauri::generate_context!())
            .expect("error while running DiffViet desktop");
    }
}

#[cfg(feature = "gui")]
pub use gui::run;
