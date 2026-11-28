use crate::files::Photo;
use std::sync::atomic::{AtomicU64, Ordering::Relaxed};
use std::sync::Mutex;

#[derive(Default)]
pub struct Analysis {
    // The low bit records cancellation, including a cancel received before its analysis.
    latest: AtomicU64,
    worker: Mutex<()>,
}

impl Analysis {
    pub fn cancel(&self, job_id: u64) {
        if let Some(generation) = job_id.checked_mul(2) {
            self.latest.fetch_max(generation | 1, Relaxed);
        }
    }

    pub fn analyze(&self, job_id: u64, photos: &[Photo]) -> Vec<Vec<String>> {
        let Some(generation) = job_id.checked_mul(2) else {
            return Vec::new();
        };
        if self.latest.fetch_max(generation, Relaxed) >= generation {
            return Vec::new();
        }
        let current = || self.latest.load(Relaxed) == generation;
        let Ok(_worker) = self.worker.lock() else {
            return Vec::new();
        };
        if !current() {
            return Vec::new();
        }

        platform::analyze(photos, current).unwrap_or_default()
    }
}

#[cfg(not(target_os = "macos"))]
mod platform {
    use super::Photo;

    pub fn analyze(_: &[Photo], _: impl Fn() -> bool) -> Option<Vec<Vec<String>>> {
        None
    }
}

#[cfg(target_os = "macos")]
mod platform {
    use super::Photo;
    use serde::Serialize;
    use std::collections::HashSet;
    use std::env;
    use std::io::{Read, Seek, SeekFrom, Write};
    use std::os::unix::process::CommandExt;
    use std::path::Path;
    use std::process::{Child, Command, Stdio};
    use std::thread;
    use std::time::{Duration, Instant};

    const UV: &str = "/opt/homebrew/bin/uv";
    const PYTHON: &str = "/opt/homebrew/opt/python@3.13/bin/python3.13";
    const WORKER: &str = include_str!("photo_stack_worker.py");
    const MAX_PHOTOS: usize = 3_000;
    const MAX_REQUEST: usize = 4 * 1024 * 1024;
    const MAX_RUNTIME: Duration = Duration::from_secs(120);

    #[derive(Serialize)]
    struct WorkerPhoto<'a> {
        id: &'a str,
        path: &'a Path,
    }

    pub fn analyze(photos: &[Photo], current: impl Fn() -> bool) -> Option<Vec<Vec<String>>> {
        if !(2..=MAX_PHOTOS).contains(&photos.len()) {
            return None;
        }
        let mut ids = HashSet::new();
        let mut input = Vec::with_capacity(photos.len());
        for photo in photos {
            if photo.id.is_empty()
                || photo.id.len() > 256
                || photo.path.as_os_str().len() > 4096
                || !photo.path.is_absolute()
                || !ids.insert(photo.id.as_str())
            {
                return None;
            }
            input.push(WorkerPhoto {
                id: &photo.id,
                path: &photo.path,
            });
        }

        let payload = serde_json::to_vec(&input).ok()?;
        if payload.len() > MAX_REQUEST || !current() {
            return None;
        }
        let mut request = tempfile::tempfile().ok()?;
        request.write_all(&payload).ok()?;
        request.seek(SeekFrom::Start(0)).ok()?;
        let mut output = tempfile::tempfile().ok()?;
        let mut command = Command::new(UV);
        command
            .args([
                "--quiet",
                "--no-config",
                "run",
                "--offline",
                "--no-project",
                "--no-env-file",
                "--no-python-downloads",
                "--python",
                PYTHON,
                "--with",
                "pillow>=11,<13",
                "--with",
                "numpy>=2,<3",
                "--with",
                "torch>=2.8,<3",
                "--with",
                "transformers>=5,<6",
                "python",
                "-c",
                WORKER,
            ])
            .current_dir("/")
            .env_clear()
            .env("HOME", env::var_os("HOME")?)
            .env("PATH", "/usr/bin:/bin:/usr/sbin:/sbin")
            .env("HF_HUB_OFFLINE", "1")
            .env("TRANSFORMERS_OFFLINE", "1")
            .env("HF_HUB_DISABLE_TELEMETRY", "1")
            .env("HF_HUB_DISABLE_IMPLICIT_TOKEN", "1")
            .stdin(request)
            .stdout(output.try_clone().ok()?)
            .stderr(Stdio::null())
            .process_group(0);
        if let Some(tmpdir) = env::var_os("TMPDIR") {
            command.env("TMPDIR", tmpdir);
        }

        if !current() {
            return None;
        }
        let mut child = command.spawn().ok()?;
        let started = Instant::now();
        loop {
            if !current() || started.elapsed() >= MAX_RUNTIME {
                stop(&mut child);
                return None;
            }
            match child.try_wait() {
                Ok(Some(status)) if status.success() => break,
                Ok(Some(_)) => return None,
                Ok(None) => thread::sleep(Duration::from_millis(40)),
                Err(_) => {
                    stop(&mut child);
                    return None;
                }
            }
        }

        // A successful response contains only a subset of the IDs in the request.
        output.seek(SeekFrom::Start(0)).ok()?;
        let mut bytes = Vec::new();
        output
            .take((payload.len() + 1) as u64)
            .read_to_end(&mut bytes)
            .ok()?;
        if bytes.len() > payload.len() {
            return None;
        }
        let stacks: Vec<Vec<String>> = serde_json::from_slice(&bytes).ok()?;
        if !stacks
            .iter()
            .all(|stack| stack.len() > 1 && stack.iter().all(|id| ids.remove(id.as_str())))
        {
            return None;
        }
        current().then_some(stacks)
    }

    fn stop(child: &mut Child) {
        // Command::process_group(0) makes the child's PID its process-group ID.
        unsafe { libc::kill(-(child.id() as libc::pid_t), libc::SIGKILL) };
        let _ = child.wait();
    }
}
