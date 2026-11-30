use image::{
    codecs::jpeg::JpegEncoder, codecs::png::PngEncoder, ImageDecoder, ImageEncoder, ImageFormat,
    ImageReader,
};
use mp4parse::{read_mp4, CodecType, SampleEntry, TrackType};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::{HashMap, HashSet},
    fs,
    io::{self, BufReader, Write},
    path::{Path, PathBuf},
    time::UNIX_EPOCH,
};
use tempfile::NamedTempFile;
use walkdir::WalkDir;

type Result<T> = std::result::Result<T, String>;

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Photo {
    pub id: String,
    pub path: PathBuf,
    pub name: String,
    pub modified: u64,
}

#[derive(Serialize)]
pub struct RelinkResult {
    pub photos: Vec<Photo>,
    pub ambiguous: usize,
}

fn disk_error(path: &Path, error: impl std::fmt::Display) -> String {
    format!("{}: {error}", path.display())
}

pub fn read_json(path: &Path) -> Result<Option<Value>> {
    match fs::read(path) {
        Ok(bytes) => serde_json::from_slice(&bytes)
            .map(Some)
            .map_err(|error| disk_error(path, error)),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(disk_error(path, error)),
    }
}

pub fn write_json(path: &Path, value: &Value) -> Result<()> {
    let directory = path
        .parent()
        .ok_or("Choose a file in an existing folder.")?;
    fs::create_dir_all(directory).map_err(|error| disk_error(directory, error))?;
    let mut temp =
        NamedTempFile::new_in(directory).map_err(|error| disk_error(directory, error))?;
    serde_json::to_writer(temp.as_file_mut(), value).map_err(|error| disk_error(path, error))?;
    temp.as_file()
        .sync_all()
        .map_err(|error| disk_error(path, error))?;
    temp.persist(path)
        .map_err(|error| disk_error(path, error))?;
    Ok(())
}

fn is_photo(path: &Path) -> bool {
    path.extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| {
            matches!(
                extension.to_ascii_lowercase().as_str(),
                "jpeg" | "jpg" | "png"
            )
        })
}

fn is_video(path: &Path) -> bool {
    path.extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| extension.eq_ignore_ascii_case("mp4"))
}

const MAX_CLIP_BYTES: u64 = 128 * 1024 * 1024;

fn supported_original(path: &Path, metadata: &fs::Metadata) -> bool {
    let Ok(file) = fs::File::open(path) else {
        return false;
    };
    let mut contents = BufReader::new(file);
    if is_photo(path) {
        return ImageReader::new(contents)
            .with_guessed_format()
            .is_ok_and(|reader| {
                matches!(reader.format(), Some(ImageFormat::Jpeg | ImageFormat::Png))
            });
    }
    if metadata.len() > MAX_CLIP_BYTES {
        return false;
    }
    read_mp4(&mut contents).is_ok_and(|movie| {
        movie.tracks.iter().any(|track| {
            track.track_type == TrackType::Video && track.stsd.as_ref().is_some_and(|samples| {
                samples.descriptions.iter().any(|sample| {
                    matches!(sample, SampleEntry::Video(video) if video.codec_type == CodecType::H264)
                })
            })
        })
    })
}

pub fn video_bytes(path: &Path) -> Result<Vec<u8>> {
    if !is_video(path) {
        return Err(disk_error(path, "Expected an MP4 clip"));
    }
    let metadata = fs::metadata(path).map_err(|error| disk_error(path, error))?;
    if metadata.len() > MAX_CLIP_BYTES {
        return Err(disk_error(path, "MP4 clips must be 128 MiB or smaller"));
    }
    fs::read(path).map_err(|error| disk_error(path, error))
}

fn photo_paths(root: &Path) -> impl Iterator<Item = PathBuf> {
    WalkDir::new(root)
        .follow_links(false)
        .into_iter()
        .filter_map(std::result::Result::ok)
        .filter(|entry| {
            entry.file_type().is_file() && (is_photo(entry.path()) || is_video(entry.path()))
        })
        .map(|entry| entry.into_path())
}

