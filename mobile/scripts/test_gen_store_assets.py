import struct
import sys
import unittest
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent))
import gen_store_assets as g  # noqa: E402


def max_band_diff(a, b):
    bands = [ImageChops.difference(x, y) for x, y in zip(a.split(), b.split())]
    out = bands[0]
    for band in bands[1:]:
        out = ImageChops.lighter(out, band)
    return out


def off_lattice(img, k, origin, box=None, skip=None):
    """색이 바뀌는 자리가 칸 경계(origin + n·k)가 아닌 곳의 범위. 없으면 None."""
    img = img.convert("RGBA")
    ox, oy = origin
    if box:
        img = img.crop(box)
        ox, oy = ox - box[0], oy - box[1]
    w, h = img.size
    found = []
    for axis in (0, 1):
        if axis == 0:
            d = max_band_diff(img.crop((0, 0, w - 1, h)), img.crop((1, 0, w, h)))
            o, n = ox, w - 1
        else:
            d = max_band_diff(img.crop((0, 0, w, h - 1)), img.crop((0, 1, w, h)))
            o, n = oy, h - 1
        draw = ImageDraw.Draw(d)
        for i in range(n):
            if (i + 1 - o) % k == 0:
                draw.line([(i, 0), (i, h)] if axis == 0 else [(0, i), (w, i)], fill=0)
        if skip:
            sx0, sy0, sx1, sy1 = (v - (box[i % 2] if box else 0) for i, v in enumerate(skip))
            draw.rectangle([sx0 - 1, sy0 - 1, sx1, sy1], fill=0)
        found.append(d.getbbox())
    return None if found == [None, None] else found


def png(path):
    with Image.open(path) as img:
        img.load()
        return img


def ico_frames(path):
    """디스크의 .ico를 Pillow로 크기별로 되읽는다(작은 것부터)."""
    with Image.open(path) as ico:
        sizes = sorted(ico.info["sizes"])
        out = []
        for size in sizes:
            ico.size = size
            out.append(ico.convert("RGBA"))
        return out


class StoreAssetsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.outputs = g.build()
        cls.grid = g.load_grid()

    def test_launcher_art_inside_safe_zone(self):
        self.assertEqual(g.cells_outside_safe_zone(self.grid), [])
        for name, scale in g.DENSITIES.items():
            img = png(g.ANDROID_RES / f"mipmap-{name}" / "ic_launcher_foreground.png").convert("RGBA")
            r = 33 * scale
            c = img.width / 2
            alpha = img.getchannel("A").load()
            for y in range(img.height):
                for x in range(img.width):
                    if alpha[x, y]:
                        dx = max(abs(x - c), abs(x + 1 - c))
                        dy = max(abs(y - c), abs(y + 1 - c))
                        self.assertLessEqual((dx * dx + dy * dy) ** 0.5, r + 1e-9, (name, x, y))

    def test_committed_files_match_generator(self):
        for path, content in self.outputs.items():
            with self.subTest(path=path.relative_to(g.REPO).as_posix()):
                if isinstance(content, str):
                    self.assertEqual(path.read_text(encoding="utf-8"), content)
                elif isinstance(content, g.Ico):
                    self.assertEqual(path.read_bytes(), g.ico_bytes(content))
                else:
                    disk = png(path)
                    self.assertEqual(disk.size, content.size)
                    self.assertEqual(disk.convert("RGBA").tobytes(), content.convert("RGBA").tobytes())

    def test_sizes(self):
        res = g.ANDROID_RES
        for name, scale in g.DENSITIES.items():
            for layer in ("foreground", "background", "monochrome"):
                self.assertEqual(png(res / f"mipmap-{name}" / f"ic_launcher_{layer}.png").size, (108 * scale,) * 2)
            for legacy in ("ic_launcher", "ic_launcher_round"):
                self.assertEqual(png(res / f"mipmap-{name}" / f"{legacy}.png").size, (48 * scale,) * 2)
            self.assertEqual(png(res / f"drawable-{name}" / "splashscreen_logo.png").size, (288 * scale,) * 2)
        self.assertEqual(png(g.STORE / "icon-512.png").size, (512, 512))
        self.assertEqual(png(g.STORE / "feature-graphic.png").size, (1024, 500))
        self.assertEqual(png(g.OG_OUT).size, (1200, 630))
        self.assertEqual(png(g.IMAGES / "icon.png").size, (1024, 1024))
        self.assertEqual(png(g.IMAGES / "splash-icon.png").size, (112 * 7, 84 * 7))
        for size in (16, 32, 48):
            self.assertEqual(png(g.PUBLIC / f"favicon-{size}x{size}.png").size, (size, size))
        self.assertEqual(png(g.PUBLIC / "favicon.png").size, (32, 32))
        self.assertEqual(png(g.PUBLIC / "apple-touch-icon.png").size, (180, 180))
        icos = {g.PUBLIC / "favicon.ico": [16, 32, 48], g.DESKTOP_ICONS / "app.ico": [16, 24, 32, 48, 64, 128, 256],
                g.DESKTOP_ICONS / "app-32.ico": [32], g.DESKTOP_ICONS / "app-48.ico": [48],
                g.DESKTOP_ICONS / "app-128.ico": [128], g.DESKTOP_ICONS / "tray.ico": [16, 24, 32]}
        for path, sizes in icos.items():
            self.assertEqual([f.size for f in ico_frames(path)], [(s, s) for s in sizes], path.name)
        for size, (cells, px) in g.ICON_FRAMES.items():
            self.assertEqual(cells * px, size)

    def test_splash_logo_inside_android12_mask(self):
        self.assertEqual([g.splash_px(s) for s in g.DENSITIES.values()], [1, 2, 3, 5, 7])
        for name, scale in g.DENSITIES.items():
            img = png(g.ANDROID_RES / f"drawable-{name}" / "splashscreen_logo.png")
            r = g.SPLASH_MASK_DP * scale / 2
            c = img.width / 2
            alpha = img.getchannel("A").load()
            for y in range(img.height):
                for x in range(img.width):
                    if alpha[x, y]:
                        dx = max(abs(x - c), abs(x + 1 - c))
                        dy = max(abs(y - c), abs(y + 1 - c))
                        self.assertLessEqual((dx * dx + dy * dy) ** 0.5, r, (name, x, y))

    def test_colour_changes_only_on_cell_boundaries(self):
        cases = []
        for name, scale in g.DENSITIES.items():
            mip = g.ANDROID_RES / f"mipmap-{name}"
            k = g.adaptive_px(scale)
            cases += [(mip / f"ic_launcher_{layer}.png", k, (0, 0)) for layer in ("foreground", "background", "monochrome")]
            lk = g.legacy_px(scale)
            off = (int(48 * scale) - g.N * lk) // 2
            cases += [(mip / f"{n}.png", lk, (off, off)) for n in ("ic_launcher", "ic_launcher_round")]
            canvas = int(288 * scale)
            sk = g.splash_px(scale)
            cases.append((g.ANDROID_RES / f"drawable-{name}" / "splashscreen_logo.png", sk,
                          ((canvas - 112 * sk) // 2, (canvas - 84 * sk) // 2)))
        cases += [
            (g.IMAGES / "android-icon-foreground.png", 8, (0, 0)),
            (g.IMAGES / "android-icon-monochrome.png", 8, (0, 0)),
            (g.IMAGES / "splash-icon.png", g.splash_px(4), (0, 0)),
            (g.IMAGES / "icon.png", 24, (8, 8)),
            (g.IMAGES / "favicon.png", 2, (0, 0)),
            (g.STORE / "icon-512.png", 12, (4, 4)),
            (g.PUBLIC / "favicon-48x48.png", 2, (0, 0)),
            (g.PUBLIC / "apple-touch-icon.png", 5, (0, 0)),
        ]
        for path, k, origin in cases:
            with self.subTest(path=path.name, parent=path.parent.name):
                self.assertIsNone(off_lattice(png(path), k, origin))
        for path in (g.PUBLIC / "favicon.ico", *sorted(g.DESKTOP_ICONS.glob("*.ico"))):
            for frame in ico_frames(path):
                with self.subTest(path=path.name, size=frame.width):
                    self.assertIsNone(off_lattice(frame, g.ICON_FRAMES[frame.width][1], (0, 0)))

    def test_icon_files_hold_generator_frames_unresampled(self):
        frames = g.icon_frames(self.grid)
        for path, content in self.outputs.items():
            if isinstance(content, g.Ico):
                with self.subTest(path=path.name):
                    disk = ico_frames(path)
                    self.assertEqual(len(disk), len(content.frames))
                    for got, want in zip(disk, sorted(content.frames, key=lambda f: f.width)):
                        self.assertEqual(got.tobytes(), want.tobytes())
                        self.assertEqual(want.tobytes(), frames[want.width].tobytes())

    def test_icon_grids(self):
        grids = g.icon_grids(self.grid)
        launcher_cells = sum(c is not None for row in self.grid for c in row)
        self.assertEqual(sum(c is not None for row in grids[32] for c in row), launcher_cells)
        self.assertEqual(sum(c is not None for row in g.center(self.grid, g.APPLE_TOUCH_CELLS) for c in row),
                         launcher_cells)
        for cells in (16, 24):
            used = {c for row in grids[cells] for c in row} - {None}
            self.assertTrue(used <= set(g.PALETTE.values()), cells)

    def test_bmp_ico_layout(self):
        """데스크톱 .ico 프레임: 32비트 BITMAPINFOHEADER, 높이 2배, 4바이트 정렬 AND 마스크(투명 칸 = 1)."""
        for path in sorted(g.DESKTOP_ICONS.glob("*.ico")):
            data = path.read_bytes()
            self.assertEqual(struct.unpack("<HHH", data[:6])[:2], (0, 1))
            count = struct.unpack("<H", data[4:6])[0]
            for i, frame in enumerate(ico_frames(path)):
                w, h, _, _, planes, bpp, size, off = struct.unpack("<BBBBHHII", data[6 + 16 * i:22 + 16 * i])
                with self.subTest(path=path.name, size=frame.width):
                    self.assertEqual((w or 256, h or 256, planes, bpp), (frame.width, frame.height, 1, 32))
                    hdr = struct.unpack("<IiiHH", data[off:off + 16])
                    self.assertEqual(hdr, (40, frame.width, 2 * frame.height, 1, 32))
                    stride = (frame.width + 31) // 32 * 4
                    self.assertEqual(size, 40 + frame.width * frame.height * 4 + stride * frame.height)
                    mask = data[off + 40 + frame.width * frame.height * 4:off + size]
                    alpha = frame.getchannel("A").load()
                    for y in range(frame.height):
                        row = mask[(frame.height - 1 - y) * stride:(frame.height - y) * stride]
                        for x in range(frame.width):
                            self.assertEqual(bool(row[x // 8] & (0x80 >> (x % 8))), alpha[x, y] == 0, (x, y))
            self.assertEqual(count, len(ico_frames(path)))

    def test_banners_keep_integer_grids(self):
        logo = g.parse_logo()
        for path, spec in ((g.STORE / "feature-graphic.png", g.FEATURE), (g.OG_OUT, g.OG)):
            img = png(path).convert("RGB")
            items = g.banner_layout(spec, logo)
            lx, ly, unit, logo_art = items[0]
            sx, sy, sub_unit, sub_art = items[-1]
            sub_box = (sx, sy, sx + sub_art.width, sy + sub_art.height)
            with self.subTest(path=path.name):
                self.assertTrue(all(scale == unit for _, _, scale, _ in items[:-1]))
                self.assertTrue(all((x - lx) % unit == 0 and (y - ly) % unit == 0 for x, y, _, _ in items))
                self.assertTrue(all((x - lx) % unit == 0 and (y - ly) % unit == 0 for x, y, _ in spec["stars"]))
                self.assertIsNone(off_lattice(img, unit, (lx, ly), skip=sub_box))
                self.assertIsNone(off_lattice(img, sub_unit, (sx, sy), box=sub_box))
                region = img.crop((lx, ly, lx + logo_art.width, ly + logo_art.height)).convert("RGBA")
                expected = region.copy()
                expected.alpha_composite(logo_art)
                self.assertEqual(region.tobytes(), expected.tobytes())

    def test_store_icon_decor_keeps_planet_and_play_mask(self):
        decor = g.store_decor()
        lo, hi, corner = 6, 48, 0.2 * 512 / 12  # 가운데 42칸 창, Play 둥근 모서리 20%
        stars = [(x, y) for y in range(g.N) for x in range(g.N)
                 if decor[y][x] not in (None, g.STORE_HALO_INNER, g.STORE_HALO_OUTER)]
        self.assertEqual(len(stars), len(g.STORE_DOTS) + 5 * len(g.STORE_SPARKLES))
        for x, y in stars:
            for cx, cy in ((x, y), (x + 1, y), (x, y + 1), (x + 1, y + 1)):
                ax = min(max(cx, lo + corner), hi - corner)
                ay = min(max(cy, lo + corner), hi - corner)
                self.assertLessEqual((cx - ax) ** 2 + (cy - ay) ** 2, corner ** 2, (x, y))
            near = [self.grid[yy][xx] for yy in range(y - 2, y + 3) for xx in range(x - 2, x + 3)]
            self.assertTrue(all(c is None for c in near), (x, y))
        store = png(g.STORE / "icon-512.png").convert("RGB")
        plain = g.framed_icon(self.grid, 12, 42, 4)
        for y in range(g.N):
            for x in range(g.N):
                if self.grid[y][x]:
                    p = (4 + (x - 6) * 12, 4 + (y - 6) * 12)
                    self.assertEqual(store.getpixel(p), plain.getpixel(p), (x, y))
        launcher = png(g.IMAGES / "android-icon-foreground.png").convert("RGBA")
        self.assertEqual(launcher.tobytes(), g.render(self.grid, 8).tobytes())

    def test_lattice_check_catches_resampling(self):
        sharp = g.render(self.grid, 3)
        self.assertIsNone(off_lattice(sharp, 3, (0, 0)))
        self.assertIsNotNone(off_lattice(sharp, 3, (1, 0)))
        blurred = sharp.resize((108, 108), Image.LANCZOS)
        self.assertIsNotNone(off_lattice(blurred, 2, (0, 0)))

    def test_alpha_is_binary(self):
        for path, content in self.outputs.items():
            images = content.frames if isinstance(content, g.Ico) else () if isinstance(content, str) else (content,)
            for img in images:
                if img.mode == "RGBA":
                    with self.subTest(path=path.name, size=img.width):
                        self.assertTrue(set(img.getchannel("A").getdata()) <= {0, 255})


if __name__ == "__main__":
    unittest.main()
