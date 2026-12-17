import re
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import gen_pixel_icons
import pixelate

RUN = re.compile(r"M(\d+) (\d+)h(\d+)v1h-(\d+)z")


def svg(body, view=24):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {view} {view}">{body}</svg>'


def cells(grid):
    return {(r, c) for r, row in enumerate(grid) for c, on in enumerate(row) if on}


def cells_of(d):
    return {(int(y), c) for x, y, w, _ in RUN.findall(d or "") for c in range(int(x), int(x) + int(w))}


def box(top, left, bottom, right):
    return {(r, c) for r in range(top, bottom + 1) for c in range(left, right + 1)}


class PixelateTest(unittest.TestCase):
    def test_closed_shape_interior_filled(self):
        mask = pixelate.mask_of(svg('<path d="M4 4h16v16H4zM5 5v14h14V5z"/>'))
        self.assertEqual(cells(mask), box(4, 4, 19, 19) - box(5, 5, 18, 18))
        self.assertEqual(cells(pixelate.interior(mask)), box(5, 5, 18, 18))

    def test_open_shape_no_outside_fill(self):
        # 왼쪽은 닫힌 상자, 오른쪽은 윗변이 빠진 상자
        mask = pixelate.mask_of(svg(
            '<path d="M2 4h8v8H2zM3 5v6h6V5z"/>'
            '<path d="M14 4h1v7h6V4h1v8h-8z"/>'
        ))
        fill = cells(pixelate.interior(mask))
        self.assertEqual(fill, box(5, 3, 10, 8))
        self.assertFalse(fill & box(4, 14, 11, 21))

    def test_runs_are_integer(self):
        for x, y, w in pixelate.runs(pixelate.mask_of(svg('<path d="M3 2h5v1H3z"/>'))):
            self.assertTrue(all(isinstance(v, int) for v in (x, y, w)))
        for key, icon in gen_pixel_icons.build_icons().items():
            n = icon["grid"]
            paths = [layer["d"] for layer in icon["layers"]] if icon["kind"] == "art" else [icon["line"], icon["fill"]]
            for d in paths:
                if d is None:
                    continue
                self.assertRegex(d, r"^(M\d+ \d+h\d+v1h-\d+z)+$", key)
                for x, y, w, back in RUN.findall(d):
                    x, y, w = int(x), int(y), int(w)
                    self.assertEqual(w, int(back), key)
                    self.assertTrue(0 <= x and x + w <= n and 0 <= y < n and w >= 1, key)

    def test_energy_sm_is_16_grid_gold_and_others_stay_24(self):
        icons = gen_pixel_icons.build_icons()
        small = icons["energy-sm"]
        self.assertEqual((small["kind"], small["grid"]), ("gold", 16))
        line, fill = cells_of(small["line"]), cells_of(small["fill"])
        self.assertTrue(line and fill)
        self.assertFalse(line & fill)
        self.assertEqual({(15 - r, 15 - c) for r, c in line}, line)
        self.assertEqual({key: icon["grid"] for key, icon in icons.items() if key != "energy-sm"},
                         {key: 24 for key in icons if key != "energy-sm"})
        web, mobile = gen_pixel_icons.render()
        for text in (web, mobile):
            self.assertIn("  'energy-sm': { kind: 'gold', grid: 16, line: 'M10 1h1v1h-1z", text)
            self.assertEqual(text.count("grid: 16"), 1)

    def test_committed_outputs_match_generator(self):
        web, mobile = gen_pixel_icons.render()
        self.assertEqual((web, mobile), gen_pixel_icons.render())
        for path, text in ((gen_pixel_icons.WEB_OUT, web), (gen_pixel_icons.MOBILE_OUT, mobile)):
            self.assertEqual(path.read_text(encoding="utf-8").replace("\r\n", "\n"), text, path.name)

    def test_clock_is_warn_two_tone(self):
        clock = gen_pixel_icons.build_icons()["clock"]
        self.assertEqual(clock["kind"], "warn")
        line, fill = cells_of(clock["line"]), cells_of(clock["fill"])
        self.assertTrue(line and fill)
        self.assertFalse(line & fill)
        self.assertFalse({(r, c) for r, c in fill if r in (0, 23) or c in (0, 23)})

    def test_calendar_art_layers_keep_source_colors(self):
        source = (gen_pixel_icons.SOURCES / "own" / "calendar.svg").read_text(encoding="utf-8")
        calendar = gen_pixel_icons.build_icons()["calendar"]
        self.assertEqual(calendar["kind"], "art")
        self.assertEqual({layer["color"] for layer in calendar["layers"]}, set(re.findall(r'fill="(#[0-9A-Fa-f]{6})"', source)))
        self.assertIn("#FDF8EE", {layer["color"] for layer in calendar["layers"]})
        painted = set().union(*(cells_of(layer["d"]) for layer in calendar["layers"]))
        self.assertEqual(painted, cells(pixelate.mask_of(source)))

    def test_cat_duotone_mixes_index_css_colors(self):
        duo = gen_pixel_icons.cat_duotone()
        self.assertEqual(list(duo), [key for key, kind, _ in gen_pixel_icons.ICONS if kind == "cat"])
        # work #5B84AE: 62% + #1A120C / 42% + #FFFFFF, 채널마다 반올림
        self.assertEqual(duo["work"], {"line": "#425970", "fill": "#BACBDD"})
        self.assertEqual(gen_pixel_icons.mix("#000000", 50, "#010101"), "#010101")

    def test_rect_elements_are_rasterized(self):
        mask = pixelate.mask_of(svg('<rect x="8" y="8" width="2" height="2"/><rect width="1" height="1"/>'))
        self.assertEqual(cells(mask), box(8, 8, 9, 9) | {(0, 0)})

    def test_unsupported_shapes_raise(self):
        for body in ('<circle cx="12" cy="12" r="4"/>', '<path transform="scale(2)" d="M0 0h1v1H0z"/>'):
            with self.assertRaises(ValueError):
                pixelate.mask_of(svg(body))

    def test_evenodd_fill_rule_raises(self):
        for body in ('<path fill-rule="evenodd" d="M0 0h4v4H0z"/>', '<path style="fill-rule:evenodd" d="M0 0h4v4H0z"/>'):
            with self.assertRaises(ValueError):
                pixelate.mask_of(svg(body))
        with self.assertRaises(ValueError):
            pixelate.mask_of('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill-rule="evenodd"><path d="M0 0h4v4H0z"/></svg>')

    def test_half_cell_grid_is_snapped_and_centered(self):
        u = 32 / 21
        aligned = svg(f'<path d="M0 0h{u * 3:.3f}v{u * 2:.3f}H0z"/>', view=32)
        n, unit, off = pixelate.snap_grid(aligned, view=32, cells=21)
        self.assertEqual((n, off), (21, 0.0))
        self.assertEqual(cells(pixelate.center(pixelate.mask_of(aligned, n, unit, off))), box(1, 1, 2, 3))

        shifted = svg(f'<path d="M{u / 2:.3f} {u / 2:.3f}h{u * 3:.3f}v{u * 2:.3f}h-{u * 3:.3f}z"/>', view=32)
        n, unit, off = pixelate.snap_grid(shifted, view=32, cells=21)
        self.assertEqual(n, 20)
        self.assertEqual(cells(pixelate.center(pixelate.mask_of(shifted, n, unit, off))), box(2, 2, 3, 4))


if __name__ == "__main__":
    unittest.main()