pub fn scan_import_candidates(roots: &[PathBuf]) -> Vec<Photo> {
    let mut seen = HashSet::new();
    let mut candidates = Vec::new();
    for path in roots.iter().flat_map(|path| photo_paths(path)) {
        let Ok(path) = fs::canonicalize(path) else {
            continue;
        };
        if !seen.insert(path.clone()) {
            continue;
        }
        let Ok(metadata) = fs::metadata(&path) else {
            continue;
        };
        if !supported_original(&path, &metadata) {
            continue;
        }
        let name = path
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned();
        let modified = metadata
            .modified()
            .ok()
            .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
            .map_or(0, |duration| duration.as_secs());
        let id = blake3::hash(path.to_string_lossy().as_bytes())
            .to_hex()
            .to_string();
        candidates.push(Photo {
            id,
            path,
            name,
            modified,
        });
    }
    candidates
}

pub fn missing(photos: &[Photo]) -> Vec<String> {
    photos
        .iter()
        .filter(|photo| !photo.path.is_file())
        .map(|photo| photo.id.clone())
        .collect()
}

pub fn relink(folder: &Path, photos: Vec<Photo>) -> Result<RelinkResult> {
    if !folder.is_dir() {
        return Err(disk_error(folder, "Folder is unavailable"));
    }
    let (available, unavailable): (Vec<_>, Vec<_>) =
        photos.into_iter().partition(|photo| photo.path.is_file());
    let registered: HashSet<_> = available.into_iter().map(|photo| photo.path).collect();
    let mut by_name: HashMap<String, Vec<PathBuf>> = HashMap::new();
    for path in photo_paths(folder).filter_map(|path| fs::canonicalize(path).ok()) {
        if registered.contains(&path) {
            continue;
        }
        let name = path
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .to_lowercase();
        by_name.entry(name).or_default().push(path);
    }

    // Greater agreement in the parent directories gives a stronger match.
    fn shared_parents(original: &Path, replacement: &Path) -> usize {
        original
            .components()
            .rev()
            .skip(1)
            .zip(replacement.components().rev().skip(1))
            .take_while(|(left, right)| left == right)
            .count()
    }

    let mut ambiguous = 0;
    let mut claims: HashMap<&Path, Vec<(usize, Photo)>> = HashMap::new();
    for photo in unavailable {
        let Some(candidates) = by_name.get(&photo.name.to_lowercase()) else {
            continue;
        };
        let mut ranked = candidates
            .iter()
            .map(|path| (shared_parents(&photo.path, path), path))
            .collect::<Vec<_>>();
        ranked.sort_unstable_by(|(left, _), (right, _)| right.cmp(left));
        let (score, path) = ranked[0];
        if ranked.get(1).is_some_and(|(other, _)| *other == score) {
            ambiguous += 1;
        } else {
            claims.entry(path).or_default().push((score, photo));
        }
    }
    let mut linked = Vec::new();
    for (path, mut candidates) in claims {
        candidates.sort_unstable_by(|(left, _), (right, _)| right.cmp(left));
        if candidates
            .get(1)
            .is_some_and(|(other, _)| *other == candidates[0].0)
        {
            ambiguous += candidates.len();
        } else {
            ambiguous += candidates.len() - 1;
            let (_, mut photo) = candidates.swap_remove(0);
            photo.path = path.to_owned();
            linked.push(photo);
        }
    }
    Ok(RelinkResult {
        photos: linked,
        ambiguous,
    })
}

