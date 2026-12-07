import unittest
from pathlib import Path

from PIL import Image

import upscale_sprites


class UpscaleTests(unittest.TestCase):
    def test_nearest_neighbour_repeats_pixels_without_blending(self):
        image = Image.new("RGBA", (2, 1))
        image.putpixel((0, 0), (255, 0, 0, 255))
        image.putpixel((1, 0), (0, 255, 0, 128))
        out = upscale_sprites.upscale(image, 3)
        self.assertEqual(out.size, (6, 3))
        self.assertEqual(set(out.getdata()), {(255, 0, 0, 255), (0, 255, 0, 128)})

    def test_station_assets_are_no_longer_generated(self):
        self.assertNotIn("station_", upscale_sprites.SPRITE_PREFIXES)
        self.assertEqual(sorted(upscale_sprites.SPRITE_PREFIXES), ["planet_", "sticker_"])


if __name__ == "__main__":
    unittest.main()
