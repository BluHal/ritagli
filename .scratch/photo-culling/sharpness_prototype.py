#!/usr/bin/env python3
"""Throwaway sharpness experiment on stacks from the burst benchmark report."""

import argparse
import base64
from dataclasses import dataclass
from html import escape, unescape
from io import BytesIO
from pathlib import Path
import re
import tempfile
from time import perf_counter

import cv2
import numpy as np
from PIL import Image, ImageOps


@dataclass
class Review:
    winner: int | None
    reason: str
    comparison: tuple[int, int] | None = None
    crops: tuple[np.ndarray, np.ndarray] | None = None


def load_stacks(report, method):
    heading = f"<section><h2>{method}</h2>"
    content = report.read_text(encoding="utf-8")
    if heading not in content:
        raise ValueError(f"No {method} section found in the grouping report.")
    section = content.split(heading, 1)[1].split("</section>", 1)[0]
    stacks = []
    for block in re.findall(r'<div class="frames">(.*?)</div>', section, re.S):
        frames = [(unescape(name), preview) for preview, name in re.findall(
            r'<figure><img loading="lazy" src="(data:image/jpeg;base64,[A-Za-z0-9+/=]+)" alt="">'
            r'<figcaption>(.*?)<br>', block, re.S,
        )]
        if len(frames) < 2:
            raise ValueError("A stack in the grouping report has fewer than two readable frames.")
        stacks.append(frames)
    return stacks


def load_frame(folder, name):
    path = (folder / name).resolve()
    if not path.is_relative_to(folder):
        raise ValueError("A report entry points outside the photo folder.")
    with Image.open(path) as image:
        image.draft(image.mode, (1920, 1920))
        image = ImageOps.exif_transpose(image)
        image.thumbnail((1920, 1920), Image.Resampling.LANCZOS)
        return np.asarray(image.convert("RGB"))


def eye_strip(detector, rgb, gray):
    height, width = gray.shape
    scale = min(1, 640 / max(width, height))
    size = (max(1, round(width * scale)), max(1, round(height * scale)))
    preview = cv2.resize(rgb, size, interpolation=cv2.INTER_AREA)
    detector.setInputSize(size)
    _, faces = detector.detect(cv2.cvtColor(preview, cv2.COLOR_RGB2BGR))
    if faces is None:
        return None
    faces = sorted(faces, key=lambda face: face[2] * face[3], reverse=True)
    face = faces[0]
    if len(faces) > 1 and faces[1][2] * faces[1][3] > 0.45 * face[2] * face[3]:
        return None
    eyes = face[4:8].reshape(2, 2) / np.array([size[0] / width, size[1] / height])
    eyes = eyes[np.argsort(eyes[:, 0])]
    delta = eyes[1] - eyes[0]
    distance = np.linalg.norm(delta)
    if distance < 32:
        return None
    midpoint = eyes.mean(axis=0)
    angle = np.degrees(np.arctan2(delta[1], delta[0]))
    transform = cv2.getRotationMatrix2D(tuple(midpoint), angle, 56 / distance)
    transform[:, 2] += np.array([72, 32]) - midpoint
    return cv2.warpAffine(gray, transform, (144, 70), flags=cv2.INTER_LINEAR,
                          borderMode=cv2.BORDER_REFLECT)


def focus_score(patch):
    if min(patch.shape) < 16:
        return 0.0
    image = patch.astype(np.float32)
    energies = []
    for sigma in (0.85, 2.4):
        smoothed = cv2.GaussianBlur(image, (0, 0), sigma)
        dx = cv2.Sobel(smoothed, cv2.CV_32F, 1, 0, scale=0.125)[4:-4, 4:-4]
        dy = cv2.Sobel(smoothed, cv2.CV_32F, 0, 1, scale=0.125)[4:-4, 4:-4]
        energies.append(float(np.sqrt(np.mean(dx * dx + dy * dy))))
    fine, coarse = energies
    return fine / coarse if coarse >= 1.2 else 0.0


