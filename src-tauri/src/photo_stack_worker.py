"""Analyze local album photos and return only Photo IDs grouped into stacks."""

from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timezone
from io import BytesIO
import json
from pathlib import Path
import re
import sys

import numpy as np
from PIL import Image, ImageCms, ImageOps

MODEL = "facebook/dinov3-vitb16-pretrain-lvd1689m"
EDGE = 384
MAX_PIXELS = 64_000_000
EXIF_IFD = 34665
IMAGE_ERRORS = (OSError, ValueError, SyntaxError, OverflowError, Image.DecompressionBombError)


@dataclass(frozen=True)
class Capture:
    id: str
    path: Path
    camera: tuple[str, str, str]
    time: datetime
    precise: bool


def read_capture(photo):
    path = Path(photo["path"])
    if path.suffix.lower() not in {".jpg", ".jpeg", ".png"} or not path.is_file():
        return None
    try:
        with Image.open(path, formats=["JPEG", "PNG"]) as image:
            if image.width * image.height > MAX_PIXELS:
                return None
            exif = image.getexif()
            fields = exif.get_ifd(EXIF_IFD) or exif

        def tag(number):
            return str(fields.get(number, exif.get(number, ""))).strip("\0 ")

        captured = datetime.strptime(tag(36867), "%Y:%m:%d %H:%M:%S")
        fraction = tag(37521)
        precise = fraction.isascii() and fraction.isdecimal()
        if precise:
            captured = captured.replace(microsecond=int(fraction[:6].ljust(6, "0")))
        offset = tag(36881)
        if offset:
            if not re.fullmatch(r"[+-](?:[01]\d|2[0-3]):[0-5]\d", offset):
                return None
            captured = datetime.fromisoformat(captured.isoformat() + offset).astimezone(timezone.utc)
        camera = (tag(271), tag(272), tag(42033))
        return Capture(photo["id"], path, camera, captured, precise)
    except IMAGE_ERRORS:
        return None


def file_counter(path):
    stem = str(path.with_suffix(""))
    match = re.fullmatch(r"(.*?)([0-9]{1,12})", stem)
    return (match[1], int(match[2])) if match else (stem, 0)


def adjacent(previous, current):
    gap = (current.time - previous.time).total_seconds()
    if previous.precise and current.precise:
        return gap <= 0.5
    if gap < 1:
        return True
    previous_prefix, previous_number = file_counter(previous.path)
    current_prefix, current_number = file_counter(current.path)
    return gap <= 1 and previous_prefix == current_prefix and 0 < current_number - previous_number <= 2


def temporal_runs(captures):
    timelines = defaultdict(list)
    for capture in captures:
        timelines[(capture.camera, capture.time.tzinfo is not None)].append(capture)
    for timeline in timelines.values():
        timeline.sort(key=lambda capture: (capture.time, file_counter(capture.path)))
        run = []
        for current in timeline:
            if run and ((current.time - run[0].time).total_seconds() > 8 or not adjacent(run[-1], current)):
                if len(run) > 1:
                    yield run
                run = []
            run.append(current)
        if len(run) > 1:
            yield run


def preview(path):
    try:
        with Image.open(path, formats=["JPEG", "PNG"]) as image:
            if image.width * image.height > MAX_PIXELS:
                return None
            image.draft("RGB", (EDGE, EDGE))
            oriented = ImageOps.exif_transpose(image)
            oriented.thumbnail((EDGE, EDGE), Image.Resampling.LANCZOS)
            profile = oriented.info.get("icc_profile")
            if profile:
                try:
                    return ImageCms.profileToProfile(
                        oriented, BytesIO(profile), ImageCms.createProfile("sRGB"), outputMode="RGB"
                    )
                except (OSError, ValueError, ImageCms.PyCMSError):
                    pass
            return oriented.convert("RGB")
    except IMAGE_ERRORS:
        return None


