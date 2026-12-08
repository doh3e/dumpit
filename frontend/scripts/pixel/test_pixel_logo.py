import hashlib
import re
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import gen_pixel_logo

RUN = re.compile(r"M(\d+) (\d+)h(\d+)v1h-(\d+)z")

# 확정 시안 docs/superpowers/research/2026-12-pixel-redesign/assets/logo_pixel/의
# dumpit_logo_pixel.svg·dumpit_planet_logo_pixel.svg(로컬 전용) 파일 sha256이다.
# 로고 그림을 일부러 바꿀 때만 새 값으로 갱신한다.
REFERENCE_SHA256 = {
    "text": "1b89bacea45e6e8423f9fb5809ff1198c197ec046b94f0939c297057a709787b",
    "planet": "d6c44f0738bed7fdb0a98014794fc32dee3c0c73c8268b5679300172d5d0245b",
}


class PixelLogoTest(unittest.TestCase):
    def test_svg_matches_approved_reference(self):
        logos = gen_pixel_logo.build_logos()
        self.assertEqual(list(logos), ["text", "planet"])
        for variant, logo in logos.items():
            svg = gen_pixel_logo.svg_of(logo).encode("utf-8")
            self.assertEqual(hashlib.sha256(svg).hexdigest(), REFERENCE_SHA256[variant], variant)

    def test_logo_sizes(self):
        logos = gen_pixel_logo.build_logos()
        self.assertEqual((logos["text"]["w"], logos["text"]["h"]), (85, 29))
        self.assertEqual((logos["planet"]["w"], logos["planet"]["h"]), (112, 84))

    def test_text_logo_layers_are_shadow_line_fill_highlight(self):
        colors = [layer["color"] for layer in gen_pixel_logo.build_logos()["text"]["layers"]]
        self.assertEqual(colors, ["#CF3B21", "#BB0A03", "#FEEAA7", "#FFF8DC"])

    def test_ring_tilt(self):
        self.assertEqual(gen_pixel_logo.RING_TILT_DEG, -4.5)

    def test_runs_are_integer_and_inside(self):
        for variant, logo in gen_pixel_logo.build_logos().items():
            for layer in logo["layers"]:
                self.assertRegex(layer["color"], r"^#[0-9A-F]{6}$", variant)
                self.assertRegex(layer["d"], r"^(M\d+ \d+h\d+v1h-\d+z)+$", variant)
                for x, y, w, back in RUN.findall(layer["d"]):
                    x, y, w = int(x), int(y), int(w)
                    self.assertEqual(w, int(back), variant)
                    self.assertTrue(w >= 1 and x + w <= logo["w"] and y < logo["h"], variant)

    def test_committed_outputs_match_generator(self):
        outputs = gen_pixel_logo.render()
        self.assertEqual(outputs, gen_pixel_logo.render())
        for path, text in outputs.items():
            self.assertEqual(path.read_text(encoding="utf-8").replace("\r\n", "\n"), text, path.name)


if __name__ == "__main__":
    unittest.main()