def regions(images):
    shape = images[0].shape
    if any(image.shape != shape for image in images):
        return []
    # Match on blurred pixels so sharpness does not decide which areas correspond.
    smooth = [cv2.GaussianBlur(image, (0, 0), 2.5) for image in images]
    reference = smooth[len(images) // 2]
    height, width = shape
    half = min(height, width) // 18
    if half < 12:
        return []
    scale = min(1, 320 / max(width, height))
    size = (round(width * scale), round(height * scale))
    window = cv2.createHanningWindow(size, cv2.CV_32F)
    reference_small = cv2.resize(reference, size, interpolation=cv2.INTER_AREA).astype(np.float32)
    offsets = []
    for image in smooth:
        reduced = cv2.resize(image, size, interpolation=cv2.INTER_AREA).astype(np.float32)
        (dx, dy), confidence = cv2.phaseCorrelate(reference_small.copy(), reduced, window)
        offsets.append((round(dx / scale), round(dy / scale)) if confidence >= 0.22 else (0, 0))
    matches = []
    for y in np.linspace(0.17, 0.83, 5):
        for x in np.linspace(0.17, 0.83, 5):
            cy, cx = round(y * height), round(x * width)
            left, top = cx - half, cy - half
            template = reference[top:top + 2 * half, left:left + 2 * half]
            if float(template.std()) < 8:
                continue
            crops = []
            for image, blurred, (ox, oy) in zip(images, smooth, offsets):
                x0, y0 = max(0, left - half + ox), max(0, top - half + oy)
                x1, y1 = min(width, left + 3 * half + ox), min(height, top + 3 * half + oy)
                if x1 - x0 < 2 * half or y1 - y0 < 2 * half:
                    crops.append(None)
                    continue
                response = cv2.matchTemplate(blurred[y0:y1, x0:x1], template, cv2.TM_CCOEFF_NORMED)
                _, similarity, _, (dx, dy) = cv2.minMaxLoc(response)
                if similarity < 0.84:
                    crops.append(None)
                else:
                    crops.append(image[y0 + dy:y0 + dy + 2 * half, x0 + dx:x0 + dx + 2 * half])
            if sum(crop is not None for crop in crops) >= 2:
                matches.append(crops)
    return matches


def rank(crops, minimum, reason):
    if len(crops) < minimum:
        return Review(None, "Too few matching details across the stack.")
    scores = np.array([[focus_score(patch) if patch is not None else 0 for patch in region] for region in crops])
    closest = None
    for candidate, score in enumerate(scores.T):
        comparisons = []
        for other, alternative in enumerate(scores.T):
            if other == candidate:
                continue
            shared = np.flatnonzero((score > 0) & (alternative > 0))
            if len(shared) < minimum:
                continue
            ratios = score[shared] / alternative[shared]
            median = float(np.median(ratios))
            agrees = np.count_nonzero(ratios >= 1.05) * 3 >= len(ratios) * 2
            evidence = shared[np.argmin(np.abs(ratios - median))]
            comparisons.append((median, other, evidence, agrees))
        if len(comparisons) != scores.shape[1] - 1:
            continue
        weakest, runner, evidence, _ = min(comparisons)
        pair = (candidate, runner)
        details = (crops[evidence][candidate], crops[evidence][runner])
        if all(median >= 1.12 and agrees for median, _, _, agrees in comparisons):
            return Review(candidate, reason, pair, details)
        if closest is None or weakest > closest[0]:
            closest = (weakest, pair, details)
    if closest is not None:
        _, pair, details = closest
        return Review(None, "The sharpness difference is small or the details disagree.", pair, details)
    return Review(None, "Too few matching details to compare a candidate with every alternative.")


def review_stack(folder, frames, detector):
    gray_images, faces = [], []
    for name, _ in frames:
        rgb = load_frame(folder, name)
        gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
        gray_images.append(gray)
        if detector is not None:
            faces.append(eye_strip(detector, rgb, gray))
    if faces and all(face is not None for face in faces):
        reference = cv2.GaussianBlur(faces[len(faces) // 2], (0, 0), 2)
        if all(float(cv2.matchTemplate(cv2.GaussianBlur(face, (0, 0), 2), reference,
                                       cv2.TM_CCOEFF_NORMED)[0, 0]) >= 0.85 for face in faces):
            eyes = [[face[16:52, x:x + 44] for face in faces] for x in (22, 78)]
            return rank(eyes, 2, "Sharper detail around the eyes")
    return rank(regions(gray_images), 3, "Sharper matching details")


def evidence_image(crop):
    buffer = BytesIO()
    Image.fromarray(crop).save(buffer, "PNG")
    return "data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode("ascii")


def write_report(output, source, stack_results, elapsed):
    sections = []
    for number, (frames, result) in enumerate(stack_results, 1):
        evidence = ""
        if result.crops:
            labels = ("Suggested", "Closest alternative") if result.winner is not None else ("Frame A", "Frame B")
            for label, index, crop in zip(labels, result.comparison, result.crops):
                name = escape(frames[index][0])
                evidence += (f'<figure><img alt="Matching detail" src="{evidence_image(crop)}">'
                             f'<figcaption>{label} · {name}</figcaption></figure>')
        thumbnails = []
        for index, (name, preview) in enumerate(frames):
            badge = ' <strong>Suggested</strong>' if index == result.winner else ''
            thumbnails.append(f'<figure><img alt="" src="{preview}" loading="lazy">'
                              f'<figcaption>{escape(name)}{badge}</figcaption></figure>')
        reason = result.reason if result.winner is not None else "No suggestion · " + result.reason
        sections.append(f'<section><h2>Stack {number} · {len(frames)} photos</h2><p>{escape(reason)}</p>'
                        f'<div class="evidence">{evidence}</div><div class="frames">{"".join(thumbnails)}</div></section>')
    suggestions = sum(result.winner is not None for _, result in stack_results)
    output.write_text(f"""<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Ritagli sharpness prototype</title><style>
body{{font:16px system-ui;max-width:1120px;padding:0 20px;margin:36px auto;color:#222;background:#faf9f6}}
section{{border-top:1px solid #bbb;margin:32px 0}} .frames,.evidence{{display:flex;gap:12px;flex-wrap:wrap}}
figure{{width:150px;margin:0}}img{{width:100%;height:104px;object-fit:contain;object-position:left bottom}}
.evidence{{margin:0 0 16px}}.evidence figure{{width:260px}}.evidence img{{height:174px;image-rendering:pixelated}}
figcaption{{font-size:13px;overflow-wrap:anywhere}}strong{{display:inline-block;color:#165848}}
</style><h1>Sharpness suggestions</h1><p>{escape(source)} · {suggestions} suggestions across {len(stack_results)} stacks · {elapsed:.1f} s</p>
<p>Enlarged details show a matched area from two photos. When the comparison is inconclusive, the two frames are shown without a suggestion.</p>
{''.join(sections)}</html>""", encoding="utf-8")
    return suggestions


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("group_report", type=Path)
    parser.add_argument("--method", choices=("base", "large"), default="base")
    parser.add_argument("--yunet", type=Path, help="Optional local OpenCV Zoo YuNet ONNX checkpoint")
    args = parser.parse_args()
    folder = args.folder.resolve()
    repo = Path(__file__).resolve().parents[2]
    if not folder.is_dir() or folder.is_relative_to(repo):
        parser.error("Choose a photo folder outside the repository.")
    method = {"base": "DINOv3 Base", "large": "DINOv3 Large"}[args.method]
    stacks = load_stacks(args.group_report, method)
    if not stacks:
        parser.error("No stacks to review.")
    detector = cv2.FaceDetectorYN.create(str(args.yunet), "", (640, 640), score_threshold=0.9) if args.yunet else None
    started = perf_counter()
    results = []
    for number, photos in enumerate(stacks, 1):
        try:
            result = review_stack(folder, photos, detector)
        except (OSError, ValueError, cv2.error):
            result = Review(None, "Could not compare every frame in this stack.")
        results.append((photos, result))
        print(f"Stack {number}/{len(stacks)} · {result.reason}", flush=True)
    elapsed = perf_counter() - started
    output = Path(tempfile.mkdtemp(prefix="ritagli-sharpness-")) / "report.html"
    count = write_report(output, method, results, elapsed)
    print(f"{count}/{len(stacks)} stacks with a suggestion · {elapsed:.1f} s")
    print(output)


if __name__ == "__main__":
    main()
