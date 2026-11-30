#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod files;
#[cfg(target_os = "macos")]
mod image_thumbnail;
mod photo_stacks;

use files::{Photo, RelinkResult};
use serde_json::Value;
use std::{path::PathBuf, sync::Mutex};
use tauri::{ipc::Response, AppHandle, Manager, State};

type Result<T> = std::result::Result<T, String>;

#[derive(Default)]
struct Disk {
    writes: Mutex<()>,
}

fn data(app: &AppHandle) -> Result<PathBuf> {
    app.path().app_data_dir().map_err(|error| error.to_string())
}

async fn background<T: Send + 'static>(
    operation: impl FnOnce() -> Result<T> + Send + 'static,
) -> Result<T> {
    tauri::async_runtime::spawn_blocking(operation)
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn load_library(app: AppHandle) -> Result<Option<Value>> {
    let path = data(&app)?.join("library.json");
    background(move || files::read_json(&path)).await
}

#[tauri::command]
async fn save_library(app: AppHandle, library: Value) -> Result<()> {
    let path = data(&app)?.join("library.json");
    background(move || {
        let state: State<'_, Disk> = app.state();
        let _lock = state.writes.lock().map_err(|error| error.to_string())?;
        files::write_json(&path, &library)
    })
    .await
}

#[tauri::command]
async fn scan_import_candidates(paths: Vec<PathBuf>) -> Result<Vec<Photo>> {
    background(move || Ok(files::scan_import_candidates(&paths))).await
}

#[tauri::command]
async fn missing_photos(photos: Vec<Photo>) -> Result<Vec<String>> {
    background(move || Ok(files::missing(&photos))).await
}

#[tauri::command]
async fn relink_photos(folder: PathBuf, photos: Vec<Photo>) -> Result<RelinkResult> {
    background(move || files::relink(&folder, photos)).await
}

#[tauri::command]
async fn analyze_photo_stacks(
    app: AppHandle,
    photos: Vec<Photo>,
    job_id: u64,
) -> Result<Vec<Vec<String>>> {
    background(move || {
        Ok(app
            .state::<photo_stacks::Analysis>()
            .analyze(job_id, &photos))
    })
    .await
}

#[tauri::command]
fn cancel_photo_stack_analysis(state: State<'_, photo_stacks::Analysis>, job_id: u64) {
    state.cancel(job_id);
}

#[tauri::command]
async fn photo_image(app: AppHandle, photo: Photo, size: Option<u32>) -> Result<Response> {
    let cache = app
        .path()
        .app_cache_dir()
        .map_err(|error| error.to_string())?;
    background(move || files::photo_image(&cache, &photo.path, size).map(Response::new)).await
}

#[tauri::command]
async fn video_bytes(photo: Photo) -> Result<Response> {
    background(move || files::video_bytes(&photo.path).map(Response::new)).await
}

#[tauri::command]
async fn export_slides(folder: PathBuf, slides: Vec<Vec<u8>>) -> Result<()> {
    background(move || files::export_slides(&folder, slides)).await
}

#[tauri::command]
async fn copy_photos(
    folder: PathBuf,
    folder_name: String,
    photos: Vec<Photo>,
) -> Result<files::PhotoCopies> {
    background(move || files::copy_photos(&folder, &folder_name, &photos)).await
}

#[tauri::command]
async fn reveal_export_folder(folder: PathBuf) -> Result<()> {
    background(move || {
        if !folder.is_dir() {
            return Err("The export folder is unavailable.".into());
        }
        open::that_detached(folder).map_err(|error| error.to_string())
    })
    .await
}

#[tauri::command]
async fn read_project(path: PathBuf) -> Result<Option<Value>> {
    background(move || files::read_json(&path)).await
}

#[tauri::command]
async fn write_project(path: PathBuf, project: Value) -> Result<()> {
    background(move || files::write_json(&path, &project)).await
}

fn main() {
    tauri::Builder::default()
        .manage(Disk::default())
        .manage(photo_stacks::Analysis::default())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            load_library,
            save_library,
            scan_import_candidates,
            missing_photos,
            relink_photos,
            photo_image,
            analyze_photo_stacks,
            cancel_photo_stack_analysis,
            video_bytes,
            export_slides,
            copy_photos,
            reveal_export_folder,
            read_project,
            write_project
        ])
        .run(tauri::generate_context!())
        .expect("failed to run Ritagli");
}