class Dino:
    def __init__(self):
        import torch
        from transformers import AutoModel

        if not torch.backends.mps.is_available():
            raise RuntimeError("Photo Stack analysis requires MPS.")
        torch.set_num_threads(2)
        self.torch = torch
        self.model = AutoModel.from_pretrained(
            MODEL, local_files_only=True, token=False, trust_remote_code=False,
        ).to("mps").eval()
        self.mean = np.array([0.485, 0.456, 0.406], dtype=np.float32)
        self.std = np.array([0.229, 0.224, 0.225], dtype=np.float32)

    def describe(self, image):
        width, height = (max(16, round(value / 16) * 16) for value in image.size)
        pixels = np.asarray(image.resize((width, height), Image.Resampling.LANCZOS), dtype=np.float32)
        pixels = ((pixels / 255 - self.mean) / self.std).transpose(2, 0, 1)
        torch = self.torch
        normalize = torch.nn.functional.normalize
        with torch.inference_mode():
            output = self.model(pixel_values=torch.from_numpy(pixels[None]).to("mps")).last_hidden_state[0]
            whole_photo = normalize(output[0].float(), dim=0).cpu().numpy()
            patches = normalize(output[1 + self.model.config.num_register_tokens:].float(), dim=-1)
            grid = patches.reshape(height // 16, width // 16, -1).cpu().numpy()
        return whole_photo, grid


def visual_match(first, second):
    whole_first, grid_first = first
    whole_second, grid_second = second
    whole_score = float(whole_first @ whole_second)
    if whole_score < 0.82:
        return False, False
    if grid_first.shape != grid_second.shape:
        return whole_score >= 0.92, False

    height, width, _ = grid_first.shape
    best_first = np.full((height, width), -1.0, dtype=np.float32)
    best_second = best_first.copy()
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            a = (slice(max(0, -dy), min(height, height - dy)), slice(max(0, -dx), min(width, width - dx)))
            b = (slice(max(0, dy), min(height, height + dy)), slice(max(0, dx), min(width, width + dx)))
            matches = np.einsum("hwc,hwc->hw", grid_first[a], grid_second[b])
            np.maximum(best_first[a], matches, out=best_first[a])
            np.maximum(best_second[b], matches, out=best_second[b])
    local_score = min(np.quantile(best_first, 0.25), np.quantile(best_second, 0.25))
    return local_score >= 0.60, local_score >= 0.85


def continuous_capture(previous, current):
    if not (previous.precise and current.precise and all(current.camera[:2])):
        return False
    previous_prefix, previous_number = file_counter(previous.path)
    current_prefix, current_number = file_counter(current.path)
    return (
        (current.time - previous.time).total_seconds() <= 0.25
        and previous_prefix == current_prefix
        and current_number == previous_number + 1
    )


def joins_stack(anchor, previous, current):
    previous_capture, previous_features = previous
    current_capture, current_features = current
    matches_previous, strong_local_match = visual_match(previous_features, current_features)
    if not matches_previous:
        return False

    # A pose change or a pan can move far from the first frame of a continuous burst.
    # Require consecutive source frames, high cadence and stronger adjacent visual agreement.
    return (
        anchor is previous
        or visual_match(anchor[1], current_features)[0]
        or (strong_local_match and continuous_capture(previous_capture, current_capture))
    )


def visual_stacks(run, model):
    stack = []
    anchor = previous = None
    for capture in run:
        image = preview(capture.path)
        current = (capture, model.describe(image)) if image is not None else None
        if current is None or (previous is not None and not joins_stack(anchor, previous, current)):
            if len(stack) > 1:
                yield stack
            stack = []
        if current is not None:
            if not stack:
                anchor = current
            stack.append(capture.id)
        previous = current
    if len(stack) > 1:
        yield stack


def analyze(photos):
    captures = (read_capture(photo) for photo in photos)
    model = None
    for run in temporal_runs(capture for capture in captures if capture is not None):
        if model is None:
            model = Dino()
        yield from visual_stacks(run, model)


if __name__ == "__main__":
    json.dump(list(analyze(json.load(sys.stdin))), sys.stdout)
