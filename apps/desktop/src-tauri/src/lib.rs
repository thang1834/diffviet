//! DiffViet desktop shell (Tauri 2, feature 65, ADR-0008).
//!
//! The webview loads the shared Nuxt frontend (`apps/web/.output/public`);
//! native capabilities are limited to the validated commands in
//! [`commands`], which delegate to diffviet-core. Native open/save/folder
//! dialogs come from `tauri-plugin-dialog`, but only the Rust side calls
//! it: the frontend invokes our own `pick_*` commands and holds no
//! dialog/fs/shell plugin permissions (`capabilities/default.json` =
//! core defaults only, which covers the event listener used for
//! large-file progress).

pub mod commands;

#[cfg(feature = "gui")]
mod gui {
    use diffviet_core::{
        LargeDiffStats, LargeProgress, LineChunk, Merge3Result, SyncPlan, SyncReport,
    };
    use serde::Serialize;
    use tauri::{AppHandle, Emitter, State};
    use tauri_plugin_dialog::DialogExt;

    use crate::commands::{self, FileInfo, FolderDiffResult, LargeJobs, SavedFile};

    /// Event name for large-file progress (feature 67). The payload is
    /// [`LargeProgressEvent`]; the frontend filters by `job_id`.
    pub const LARGE_PROGRESS_EVENT: &str = "large-diff-progress";

    #[derive(Clone, Serialize)]
    struct LargeProgressEvent {
        job_id: String,
        #[serde(flatten)]
        progress: LargeProgress,
    }

    #[derive(Serialize)]
    pub struct DesktopInfo {
        pub version: &'static str,
        pub os: &'static str,
    }

    #[tauri::command]
    pub fn desktop_info() -> DesktopInfo {
        DesktopInfo {
            version: env!("CARGO_PKG_VERSION"),
            os: std::env::consts::OS,
        }
    }

    /// Run `work` on a blocking thread so folder scans / large diffs /
    /// native dialogs never freeze the webview's main thread.
    async fn blocking<T, F>(work: F) -> Result<T, String>
    where
        T: Send + 'static,
        F: FnOnce() -> Result<T, String> + Send + 'static,
    {
        tauri::async_runtime::spawn_blocking(work)
            .await
            .map_err(|e| format!("background task failed: {e}"))?
    }

    fn picked_path(path: Option<tauri_plugin_dialog::FilePath>) -> Result<Option<String>, String> {
        match path {
            None => Ok(None),
            Some(file_path) => file_path
                .into_path()
                .map(|p| Some(p.to_string_lossy().into_owned()))
                .map_err(|e| e.to_string()),
        }
    }

    /// Native open-file dialog. Returns `None` when the user cancels.
    #[tauri::command]
    pub async fn pick_file(
        app: AppHandle,
        title: Option<String>,
    ) -> Result<Option<String>, String> {
        blocking(move || {
            let mut builder = app.dialog().file();
            if let Some(title) = title {
                builder = builder.set_title(title);
            }
            picked_path(builder.blocking_pick_file())
        })
        .await
    }

    /// Native folder dialog (feature 66 sync roots).
    #[tauri::command]
    pub async fn pick_folder(
        app: AppHandle,
        title: Option<String>,
    ) -> Result<Option<String>, String> {
        blocking(move || {
            let mut builder = app.dialog().file();
            if let Some(title) = title {
                builder = builder.set_title(title);
            }
            picked_path(builder.blocking_pick_folder())
        })
        .await
    }

    /// Native save dialog (feature 65/67 write-back target).
    #[tauri::command]
    pub async fn pick_save_file(
        app: AppHandle,
        title: Option<String>,
        default_name: Option<String>,
    ) -> Result<Option<String>, String> {
        blocking(move || {
            let mut builder = app.dialog().file();
            if let Some(title) = title {
                builder = builder.set_title(title);
            }
            if let Some(default_name) = default_name {
                builder = builder.set_file_name(default_name);
            }
            picked_path(builder.blocking_save_file())
        })
        .await
    }

    #[tauri::command]
    pub async fn read_text_file(path: String) -> Result<String, String> {
        blocking(move || commands::read_text_file(&path)).await
    }

    #[tauri::command]
    pub async fn save_text_file(
        path: String,
        content: String,
        confirm_overwrite: bool,
    ) -> Result<SavedFile, String> {
        blocking(move || commands::save_text_file(&path, &content, confirm_overwrite)).await
    }

    #[tauri::command]
    pub async fn file_info(path: String) -> Result<FileInfo, String> {
        blocking(move || commands::file_info(&path)).await
    }

    #[tauri::command]
    pub async fn read_lines_chunk(
        path: String,
        start_line: usize,
        max_lines: usize,
    ) -> Result<LineChunk, String> {
        blocking(move || commands::read_lines_chunk(&path, start_line, max_lines)).await
    }

    #[tauri::command]
    pub async fn scan_folder_diff(left: String, right: String) -> Result<FolderDiffResult, String> {
        blocking(move || commands::scan_folder_diff(&left, &right)).await
    }

    #[tauri::command]
    pub async fn sync_plan(left: String, right: String) -> Result<SyncPlan, String> {
        blocking(move || commands::sync_plan(&left, &right)).await
    }

    #[tauri::command]
    pub async fn sync_apply(
        left: String,
        right: String,
        confirm: bool,
    ) -> Result<SyncReport, String> {
        blocking(move || commands::sync_apply(&left, &right, confirm)).await
    }

    #[tauri::command]
    pub async fn large_file_diff(left: String, right: String) -> Result<LargeDiffStats, String> {
        blocking(move || commands::large_file_diff(&left, &right)).await
    }

    /// Large-file diff with progress events + cancellation (feature 67).
    /// Progress is emitted as [`LARGE_PROGRESS_EVENT`]; cancel via
    /// `large_file_diff_cancel` with the same `job_id`.
    #[tauri::command]
    pub async fn large_file_diff_job(
        app: AppHandle,
        jobs: State<'_, LargeJobs>,
        job_id: String,
        left: String,
        right: String,
    ) -> Result<LargeDiffStats, String> {
        let cancel = jobs.register(&job_id);
        let event_job_id = job_id.clone();
        let result = blocking(move || {
            commands::large_file_diff_with_progress(&left, &right, &cancel, &mut |progress| {
                let _ = app.emit(
                    LARGE_PROGRESS_EVENT,
                    LargeProgressEvent {
                        job_id: event_job_id.clone(),
                        progress,
                    },
                );
            })
        })
        .await;
        jobs.finish(&job_id);
        result
    }

    #[tauri::command]
    pub fn large_file_diff_cancel(jobs: State<'_, LargeJobs>, job_id: String) -> bool {
        jobs.cancel(&job_id)
    }

    #[tauri::command]
    pub async fn merge3(base: String, left: String, right: String) -> Result<Merge3Result, String> {
        blocking(move || commands::merge3(&base, &left, &right)).await
    }

    pub fn run() {
        tauri::Builder::default()
            .plugin(tauri_plugin_dialog::init())
            .manage(LargeJobs::new())
            .invoke_handler(tauri::generate_handler![
                desktop_info,
                pick_file,
                pick_folder,
                pick_save_file,
                read_text_file,
                save_text_file,
                file_info,
                read_lines_chunk,
                scan_folder_diff,
                sync_plan,
                sync_apply,
                large_file_diff,
                large_file_diff_job,
                large_file_diff_cancel,
                merge3
            ])
            .run(tauri::generate_context!())
            .expect("error while running DiffViet desktop");
    }
}

#[cfg(feature = "gui")]
pub use gui::run;
