#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod files;
#[cfg(target_os = "macos")]
mod jpeg_thumbnail;

use files::{Photo, RelinkResult};
use serde_json::Value;
use std::{path::PathBuf, sync::Mutex};
use tauri::{
    ipc::{Channel, Response},
    AppHandle, Manager, State,
};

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
async fn import_photos(paths: Vec<PathBuf>, batches: Channel<Vec<Photo>>) -> Result<Vec<Photo>> {
    background(move || {
        let mut photos = Vec::new();
        files::scan_batches(&paths, |batch| {
            photos.extend_from_slice(&batch);
            // Channel delivery gives the UI early batches. Completion returns the full scan.
            let _ = batches.send(batch);
            Ok(())
        })?;
        Ok(photos)
    })
    .await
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
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            load_library,
            save_library,
            import_photos,
            missing_photos,
            relink_photos,
            photo_image,
            video_bytes,
            export_slides,
            read_project,
            write_project
        ])
        .run(tauri::generate_context!())
        .expect("failed to run Ritagli");
}
