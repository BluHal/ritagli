#!/usr/bin/env python3
"""Throwaway benchmark comparing three ways to group Fujifilm burst photos."""

import argparse
import base64
from dataclasses import dataclass
from datetime import datetime, timezone
from html import escape
from io import BytesIO
from itertools import combinations
import json
from pathlib import Path
import re
import resource
import sys
import tempfile
from time import perf_counter

import numpy as np
from PIL import Image, ImageCms, ImageOps


MODELS = {
    "base": "facebook/dinov3-vitb16-pretrain-lvd1689m",
    "large": "facebook/dinov3-vitl16-pretrain-lvd1689m",
}
EXIF_IFD = 34665


@dataclass
class Photo:
    name: str
    camera: tuple[str, ...]
    captured: datetime | None
    subsecond: bool
    preview: Image.Image
    thumbnail: str


def capture_time(exif):
    fields = exif.get_ifd(EXIF_IFD) or exif
    try:
        captured = datetime.strptime(str(fields[36867]).strip("\0 "), "%Y:%m:%d %H:%M:%S")
    except (KeyError, ValueError):
        return None, False
    fraction = str(fields.get(37521, "")).strip("\0 ")
    if fraction.isascii() and fraction.isdecimal():
        captured = captured.replace(microsecond=int(fraction[:6].ljust(6, "0")))
        subsecond = True
    else:
        subsecond = False
    offset = str(fields.get(36881, "")).strip("\0 ")
    if re.fullmatch(r"[+-]\d{2}:\d{2}", offset):
        try:
            captured = datetime.fromisoformat(captured.isoformat() + offset).astimezone(timezone.utc)
        except ValueError:
            pass
    return captured, subsecond


def read_photos(folder, edge):
    photos, failures = [], []
    for path in sorted(folder.rglob("*")):
        if path.suffix.lower() not in {".jpg", ".jpeg", ".png"} or not path.is_file():
            continue
        name = path.relative_to(folder).as_posix()
        try:
            with Image.open(path) as image:
                exif = image.getexif()
                captured, subsecond = capture_time(exif)
                fields = exif.get_ifd(EXIF_IFD) or exif
                camera = tuple(str(value or "").strip("\0 ") for value in (
                    exif.get(271), exif.get(272), fields.get(42033),
                ))
                image.draft(image.mode, (edge, edge))
                preview = ImageOps.exif_transpose(image)
                preview.thumbnail((edge, edge), Image.Resampling.LANCZOS)
                profile = preview.info.get("icc_profile")
                if profile:
                    try:
                        preview = ImageCms.profileToProfile(preview, BytesIO(profile), ImageCms.createProfile("sRGB"), outputMode="RGB")
                    except (OSError, ValueError, ImageCms.PyCMSError):
                        preview = preview.convert("RGB")
                else:
                    preview = preview.convert("RGB")
                thumbnail = preview.copy()
                thumbnail.thumbnail((180, 130), Image.Resampling.LANCZOS)
                buffer = BytesIO()
                thumbnail.save(buffer, "JPEG", quality=76)
                photos.append(Photo(name, camera, captured, subsecond, preview,
                                    base64.b64encode(buffer.getvalue()).decode("ascii")))
        except (OSError, ValueError, SyntaxError):
            failures.append(name)
    return photos, failures


def file_counter(name):
    match = re.fullmatch(r"(.*?)(\d+)", str(Path(name).with_suffix("")))
    return (match[1], int(match[2])) if match else (name, 0)


def temporal_runs(photos, gap, span):
    timelines, runs = {}, []
    for index, photo in enumerate(photos):
        if photo.captured is None:
            runs.append([index])
        else:
            timelines.setdefault((photo.camera, photo.captured.tzinfo is not None), []).append(index)
    for indices in timelines.values():
        indices.sort(key=lambda index: (photos[index].captured, file_counter(photos[index].name)))
        run = [indices[0]]
        for index in indices[1:]:
            first, previous, current = photos[run[0]], photos[run[-1]], photos[index]
            delta = (current.captured - previous.captured).total_seconds()
            duration = (current.captured - first.captured).total_seconds()
            if previous.subsecond and current.subsecond:
                adjacent = delta <= gap
            else:
                previous_prefix, previous_number = file_counter(previous.name)
                current_prefix, current_number = file_counter(current.name)
                adjacent = delta <= 1 and previous_prefix == current_prefix and 0 < current_number - previous_number <= 2
                adjacent |= delta < 1
            if adjacent and duration <= span:
                run.append(index)
            else:
                runs.append(run)
                run = [index]
        runs.append(run)
    runs.sort(key=lambda run: (
        (photos[run[0]].captured or datetime.max).replace(tzinfo=None), photos[run[0]].name,
    ))
    return runs