pub fn photo_image(cache: &Path, path: &Path, size: Option<u32>) -> Result<Vec<u8>> {
    if !is_photo(path) {
        return Err(disk_error(path, "Expected a JPEG or PNG photo"));
    }
    let Some(size) = size else {
        return fs::read(path).map_err(|error| disk_error(path, error));
    };
    let size = size.clamp(64, 1600);
    let metadata = fs::metadata(path).map_err(|error| disk_error(path, error))?;
    let fingerprint = format!(
        "v3:{}:{size}:{:?}:{}",
        path.display(),
        metadata.modified(),
        metadata.len()
    );
    let cached = cache.join(format!(
        "{}.image",
        blake3::hash(fingerprint.as_bytes()).to_hex()
    ));
    if let Ok(bytes) = fs::read(&cached) {
        return Ok(bytes);
    }

    let decode = || -> std::result::Result<Vec<u8>, image::ImageError> {
        let mut decoder = ImageReader::open(path)?
            .with_guessed_format()?
            .into_decoder()?;
        let orientation = decoder.orientation()?;
        let mut photo = image::DynamicImage::from_decoder(decoder)?;
        photo.apply_orientation(orientation);
        let thumbnail = photo.thumbnail(size, size);
        let mut bytes = Vec::new();
        if thumbnail.color().has_alpha() {
            let pixels = thumbnail.to_rgba8();
            PngEncoder::new(&mut bytes).write_image(
                &pixels,
                pixels.width(),
                pixels.height(),
                image::ExtendedColorType::Rgba8,
            )?;
        } else {
            JpegEncoder::new_with_quality(&mut bytes, 87).encode_image(&thumbnail.to_rgb8())?;
        }
        Ok(bytes)
    };
    #[cfg(target_os = "macos")]
    let native_thumbnail = crate::image_thumbnail::load(path, size);
    #[cfg(not(target_os = "macos"))]
    let native_thumbnail = None;
    let bytes = match native_thumbnail {
        Some(bytes) => bytes,
        None => decode().map_err(|error| disk_error(path, error))?,
    };
    if fs::create_dir_all(cache).is_ok() {
        if let Ok(mut temp) = NamedTempFile::new_in(cache) {
            if temp.write_all(&bytes).is_ok() {
                let _ = temp.persist(&cached);
            }
        }
    }
    Ok(bytes)
}

pub fn export_slides(folder: &Path, slides: Vec<Vec<u8>>) -> Result<()> {
    if !folder.is_dir() {
        return Err(disk_error(folder, "Folder is unavailable"));
    }
    let mut staged = Vec::new();
    let width = slides.len().to_string().len().max(2);
    for (index, bytes) in slides.into_iter().enumerate() {
        let extension = if bytes.starts_with(&[0xff, 0xd8, 0xff]) {
            "jpg"
        } else if bytes.get(4..8) == Some(b"ftyp") {
            "mp4"
        } else {
            return Err("Export contains an invalid slide.".into());
        };
        let stem = format!("{:0width$}", index + 1);
        let path = folder.join(format!("{stem}.{extension}"));
        for ext in ["jpg", "mp4"] {
            let existing = folder.join(format!("{stem}.{ext}"));
            if existing.exists() {
                return Err(disk_error(
                    &existing,
                    "A slide with this number already exists. Choose an empty folder.",
                ));
            }
        }
        let mut temp = NamedTempFile::new_in(folder).map_err(|error| disk_error(folder, error))?;
        temp.write_all(&bytes)
            .map_err(|error| disk_error(&path, error))?;
        staged.push((temp, path));
    }
    let mut written = Vec::new();
    for (temp, path) in staged {
        if let Err(error) = temp.persist_noclobber(&path) {
            for file in written {
                let _ = fs::remove_file(file);
            }
            return Err(disk_error(&path, error));
        }
        written.push(path);
    }
    Ok(())
}

#[derive(Serialize)]
pub struct PhotoCopies {
    folder: Option<PathBuf>,
    copied: usize,
    skipped: usize,
}

fn photo_copy_folder(parent: &Path, folder_name: &str) -> Result<tempfile::TempDir> {
    let name: String = folder_name
        .chars()
        .take(60)
        .map(|character| {
            if character.is_control() || "<>:\"/\\|?*".contains(character) {
                '-'
            } else {
                character
            }
        })
        .collect();
    let stem = name.trim_matches([' ', '.']);
    let stem = if stem.is_empty() {
        "Selected Photos"
    } else {
        stem
    };
    for number in 1.. {
        let name = if number == 1 {
            stem.to_owned()
        } else {
            format!("{stem} ({number})")
        };
        match tempfile::Builder::new()
            .prefix(&name)
            .rand_bytes(0)
            .tempdir_in(parent)
        {
            Ok(folder) => return Ok(folder),
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => continue,
            Err(error) => return Err(disk_error(parent, error)),
        }
    }
    unreachable!()
}

