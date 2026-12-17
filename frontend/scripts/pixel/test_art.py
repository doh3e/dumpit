import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import art
import pixelate


def cells(grid):
    return {(r, c) for r, row in enumerate(grid) for c, on in enumerate(row) if on}


def color_at(layers):
    out = {}
    for color, mask in layers:
        for cell in cells(mask):
            if cell in out:
                raise AssertionError(f"{cell} 칸에 색이 둘이다")
            out[cell] = color
    return out


ALL = {**art.DRAWINGS, **art.ARTWORKS}


class ArtTest(unittest.TestCase):
    def test_collapse_is_expand_transposed(self):
        (_, expand), = art.draw("expand")
        (_, collapse), = art.draw("collapse")
        self.assertTrue(cells(expand))
        self.assertEqual(cells(collapse), {(c, r) for r, c in cells(expand)})

    def test_tomato_has_six_or_more_colors(self):
        colors = [color for color, _ in art.draw("tomato")]
        self.assertEqual(len(colors), len(set(colors)))
        self.assertGreaterEqual(len(colors), 6)

    def test_palette_paints_brush_regions(self):
        mask = pixelate.mask_of((art.SOURCES / "pixelarticons" / "brush.svg").read_text(encoding="utf-8"))
        inner = cells(pixelate.interior(mask))
        painted = color_at(art.draw("palette"))
        bristles = {(r, c) for r, c in inner if r <= 9}
        self.assertTrue(bristles)
        self.assertEqual({painted[cell] for cell in bristles}, {"#FFFFFF"})
        self.assertEqual({painted[(r, c)] for r, c in inner if 10 <= r <= 13}, {"#B8BED0"})
        self.assertEqual({painted[(r, c)] for r, c in inner if r >= 14}, {"#C98A4A"})
        self.assertEqual({painted[(r, c)] for r, c in cells(mask) if 10 <= r <= 13}, {"#4A4F5C"})
        self.assertEqual({painted[(r, c)] for r, c in cells(mask) if not 10 <= r <= 13}, {"#5A3A1E"})
        self.assertEqual(set(painted), inner | cells(mask))

    def test_finish_is_32_grid_with_six_or_more_colors(self):
        layers = art.ARTWORKS["finish"]()
        for color, mask in layers:
            self.assertEqual(len(mask), 32, color)
            self.assertEqual({len(row) for row in mask}, {32}, color)
            self.assertTrue(cells(mask), color)
        colors = [color for color, _ in layers]
        self.assertEqual(len(colors), len(set(colors)))
        self.assertGreaterEqual(len(colors), 6)
        color_at(layers)

    def test_energy_sm_is_closed_16_grid_outline(self):
        (_, mask), = art.draw("energy-sm")
        self.assertEqual(len(mask), 16)
        self.assertEqual({len(row) for row in mask}, {16})
        self.assertTrue(cells(pixelate.interior(mask)))

    def test_energy_sm_keeps_z_overlap_of_24_grid(self):
        # 24칸 energy: 날개 가로줄 8칸, 안쪽 세로선 x13·x10(3칸 차이). 16칸은 가로줄 5칸, 세로선 3칸 차이로 Z가 겹쳐 보인다.
        (_, mask), = art.draw("energy-sm")
        self.assertEqual([c for c in range(16) if mask[6][c]], [5, 6, 9, 10, 11, 12, 13])
        self.assertEqual([c for c in range(16) if mask[9][c]], [2, 3, 4, 5, 6, 9, 10])
        self.assertTrue(all(mask[r][9] for r in range(3, 7)))
        self.assertTrue(all(mask[r][6] for r in range(9, 13)))

    def test_layers_follow_first_appearance_row_major(self):
        for name, draw in ALL.items():
            first = {}
            for color, mask in draw():
                first[color] = min(cells(mask))
            self.assertEqual(list(first.values()), sorted(first.values()), name)

    def test_drawing_is_deterministic(self):
        for name, draw in ALL.items():
            self.assertEqual(draw(), draw(), name)


if __name__ == "__main__":
    unittest.main()
