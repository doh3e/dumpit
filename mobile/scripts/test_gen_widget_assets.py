import os
import re
import subprocess
import sys
import tempfile
import unittest

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import gen_widget_assets as g  # noqa: E402


class GenWidgetAssetsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.out = os.path.join(cls.tmp.name, "drawable-nodpi")
        cls.kt = os.path.join(cls.tmp.name, "WidgetAssetsGenerated.kt")
        g.build(cls.out, cls.kt)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def png(self, name):
        return Image.open(os.path.join(self.out, f"{name}.png")).convert("RGBA")

    def test_glyphs_cover_charset_and_are_binary(self):
        for ch in g.DGM_CHARSET:
            if ch == " ":
                continue
            img = self.png(f"w_g_{ord(ch):x}")
            self.assertEqual(img.height, 16, ch)
            for r, gg, b, a in img.getdata():
                self.assertIn(a, (0, 255), ch)
                if a == 255:
                    self.assertEqual((r, gg, b), (255, 255, 255), ch)
        self.assertEqual(self.png("w_g_30").size[1], 16)

    def test_phrases_are_galmuri_cells(self):
        self.assertEqual(len(g.PHRASES), 8)
        for name in g.PHRASES:
            img = self.png(name)
            self.assertEqual(img.height, 14, name)
            self.assertTrue(all(a in (0, 255) for *_, a in img.getdata()), name)
            self.assertIsNotNone(img.getbbox(), name)

    def test_icons_marks_art_grids(self):
        for name in ["w_i_play", "w_i_pause", "w_i_stop", "w_i_setting"] + [f"w_i_cat_{c}" for c in g.CATS]:
            self.assertEqual(self.png(name).size, (24, 24), name)
        for name in ("w_m_check", "w_m_chevron"):
            self.assertEqual(self.png(name).size, (12, 12), name)
        self.assertEqual(self.png("w_a_finish").size, (32, 32))
        colors = {(r, gg, b) for r, gg, b, a in self.png("w_i_cat_work").getdata() if a}
        self.assertIn((0x42, 0x59, 0x70), colors)
        finish = {(r, gg, b) for r, gg, b, a in self.png("w_a_finish").getdata() if a}
        self.assertIn((0xF5, 0xC8, 0x42), finish)
        play = {(r, gg, b) for r, gg, b, a in self.png("w_i_play").getdata() if a}
        self.assertEqual(play, {(255, 255, 255)})

    def test_planets_downsample_exactly(self):
        names = sorted(
            f[len("planet_"):-4] for f in os.listdir(g.SHOP) if re.fullmatch(r"planet_[a-z]+\.png", f)
        )
        self.assertEqual(len(names), 15)
        for suffix in names:
            small = self.png(f"w_planet_{suffix}")
            self.assertEqual(small.size, (32, 32))
            sheet = Image.open(os.path.join(g.SHOP, f"planet_{suffix}.png")).convert("RGBA")
            first = sheet.crop((0, 0, sheet.height, sheet.height))
            big = small.resize(first.size, Image.NEAREST)
            self.assertEqual(big.tobytes(), first.tobytes(), suffix)

    def test_pattern_tile_and_xml(self):
        xml_dir = os.path.join(os.path.dirname(self.out), "drawable")
        for skin in g.PATTERN_SKINS:
            for scheme in g.SCHEMES:
                src = Image.open(os.path.join(g.SHOP, f"pattern_{skin}_{scheme}.png")).convert("RGBA")
                tile = self.png(f"w_pattern_{skin}_{scheme}")
                self.assertEqual(
                    tile.tobytes(), src.resize((src.width * 3, src.height * 3), Image.NEAREST).tobytes()
                )
                with open(os.path.join(xml_dir, f"w_pattern_{skin}_{scheme}_tile.xml"), encoding="utf-8") as fh:
                    xml = fh.read()
                self.assertIn('android:tileMode="repeat"', xml)
                self.assertIn('android:filter="false"', xml)
                self.assertIn(f"@drawable/w_pattern_{skin}_{scheme}", xml)

    def test_kotlin_manifest_matches_outputs(self):
        with open(self.kt, encoding="utf-8") as fh:
            kt = fh.read()
        adv_block = kt[kt.index("DGM_ADVANCE"):kt.index("PHRASES")]
        adv = {
            chr(int(h, 16)): int(w) for h, w in re.findall(r"'\\u([0-9A-F]{4})' to (\d+)", adv_block)
        }
        self.assertEqual(set(adv), set(g.DGM_CHARSET))
        self.assertEqual(adv[" "], 8)
        for ch, w in adv.items():
            if ch != " ":
                self.assertEqual(self.png(f"w_g_{ord(ch):x}").width, w, ch)
        phr_block = kt[kt.index("PHRASES"):kt.index("PLANETS")]
        phr = {n: (int(w), int(h)) for n, w, h in re.findall(r'"(\w+)" to Pair\((\d+), (\d+)\)', phr_block)}
        self.assertEqual(set(phr), set(g.PHRASES))
        for n, size in phr.items():
            self.assertEqual(self.png(n).size, size, n)
        planets = set(re.findall(r'"(\w+)"', kt[kt.index("PLANETS"):]))
        on_disk = {f[len("w_planet_"):-4] for f in os.listdir(self.out) if f.startswith("w_planet_")}
        self.assertEqual(planets, on_disk)

    def test_drawable_nodpi_has_only_generated_files(self):
        self.assertEqual(set(os.listdir(g.OUT)), set(os.listdir(self.out)))

    def test_import_has_no_side_effects(self):
        with tempfile.TemporaryDirectory() as cwd:
            before = set(os.listdir(g.OUT)) if os.path.isdir(g.OUT) else None
            code = f"import sys; sys.path.insert(0, {HERE!r}); import gen_widget_assets"
            subprocess.run([sys.executable, "-c", code], cwd=cwd, check=True)
            self.assertEqual(os.listdir(cwd), [])
            after = set(os.listdir(g.OUT)) if os.path.isdir(g.OUT) else None
            self.assertEqual(before, after)


if __name__ == "__main__":
    unittest.main()
