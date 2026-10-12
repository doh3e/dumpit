import hashlib
import json
import re
import tempfile
import unittest
from pathlib import Path

from PIL import Image

import upscale_sprites


PETS = Path(__file__).resolve().parents[1] / "assets" / "shop" / "pets"
GALLERY = json.loads((PETS / "gallery.json").read_text(encoding="utf-8"))


class PetFrameTests(unittest.TestCase):
    def build(self, image, cell, frames, box):
        builder = getattr(upscale_sprites, "build_pet_frames", None)
        self.assertTrue(callable(builder), "표시용 프레임 생성 함수가 필요합니다")
        return builder(image, cell, frames, box)

    def test_rgba_pixels_are_repeated_without_blending_and_keep_frame_order(self):
        image = Image.new("RGBA", (6, 3))
        colors = [(255, 0, 0, 255), (0, 255, 0, 128), (0, 0, 255, 64), (7, 8, 9, 0)]
        image.putpixel((1, 1), colors[0])
        image.putpixel((2, 1), colors[1])
        image.putpixel((4, 1), colors[2])
        image.putpixel((5, 1), colors[3])
        frames = self.build(image, 3, 2, (1, 1, 3, 2))
        self.assertEqual(len(frames), 2)
        for index, frame in enumerate(frames):
            self.assertEqual(frame.mode, "RGBA")
            self.assertEqual(frame.size, (384, 192))
            expected_row = [colors[index * 2]] * 192 + [colors[index * 2 + 1]] * 192
            self.assertEqual(list(frame.getdata()), expected_row * 192)

    def test_all_28_sheets_cover_display_sizes_without_clipping_or_large_textures(self):
        count = 0
        for pet in GALLERY:
            for action in ("idle", "action"):
                spec = pet[action]
                with self.subTest(pet=pet["id"], action=action):
                    path = PETS / spec["file"]
                    self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), spec["sha256"])
                    with Image.open(path) as original:
                        image = original.convert("RGBA")
                    frames = self.build(image, spec["cell"], spec["frames"], spec["box"])
                    self.assertEqual(len(frames), spec["frames"])
                    left, top, right, bottom = spec["box"]
                    width, height = right - left, bottom - top
                    for index, frame in enumerate(frames):
                        crop = image.crop((index * spec["cell"] + left, top,
                                           index * spec["cell"] + right, bottom))
                        scale = frame.width // width
                        self.assertEqual(frame.size, (width * scale, height * scale))
                        self.assertLess(max(frame.size), 1024)
                        self.assertGreaterEqual(max(frame.size), 384)
                        self.assertLess(max(width, height) * (scale - 1), 384)
                        self.assertEqual(set(frame.getdata()), set(crop.getdata()))
                        # 모든 RGBA 블록을 검사해 귀·꼬리·마지막 프레임도 보존한다.
                        for y in range(height):
                            expected = []
                            for x in range(width):
                                expected.extend([crop.getpixel((x, y))] * scale)
                            for row in range(y * scale, (y + 1) * scale):
                                self.assertEqual(list(frame.crop((0, row, frame.width, row + 1)).getdata()), expected)
                        for size in (44, 48, 96):
                            logical_scale = min(size / width, size / height)
                            if logical_scale >= 1:
                                logical_scale = int(logical_scale)
                            for dpr in (1, 1.25, 1.5, 2, 2.625, 3, 4):
                                self.assertGreaterEqual(frame.width, width * logical_scale * dpr)
                                self.assertGreaterEqual(frame.height, height * logical_scale * dpr)
                    count += len(frames)
        self.assertEqual(count, 179)

    def test_generation_is_deterministic_and_preserves_originals(self):
        generator = getattr(upscale_sprites, "generate_pet_assets", None)
        self.assertTrue(callable(generator), "에셋과 정적 require 레지스트리를 함께 생성해야 합니다")
        originals = {path.name: path.read_bytes() for path in PETS.iterdir() if path.is_file()}
        with tempfile.TemporaryDirectory() as directory:
            rendered = Path(directory) / "rendered"
            registry = Path(directory) / "petFrames.ts"
            generator(PETS, rendered, registry)
            first = {path.relative_to(rendered): path.read_bytes() for path in rendered.rglob("*.png")}
            first_registry = registry.read_bytes()
            self.assertEqual(len(first), 179)
            generator(PETS, rendered, registry)
            self.assertEqual(first, {path.relative_to(rendered): path.read_bytes() for path in rendered.rglob("*.png")})
            self.assertEqual(first_registry, registry.read_bytes())
            references = re.findall(r"require\('\.\./\.\./assets/shop/pets/rendered/([^']+)'\)", registry.read_text(encoding="utf-8"))
            expected_references = []
            for pet in GALLERY:
                for action in ("idle", "action"):
                    spec = pet[action]
                    left, top, right, bottom = spec["box"]
                    with Image.open(PETS / spec["file"]) as original:
                        original = original.convert("RGBA")
                    for index in range(spec["frames"]):
                        filename = f"{Path(spec['file']).stem}/{index:02}.png"
                        expected_references.append(filename)
                        crop = original.crop((index * spec["cell"] + left, top,
                                               index * spec["cell"] + right, bottom))
                        with Image.open(rendered / filename) as frame:
                            self.assertEqual(frame.resize(crop.size, Image.NEAREST).tobytes(), crop.tobytes())
            self.assertEqual(references, expected_references)
        self.assertEqual(originals, {path.name: path.read_bytes() for path in PETS.iterdir() if path.is_file()})


if __name__ == "__main__":
    unittest.main()