def perceptual_hash(preview):
    pixels = np.asarray(preview.convert("L").resize((32, 32), Image.Resampling.LANCZOS), dtype=np.float32)
    basis = np.cos(np.pi / 32 * np.arange(8)[:, None] * (np.arange(32)[None, :] + 0.5))
    coefficients = (basis @ pixels @ basis.T).ravel()[1:]
    return coefficients > np.median(coefficients)


def group(runs, similar):
    for run in runs:
        stack = [run[0]]
        for index in run[1:]:
            anchor, previous = stack[0], stack[-1]
            if similar(previous, index) and (anchor == previous or similar(anchor, index)):
                stack.append(index)
            else:
                yield stack
                stack = [index]
        yield stack


def patch_similarity(first, second):
    if first.shape != second.shape:
        return None
    first, second = first.astype(np.float32), second.astype(np.float32)
    height, width, _ = first.shape
    best_first = np.full((height, width), -1.0, dtype=np.float32)
    best_second = best_first.copy()
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            a = (slice(max(0, -dy), min(height, height - dy)), slice(max(0, -dx), min(width, width - dx)))
            b = (slice(max(0, dy), min(height, height + dy)), slice(max(0, dx), min(width, width + dx)))
            matches = np.einsum("hwc,hwc->hw", first[a], second[b])
            np.maximum(best_first[a], matches, out=best_first[a])
            np.maximum(best_second[b], matches, out=best_second[b])
    return min(float(np.quantile(best_first, 0.25)), float(np.quantile(best_second, 0.25)))


