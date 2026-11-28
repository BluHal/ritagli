import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from PIL import Image, ImageDraw

WORKER = Path(__file__).resolve().parents[2] / "src-tauri" / "src" / "photo_stack_worker.py"


class PhotoStackWorkerTest(unittest.TestCase):
    def test_groups_a_fractional_burst_but_keeps_later_or_undated_copies_individual(self):
        with tempfile.TemporaryDirectory() as directory:
            image = Image.new("RGB", (384, 256), "#804555")
            draw = ImageDraw.Draw(image)
            draw.rectangle((140, 0, 240, 250), fill="#546878")
            draw.ellipse((190, 40, 350, 200), fill="#acd397")

            batch = []
            for index, (timestamp, fraction) in enumerate([
                ("2026:11:23 08:05:57", "920"),
                ("2026:11:23 08:05:58", "025"),
                ("2026:11:23 08:05:58", "230"),
                ("2026:11:23 13:30:00", "572"),
                (None, None),
                ("invalid", "280"),
            ]):
                path = Path(directory) / f"frame-{index}.jpg"
                exif = Image.Exif()
                exif[271] = "Fixture camera maker"
                exif[272] = "Fixture camera body"
                if timestamp:
                    exif[36867] = timestamp
                    exif[37521] = fraction
                image.save(path, exif=exif)
                batch.append({"id": str(index), "path": str(path)})

            result = subprocess.run(
                [sys.executable, str(WORKER)],
                input=json.dumps(list(reversed(batch))),
                capture_output=True,
                text=True,
                check=True,
                timeout=90,
            )
            self.assertEqual(json.loads(result.stdout), [["0", "1", "2"]])


    def test_splits_an_unreadable_frame_and_a_nearby_different_scene(self):
        with tempfile.TemporaryDirectory() as directory:
            first = Image.new("RGB", (384, 256), "#804555")
            first_draw = ImageDraw.Draw(first)
            first_draw.rectangle((140, 0, 240, 250), fill="#546878")
            first_draw.ellipse((190, 40, 350, 200), fill="#acd397")
            second = Image.new("RGB", (384, 256), "#f1ddd1")
            second_draw = ImageDraw.Draw(second)
            for x in range(5, 384, 16):
                second_draw.line((x, 0, 384 - x, 256), fill="#442838", width=4)

            batch = []
            for index, image in enumerate([first, first, first, first, first, second, second]):
                path = Path(directory) / f"frame-{index}.jpg"
                exif = Image.Exif()
                exif[271] = "Fixture camera maker"
                exif[272] = "Fixture camera body"
                exif[36867] = "2026:11:23 08:05:57"
                exif[37521] = str(index * 100).zfill(3)
                image.save(path, exif=exif)
                if index == 2:
                    # Preserve the JPEG header and EXIF while cutting the scan data.
                    encoded = path.read_bytes()
                    scan = encoded.index(b"\xff\xda")
                    path.write_bytes(encoded[:scan + 20])
                batch.append({"id": str(index), "path": str(path)})

            result = subprocess.run(
                [sys.executable, str(WORKER)],
                input=json.dumps(batch),
                capture_output=True,
                text=True,
                check=True,
                timeout=90,
            )
            self.assertEqual(json.loads(result.stdout), [["0", "1"], ["3", "4"], ["5", "6"]])


    def test_keeps_a_continuous_burst_while_the_camera_pans(self):
        with tempfile.TemporaryDirectory() as directory:
            scene = Image.new("RGB", (700, 256), "#8cc2ce")
            draw = ImageDraw.Draw(scene)
            draw.polygon([(0, 180), (125, 80), (250, 165), (530, 30), (700, 125), (700, 255), (0, 255)], fill="#456857")
            draw.rectangle((0, 190, 700, 255), fill="#86823d")
            draw.rectangle((20, 140, 145, 226), fill="#ecd1ab")
            draw.polygon([(10, 142), (85, 98), (154, 142)], fill="#782528")
            draw.rectangle((579, 80, 640, 243), fill="#c0aea2")
            for x in range(165, 550, 70):
                draw.ellipse((x, 155, x + 55, 210), fill="#273e51")

            batch = []
            for index in range(19):
                left = index * 16
                path = Path(directory) / f"burst-{index:02}.jpg"
                exif = Image.Exif()
                exif[271] = "Fixture camera maker"
                exif[272] = "Fixture camera body"
                exif[36867] = f"2026:11:23 08:05:{10 + index // 10}"
                exif[37521] = str(index % 10)
                scene.crop((left, 0, left + 384, 256)).save(path, exif=exif)
                batch.append({"id": str(index), "path": str(path)})

            result = subprocess.run(
                [sys.executable, str(WORKER)],
                input=json.dumps(batch),
                capture_output=True,
                text=True,
                check=True,
                timeout=90,
            )
            self.assertEqual(json.loads(result.stdout), [[photo["id"] for photo in batch]])


if __name__ == "__main__":
    unittest.main()