fn copy_original(source: &Path, input: &mut fs::File, folder: &Path) -> Result<()> {
    let name = source
        .file_name()
        .ok_or_else(|| disk_error(source, "Expected a filename"))?;
    let stem: String = source
        .file_stem()
        .unwrap_or(name)
        .to_string_lossy()
        .chars()
        .take(48)
        .collect();
    let extension = source.extension().unwrap_or_default().to_string_lossy();
    for number in 1.. {
        let target = if number == 1 {
            folder.join(name)
        } else {
            folder.join(format!("{stem} ({number}).{extension}"))
        };
        match fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&target)
        {
            Ok(mut output) => {
                io::copy(input, &mut output).map_err(|error| disk_error(&target, error))?;
                return Ok(());
            }
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => continue,
            Err(error) => return Err(disk_error(&target, error)),
        }
    }
    unreachable!()
}

pub fn copy_photos(parent: &Path, folder_name: &str, photos: &[Photo]) -> Result<PhotoCopies> {
    if !parent.is_dir() {
        return Err(disk_error(parent, "Folder is unavailable"));
    }
    let mut folder = None;
    let mut seen = HashSet::new();
    let mut copied = 0;
    let mut skipped = 0;
    for photo in photos {
        let path = &photo.path;
        if !seen.insert(path) {
            continue;
        }
        if !is_photo(path) {
            return Err(disk_error(path, "Expected a JPEG or PNG photo"));
        }
        match fs::metadata(path) {
            Ok(metadata) if metadata.is_file() => {}
            Ok(_) => {
                skipped += 1;
                continue;
            }
            Err(error) if error.kind() == io::ErrorKind::NotFound => {
                skipped += 1;
                continue;
            }
            Err(error) => return Err(disk_error(path, error)),
        }
        let mut input = match fs::File::open(path) {
            Ok(input) => input,
            Err(error) if error.kind() == io::ErrorKind::NotFound => {
                skipped += 1;
                continue;
            }
            Err(error) => return Err(disk_error(path, error)),
        };
        if folder.is_none() {
            folder = Some(photo_copy_folder(parent, folder_name)?);
        }
        copy_original(path, &mut input, folder.as_ref().unwrap().path())?;
        copied += 1;
    }
    Ok(PhotoCopies {
        folder: folder.map(tempfile::TempDir::keep),
        copied,
        skipped,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{GenericImageView, Rgb, RgbImage};
    use serde_json::json;
    use tempfile::tempdir;

    #[test]
    fn copies_original_photos_without_overwriting_and_cleans_up_on_failure() {
        let root = tempdir().unwrap();
        let first = root.path().join("first");
        let second = root.path().join("second");
        fs::create_dir(&first).unwrap();
        fs::create_dir(&second).unwrap();
        let original = first.join("photo.jpg");
        let duplicate_name = second.join("photo.jpg");
        fs::write(&original, b"first original bytes").unwrap();
        fs::write(&duplicate_name, b"second original bytes").unwrap();
        let photo = |path: PathBuf| Photo {
            id: path.to_string_lossy().into(),
            name: path.file_name().unwrap().to_string_lossy().into(),
            path,
            modified: 0,
        };
        let missing = photo(root.path().join("missing.jpg"));
        let originals = [
            photo(original.clone()),
            photo(duplicate_name),
            missing.clone(),
        ];
        let parent = root.path();
        let result = copy_photos(parent, "Nikko/Trip - Shortlist", &originals).unwrap();
        assert_eq!((result.copied, result.skipped), (2, 1));
        let folder = result.folder.unwrap();
        assert_eq!(folder, parent.join("Nikko-Trip - Shortlist"));
        assert_eq!(
            fs::read(folder.join("photo.jpg")).unwrap(),
            b"first original bytes"
        );
        assert_eq!(
            fs::read(folder.join("photo (2).jpg")).unwrap(),
            b"second original bytes"
        );
        assert_eq!(fs::read(original).unwrap(), b"first original bytes");

        let retry = copy_photos(parent, "Nikko/Trip - Shortlist", &originals).unwrap();
        assert_eq!(
            retry.folder.unwrap(),
            parent.join("Nikko-Trip - Shortlist (2)")
        );
        assert!(copy_photos(parent, "Missing", &[missing])
            .unwrap()
            .folder
            .is_none());

        let invalid = photo(root.path().join("clip.mp4"));
        assert!(copy_photos(parent, "Failed", &[originals[0].clone(), invalid]).is_err());
        assert!(!parent.join("Failed").exists());
    }

    #[test]
    fn scans_nested_jpg_and_png_by_reference_and_relinks_preserving_ids() -> Result<()> {
        let root = tempdir().unwrap();
        let shoot = root.path().join("Shoot");
        let nested = shoot.join("Details");
        fs::create_dir_all(&nested).unwrap();
        let photo = RgbImage::from_pixel(42, 31, Rgb([200, 130, 61]));
        photo.save(shoot.join("wide.JPEG")).unwrap();
        photo.save(nested.join("detail.png")).unwrap();
        fs::write(nested.join("readme.txt"), "ignore").unwrap();
        fs::write(shoot.join("invalid.png"), "invalid image").unwrap();
        fs::write(shoot.join("invalid.mp4"), "invalid clip").unwrap();
        let batch =
            scan_import_candidates(&[shoot.clone(), nested.clone(), nested.join("detail.png")]);
        assert_eq!(batch.len(), 2);
        assert!(batch.iter().all(|photo| photo.path.is_file()));
        assert!(missing(&batch).is_empty());

        let moved = root.path().join("Moved Shoot");
        fs::rename(&shoot, &moved).unwrap();
        assert_eq!(missing(&batch).len(), 2);
        let relinked = relink(&moved, batch.clone())?;
        assert_eq!(relinked.ambiguous, 0);
        assert_eq!(relinked.photos.len(), 2);
        assert!(missing(&relinked.photos).is_empty());
        assert_eq!(
            relinked
                .photos
                .iter()
                .map(|photo| &photo.id)
                .collect::<HashSet<_>>(),
            batch.iter().map(|photo| &photo.id).collect::<HashSet<_>>()
        );
        Ok(())
    }

    #[test]
    fn relink_uses_the_nested_path_and_flags_ambiguous_names() -> Result<()> {
        let root = tempdir().unwrap();
        let photo = RgbImage::from_pixel(2, 2, Rgb([200, 130, 61]));
        for directory in ["East", "West"] {
            let folder = root.path().join(directory);
            fs::create_dir(&folder).unwrap();
            photo.save(folder.join("scene.png")).unwrap();
        }
        let input = ["East", "Unknown"].map(|directory| Photo {
            id: directory.into(),
            path: root.path().join("old").join(directory).join("scene.png"),
            name: "scene.png".into(),
            modified: 0,
        });
        let result = relink(root.path(), input.to_vec())?;
        assert_eq!(result.ambiguous, 1);
        assert_eq!(result.photos.len(), 1);
        assert_eq!(result.photos[0].id, "East");
        assert!(result.photos[0].path.ends_with("East/scene.png"));
        Ok(())
    }

    #[test]
    fn relink_does_not_reuse_an_original_for_two_missing_photos() -> Result<()> {
        let root = tempdir().unwrap();
        let replacement = root.path().join("scene.png");
        RgbImage::new(4, 3).save(&replacement).unwrap();
        let mut photos = ["shoot-a", "shoot-b"]
            .map(|directory| Photo {
                id: directory.into(),
                path: root.path().join(directory).join("scene.png"),
                name: "scene.png".into(),
                modified: 0,
            })
            .to_vec();
        let collision = relink(root.path(), photos.clone())?;
        assert_eq!(collision.ambiguous, 2);
        assert!(collision.photos.is_empty());

        photos[1].path = fs::canonicalize(&replacement).unwrap();
        let registered = relink(root.path(), photos)?;
        assert!(registered.photos.is_empty());
        Ok(())
    }

    #[test]
    fn thumbnails_stay_in_the_external_cache_and_the_original_bytes_are_preserved() -> Result<()> {
        let root = tempdir().unwrap();
        let cache = root.path().join("cache");
        let source = root.path().join("synthetic.png");
        RgbImage::from_pixel(320, 240, Rgb([10, 100, 200]))
            .save(&source)
            .unwrap();
        let thumbnail = photo_image(&cache, &source, Some(128))?;
        assert_eq!(
            image::load_from_memory(&thumbnail).unwrap().dimensions(),
            (128, 96)
        );
        assert_eq!(fs::read_dir(&cache).unwrap().count(), 1);
        assert_eq!(photo_image(&cache, &source, Some(128))?, thumbnail);
        assert_eq!(
            photo_image(&cache, &source, None)?,
            fs::read(&source).unwrap()
        );
        Ok(())
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn native_jpeg_thumbnails_apply_orientation_and_keep_the_original() -> Result<()> {
        let root = tempdir().unwrap();
        let cache = root.path().join("cache");
        let source = root.path().join("synthetic 景色.JPEG");
        let mut original = Vec::new();
        let mut encoder = JpegEncoder::new(&mut original);
        // Little-endian TIFF directory with EXIF orientation 6 (90° clockwise).
        encoder
            .set_exif_metadata(vec![
                0x49, 0x49, 0x2a, 0, 8, 0, 0, 0, 1, 0, 0x12, 1, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0,
                0, 0,
            ])
            .unwrap();
        encoder.encode_image(&RgbImage::new(1500, 1200)).unwrap();
        fs::write(&source, &original).unwrap();

        let native =
            crate::image_thumbnail::load(&source, 1250).expect("expected a native thumbnail");
        assert_eq!(
            image::load_from_memory(&native).unwrap().dimensions(),
            (1000, 1250)
        );
        let thumbnail = photo_image(&cache, &source, Some(1250))?;
        assert_eq!(thumbnail, native);
        assert_eq!(photo_image(&cache, &source, Some(1250))?, thumbnail);
        assert_eq!(photo_image(&cache, &source, None)?, original);
        Ok(())
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn native_png_thumbnails_keep_transparency_at_editor_size() -> Result<()> {
        let root = tempdir().unwrap();
        let source = root.path().join("transparent.png");
        let mut pixels = image::RgbaImage::from_pixel(1600, 800, image::Rgba([60, 120, 180, 128]));
        pixels.put_pixel(0, 0, image::Rgba([0, 0, 0, 0]));
        pixels.save(&source).unwrap();

        let thumbnail =
            crate::image_thumbnail::load(&source, 1250).expect("expected a native thumbnail");
        let decoded = image::load_from_memory(&thumbnail).unwrap().to_rgba8();
        assert_eq!(decoded.dimensions(), (1250, 625));
        assert_eq!(decoded.get_pixel(500, 250).0[3], 128);
        assert_eq!(
            photo_image(&root.path().join("cache"), &source, Some(1250))?,
            thumbnail
        );
        Ok(())
    }

    #[test]
    fn library_writes_replace_the_whole_snapshot_and_export_never_overwrites() -> Result<()> {
        let root = tempdir().unwrap();
        let state = root.path().join("data").join("library.json");
        assert!(read_json(&state)?.is_none());
        write_json(&state, &json!({"version": 1, "projects": []}))?;
        let updated = json!({"version": 1, "projects": [{"name": "Test"}]});
        write_json(&state, &updated)?;
        assert_eq!(read_json(&state)?, Some(updated));

        let mut bytes = Vec::new();
        JpegEncoder::new(&mut bytes)
            .encode_image(&RgbImage::new(5, 5))
            .unwrap();
        let output = root.path().join("export");
        fs::create_dir(&output).unwrap();
        fs::write(output.join("02.mp4"), "existing").unwrap();
        assert!(export_slides(&output, vec![bytes.clone(), bytes.clone()]).is_err());
        assert_eq!(fs::read(output.join("02.mp4")).unwrap(), b"existing");
        assert!(!output.join("01.jpg").exists());
        fs::remove_file(output.join("02.mp4")).unwrap();
        export_slides(&output, vec![bytes.clone(), bytes.clone()])?;
        assert_eq!(fs::read(output.join("01.jpg")).unwrap(), bytes);
        assert_eq!(fs::read(output.join("02.jpg")).unwrap(), bytes);
        Ok(())
    }
}