def describe_with_model(photos, runs, model_path, device_name):
    import torch
    from transformers import AutoModel

    device = torch.device(device_name)
    if device_name == "mps" and not torch.backends.mps.is_available():
        raise RuntimeError("MPS is unavailable. Use --device cpu to run on the CPU.")
    model = AutoModel.from_pretrained(model_path, local_files_only=True).to(device).eval()
    normalize = torch.nn.functional.normalize
    mean = np.array([0.485, 0.456, 0.406], dtype=np.float32)
    std = np.array([0.229, 0.224, 0.225], dtype=np.float32)
    peak_mps = 0
    total = sum(len(run) for run in runs if len(run) > 1)
    position = 0
    with torch.inference_mode():
        for run in runs:
            descriptors = {}
            for index in run if len(run) > 1 else ():
                preview = photos[index].preview
                width, height = (max(16, round(value / 16) * 16) for value in preview.size)
                pixels = np.asarray(preview.resize((width, height), Image.Resampling.LANCZOS), dtype=np.float32)
                pixels = ((pixels / 255 - mean) / std).transpose(2, 0, 1)
                output = model(pixel_values=torch.from_numpy(pixels[None]).to(device)).last_hidden_state[0]
                global_features = normalize(output[0].float(), dim=0).cpu().numpy()
                patches = normalize(output[1 + model.config.num_register_tokens:].float(), dim=-1)
                patch_grid = patches.reshape(height // 16, width // 16, -1).cpu().numpy().astype(np.float16)
                descriptors[index] = (global_features, patch_grid)
                if device_name == "mps":
                    peak_mps = max(peak_mps, torch.mps.driver_allocated_memory())
                position += 1
                if position == total or position % 25 == 0:
                    print(f"  {position}/{total} model inputs", flush=True)
            yield run, descriptors, peak_mps
    if device_name == "mps":
        del model, output, patches
        torch.mps.empty_cache()


def model_similarity(features, first, second, global_min, patch_min):
    first_global, first_patches = features[first]
    second_global, second_patches = features[second]
    global_score = float(first_global @ second_global)
    if global_score < global_min:
        return False
    local_score = patch_similarity(first_patches, second_patches)
    return local_score >= patch_min if local_score is not None else global_score >= min(1.0, global_min + 0.10)


def model_groups(photos, runs, model_path, args):
    for run, features, peak_mps in describe_with_model(photos, runs, model_path, args.device):
        for stack in group([run], lambda a, b: model_similarity(features, a, b, args.global_min, args.patch_min)):
            yield stack, peak_mps


def hash_groups(photos, runs, distance):
    for run in runs:
        hashes = {index: perceptual_hash(photos[index].preview) for index in run} if len(run) > 1 else {}
        for stack in group([run], lambda a, b: np.count_nonzero(hashes[a] != hashes[b]) <= distance):
            yield stack, 0


def score_groups(groups, photos, labels):
    labeled = {index: labels[photo.name] for index, photo in enumerate(photos) if photo.name in labels}
    assignments = {index: stack for stack, indices in enumerate(groups) for index in indices}
    merges = splits = correct = 0
    for first, second in combinations(labeled, 2):
        same_label = labeled[first] == labeled[second]
        same_stack = assignments[first] == assignments[second]
        merges += same_stack and not same_label
        splits += same_label and not same_stack
        correct += same_label and same_stack
    return f"{len(labeled)} labeled photos · {correct} correct pairs · {merges} false merges · {splits} missed pairs"


def write_report(path, photos, failures, stats, results, labels, settings):
    sections = []
    for title, duration, mps, first_stack, groups, error in results:
        if error:
            sections.append(f"<section><h2>{title}</h2><p>{escape(error)}</p></section>")
            continue
        stacks = [indices for indices in groups if len(indices) > 1]
        singletons = len(groups) - len(stacks)
        score = f"<p>{score_groups(groups, photos, labels)}</p>" if labels else ""
        memory = f" · sampled MPS driver peak {mps / 2**20:.0f} MiB" if mps else ""
        first = f" · first stack {first_stack:.2f} s" if first_stack is not None else ""
        content = []
        for number, indices in enumerate(stacks, 1):
            cards = []
            for index in indices:
                photo = photos[index]
                name = escape(photo.name)
                label = f" · {escape(labels[photo.name])}" if photo.name in labels else ""
                timestamp = photo.captured.isoformat(sep=" ") if photo.captured else "Unknown capture time"
                cards.append(f'<figure><img loading="lazy" src="data:image/jpeg;base64,{photo.thumbnail}" alt="">'
                             f"<figcaption>{name}<br>{timestamp}{label}</figcaption></figure>")
            content.append(f'<h3>Stack {number} · {len(indices)} photos</h3><div class="frames">{"".join(cards)}</div>')
        singles = "".join(f"<li>{escape(photos[indices[0]].name)}</li>" for indices in groups if len(indices) == 1)
        sections.append(f"<section><h2>{title}</h2><p>{len(stacks)} stacks · {singletons} single photos · "
                        f"{duration:.2f} s{first}{memory}</p>{score}{''.join(content)}"
                        f"<details><summary>Single photos</summary><ul>{singles}</ul></details></section>")
    skipped = f"<details><summary>Files that could not be decoded ({len(failures)})</summary><ul>"
    skipped += "".join(f"<li>{escape(name)}</li>" for name in failures) + "</ul></details>"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(f"""<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Ritagli burst benchmark</title><style>
body {{font: 16px system-ui; max-width: 1150px; margin: 36px auto; padding: 0 20px; color: #1f2328; background: #faf9f6}}
section {{border-top: 1px solid #c6c9cd; margin-top: 30px; padding-top: 8px}}
.frames {{display: flex; flex-wrap: wrap; gap: 14px}} figure {{width: 180px; margin: 0}}
img {{max-width: 100%; height: 110px; object-fit: contain; object-position: left bottom}}
figcaption {{font-size: 12px; overflow-wrap: anywhere}} summary {{cursor: pointer; margin-top: 16px}}
</style><h1>Ritagli burst benchmark</h1><p>{stats}</p><p>{escape(settings)}</p>
<p>Times include shared input preparation. Model runs include loading cached weights. First stack time is when the
offline benchmark could emit a completed stack, measured from its start. Cells show predicted membership.</p>
{skipped if failures else ''}{''.join(sections)}</html>""", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, help="Folder containing JPEG or PNG files")
    parser.add_argument("--output", type=Path, help="HTML report path outside the repository")
    parser.add_argument("--labels", type=Path, help="JSON object mapping relative filenames to true group labels")
    parser.add_argument("--methods", nargs="+", choices=("hash", "base", "large"), default=("large", "base", "hash"))
    parser.add_argument("--edge", type=int, choices=(384, 512), default=384)
    parser.add_argument("--device", choices=("mps", "cpu"), default="mps")
    parser.add_argument("--download-models", action="store_true", help="Allow Hugging Face downloads after granting access")
    parser.add_argument("--base-model", default=MODELS["base"])
    parser.add_argument("--large-model", default=MODELS["large"])
    parser.add_argument("--gap", type=float, default=0.5, help="Maximum gap in seconds between precise capture times")
    parser.add_argument("--span", type=float, default=8, help="Maximum time span of a candidate sequence in seconds")
    parser.add_argument("--hash-distance", type=int, default=10, help="Maximum number of differing hash bits out of 63")
    parser.add_argument("--global-min", type=float, default=0.82, help="Minimum DINOv3 global cosine similarity")
    parser.add_argument("--patch-min", type=float, default=0.60, help="Minimum DINOv3 local similarity")
    args = parser.parse_args()
    repo = Path(__file__).resolve().parents[2]
    folder = args.folder.resolve()
    output = args.output.resolve() if args.output else Path(tempfile.mkdtemp(prefix="ritagli-bursts-")) / "report.html"
    if not folder.is_dir():
        parser.error("Choose a folder containing photos.")
    if any(path == repo or repo in path.parents for path in (folder, output)):
        parser.error("Keep the photo folder and report outside the repository.")
    if output.suffix.lower() != ".html" or output.exists():
        parser.error("Choose a new .html report path.")
    labels = json.loads(args.labels.read_text(encoding="utf-8")) if args.labels else {}
    if not isinstance(labels, dict) or any(not isinstance(label, str) for label in labels.values()):
        parser.error("Labels must be a JSON object mapping relative filenames to strings.")
    started = perf_counter()
    photos, failures = read_photos(folder, args.edge)
    if not photos:
        parser.error("No readable JPEG or PNG files were found.")
    runs = temporal_runs(photos, args.gap, args.span)
    common_time = perf_counter() - started
    candidates = [index for run in runs if len(run) > 1 for index in run]
    missing = sum(photo.captured is None for photo in photos)
    stats = f"{len(photos)} photos · {missing} missing capture time · {len(candidates)} temporal candidates"
    print(f"{stats} · {common_time:.2f} s input preparation", flush=True)
    results = []
    for method in dict.fromkeys(args.methods):
        started = perf_counter()
        title = {"hash": "Perceptual hash", "base": "DINOv3 Base", "large": "DINOv3 Large"}[method]
        print(title, flush=True)
        try:
            groups, mps = [], 0
            first_stack = None
            if not candidates:
                stream = ((run, 0) for run in runs)
            elif method == "hash":
                stream = hash_groups(photos, runs, args.hash_distance)
            else:
                model_path = args.base_model if method == "base" else args.large_model
                if args.download_models and not Path(model_path).is_dir():
                    from huggingface_hub import snapshot_download

                    print("  Resolving model files outside the benchmark timer", flush=True)
                    model_path = snapshot_download(model_path, allow_patterns=["config.json", "*.safetensors", "*.safetensors.index.json"])
                    started = perf_counter()
                stream = model_groups(photos, runs, model_path, args)
            for stack, peak_mps in stream:
                groups.append(stack)
                mps = max(mps, peak_mps)
                if first_stack is None and len(stack) > 1:
                    first_stack = common_time + perf_counter() - started
            duration = common_time + perf_counter() - started
            results.append((title, duration, mps, first_stack, groups, None))
        except (ImportError, OSError, RuntimeError, ValueError) as error:
            message = f"{type(error).__name__}: {error}"
            print(f"  {message}", file=sys.stderr)
            results.append((title, 0, 0, None, [], message))
    units = 2**20 if sys.platform == "darwin" else 2**10
    rss_mib = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / units
    settings = (f"{args.edge} px · capture gap {args.gap:g} s · sequence span {args.span:g} s · "
                f"hash distance ≤ {args.hash_distance} · global ≥ {args.global_min:g} · local ≥ {args.patch_min:g} · "
                f"process peak RSS {rss_mib:.0f} MiB")
    write_report(output, photos, failures, stats, results, labels, settings)
    print(output)
    return 2 if any(result[-1] for result in results) else 0


if __name__ == "__main__":
    raise SystemExit(main())
