"""덤핏 도트 출시 그래픽 — 런처 아이콘·스플래시·스토어 그래픽·웹 OG 이미지·웹 파비콘·데스크톱 아이콘을 만든다.

실행: python -I mobile/scripts/gen_store_assets.py
검사: python -I mobile/scripts/test_gen_store_assets.py

원본
- mobile/assets/launcher/launcher-grid.txt: 런처 그림 54×54칸(1칸 = 2dp). 글자 하나가 한 칸이고 키는 PALETTE다.
- mobile/assets/launcher/planet-16-grid.txt·planet-24-grid.txt: 같은 그림을 16·24px용으로 다시 그린 16×16·24×24칸.
  32px 이상 아이콘은 런처 격자의 가운데 32칸(그림 30×22)을 그대로 키운다.
- frontend/public/brand/dumpit-planet-logo-pixel.svg: 행성 로고 112×84칸(gen_pixel_logo.py 생성물).

래스터는 칸당 정수 px 최근접 확대로만 만든다. 정수배가 안 맞는 크기는 작은 쪽 정수배로 그리고 가운데에 둔다.
mobile/assets/android-res/는 android/app/src/main/res/와 같은 구조이고, plugins/withPixelResources.js가
prebuild 마지막에 그대로 덮어쓴다(Expo는 원본 PNG 하나를 밀도별로 리샘플링해 칸 경계가 번진다).
"""
import io
import re
import struct
from dataclasses import dataclass
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

MOBILE = Path(__file__).resolve().parents[1]
REPO = MOBILE.parent
LAUNCHER = MOBILE / "assets" / "launcher"
GRID_SRC = LAUNCHER / "launcher-grid.txt"
SMALL_GRIDS = {16: LAUNCHER / "planet-16-grid.txt", 24: LAUNCHER / "planet-24-grid.txt"}
PUBLIC = REPO / "frontend" / "public"
DESKTOP_ICONS = REPO / "desktop" / "assets" / "icons"
ANDROID_RES = MOBILE / "assets" / "android-res"
IMAGES = MOBILE / "assets" / "images"
STORE = MOBILE / "docs" / "store" / "assets"
OG_OUT = REPO / "frontend" / "public" / "og-image.png"
LOGO_SVG = REPO / "frontend" / "public" / "brand" / "dumpit-planet-logo-pixel.svg"
FONT = MOBILE / "assets" / "fonts" / "Galmuri11-Bold.ttf"

NIGHT = "#1F1B2E"
MONO = "#000000"
PALETTE = {
    "O": "#BB0A03",  # 테두리
    "h": "#F8B98C",  # 빛
    "l": "#F28A5A",
    "m": "#E8573A",  # 몸
    "d": "#C23A26",
    "k": "#9E2A1C",
    "r": "#CF3B21",  # 고리 그림자
    "c": "#FEEAA7",  # 고리
    "a": "#E9A23B",
    "y": "#E9B44C",
    "w": "#FFF8DC",
}

N = 54
SAFE_RADIUS = 16.5  # 적응형 안전 영역 66dp
VISIBLE_CELLS = 36  # 적응형 보이는 영역 72dp
DENSITIES = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}
LEGACY_DP = 48
SPLASH_CANVAS_DP = 288
# app.config.ts의 splash imageWidth(196) = 로고 112칸 × SPLASH_DP_PER_CELL. 둘을 함께 바꾼다.
# Android 12+는 288dp 캔버스의 가운데 지름 192dp 원 밖을 가린다. 로고 전체가 들어가는 상한은 약 1.77dp다.
# 밀도별 칸당 px는 이 값 × 배율의 정수 내림(1·2·3·5·7px)이다.
SPLASH_DP_PER_CELL = 1.75
SPLASH_MASK_DP = 192

# Galmuri11의 PIL 격자는 12px(11px 글리프 + 1px 행간)이다. 11로 주면 글리프가 뭉개진다.
FONT_PX = 12
BANNER_LOGO_SCALE = 4
BANNER_HEAD = "#FFF8DC"
BANNER_SUB = "#E9A23B"
STAR_CORE = "#E9B44C"
STAR_ARM = "#FEEAA7"
BANNER_TEXT = (("생각을 쏟아내면,", 80, 4, BANNER_HEAD), ("AI가 정리해드려요", 144, 4, BANNER_HEAD),
               ("그냥 다 쏟아내세요!", 224, 3, BANNER_SUB))
BANNER_TEXT_GAP = 40
# 별은 로고 4px 격자에 맞춘 1칸 점과 3×3칸 십자 반짝이다.
FEATURE = {
    "size": (1024, 500),
    "logo": (62, 82),
    "stars": [(22, 34, "#E9B44C"), (250, 30, "#FEEAA7"), (470, 58, "#F8B98C"), (930, 42, "#FEEAA7"),
              (990, 110, "#FEEAA7"), (606, 438, "#FEEAA7"), (846, 462, "#E9B44C"), (26, 446, "#FEEAA7"),
              (318, 462, "#FEEAA7"), (982, 370, "#FEEAA7"), (506, 442, "#FEEAA7"), (770, 26, "#F8B98C"),
              (138, 26, "#F8B98C"), (42, 250, "#FEEAA7")],
    "sparkles": [(898, 434), (558, 74)],
}
OG = {
    "size": (1200, 630),
    "logo": (150, 147),
    "stars": [(26, 43, "#E9B44C"), (290, 35, "#FEEAA7"), (550, 71, "#F8B98C"), (1090, 51, "#FEEAA7"),
              (1158, 139, "#FEEAA7"), (710, 551, "#FEEAA7"), (990, 579, "#E9B44C"), (30, 559, "#FEEAA7"),
              (370, 579, "#FEEAA7"), (1150, 463, "#FEEAA7"), (590, 555, "#FEEAA7"), (902, 31, "#F8B98C"),
              (162, 31, "#F8B98C"), (46, 315, "#FEEAA7")],
    "sparkles": [(1050, 547), (654, 91)],
}
# 스토어 아이콘 장식 S3(2026-12-11 사용자 결정): 54칸 격자 위 디더링 후광과 도트 별. 런처 아이콘에는 넣지 않는다.
STORE_HALO_INNER = "#2B2540"
STORE_HALO_OUTER = "#262036"
STORE_HALO_RADII = (13.5, 16, 20.5)  # 안쪽 단색 끝, 안→바깥 디더 끝, 바깥→밤 디더 끝(칸)
BAYER4 = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]
STORE_DOTS = [(19, 9, "#FEEAA7"), (34, 10, "#F8B98C"), (44, 14, "#FEEAA7"), (9, 24, "#E9B44C"),
              (10, 36, "#FEEAA7"), (18, 43, "#F8B98C"), (31, 44, "#FEEAA7"), (45, 31, "#E9B44C")]
STORE_SPARKLES = [(12, 13), (41, 41)]
# 웹 파비콘·데스크톱 아이콘(2026-12-11 사용자 결정: 투명 바탕, apple-touch-icon만 밤).
# 아이콘 px → (격자 칸 수, 칸당 px). 32칸은 런처 격자 가운데 32칸이다.
ICON_FRAMES = {16: (16, 1), 24: (24, 1), 32: (32, 1), 48: (24, 2), 64: (32, 2), 128: (32, 4), 256: (32, 8)}
APPLE_TOUCH_CELLS = 36  # 180px = 36칸 × 5
RUN = re.compile(r"M(\d+) (\d+)h(\d+)v1h-(\d+)z")


def rgba(color, alpha=255):
    return int(color[1:3], 16), int(color[3:5], 16), int(color[5:7], 16), alpha


def adaptive_px(scale):
    return int(2 * scale)


def legacy_px(scale):
    return int(LEGACY_DP * scale) // VISIBLE_CELLS


def splash_px(scale):
    return int(SPLASH_DP_PER_CELL * scale)


def load_grid(path=GRID_SRC, n=N):
    rows = [line for line in path.read_text(encoding="utf-8").splitlines() if line]
    assert len(rows) == n and all(len(row) == n for row in rows), path
    unknown = {ch for row in rows for ch in row} - set(PALETTE) - {"."}
    assert not unknown, unknown
    return [[PALETTE.get(ch) for ch in row] for row in rows]


def mono_grid(grid):
    """실루엣. 칠한 칸 사이에 낀 테두리 칸은 비워 고리와 행성이 갈라져 보이게 한다."""
    out = [[None] * N for _ in range(N)]
    for y in range(N):
        for x in range(N):
            if grid[y][x] is None:
                continue
            if grid[y][x] == PALETTE["O"]:
                around = [grid[yy][xx] if 0 <= xx < N and 0 <= yy < N else None
                          for xx, yy in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1))]
                if None not in around:
                    continue
            out[y][x] = MONO
    return out


def cells_outside_safe_zone(grid):
    """칸의 가장 먼 모서리까지 재서 66dp 원 밖으로 나간 칸."""
    c = N / 2
    bad = []
    for y in range(N):
        for x in range(N):
            if grid[y][x] is None:
                continue
            dx = max(abs(x - c), abs(x + 1 - c))
            dy = max(abs(y - c), abs(y + 1 - c))
            if (dx * dx + dy * dy) ** 0.5 > SAFE_RADIUS:
                bad.append((x, y))
    return bad


def parse_logo(path=LOGO_SVG):
    text = path.read_text(encoding="utf-8")
    w, h = map(int, re.search(r'viewBox="0 0 (\d+) (\d+)"', text).groups())
    grid = [[None] * w for _ in range(h)]
    for color, d in re.findall(r'<path fill="(#[0-9A-F]{6})" d="([^"]+)"/>', text):
        assert RUN.sub("", d) == "", d[:40]
        for x, y, run, back in RUN.findall(d):
            x, y, run = int(x), int(y), int(run)
            assert run == int(back)
            for xx in range(x, x + run):
                assert grid[y][xx] is None, (xx, y)
                grid[y][xx] = color
    return grid


def svg_of(grid, bg=None):
    """칸 = 1단위, 색마다 path 하나, 가로로 이어진 칸은 한 사각형으로 묶는다."""
    h, w = len(grid), len(grid[0])
    runs = {}
    for y in range(h):
        x = 0
        while x < w:
            color = grid[y][x]
            if color is None:
                x += 1
                continue
            start = x
            while x < w and grid[y][x] == color:
                x += 1
            runs.setdefault(color, []).append(f"M{start} {y}h{x - start}v1h-{x - start}z")
    parts = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" '
             'shape-rendering="crispEdges">']
    if bg:
        parts.append(f'<path fill="{bg}" d="M0 0h{w}v{h}h-{w}z"/>')
    parts += [f'<path fill="{color}" d="{"".join(r)}"/>' for color, r in runs.items()]
    parts.append("</svg>\n")
    return "".join(parts)


def render(grid, scale, bg=None):
    h, w = len(grid), len(grid[0])
    img = Image.new("RGBA", (w, h), rgba(bg) if bg else (0, 0, 0, 0))
    px = img.load()
    for y, row in enumerate(grid):
        for x, color in enumerate(row):
            if color:
                px[x, y] = rgba(color)
    return img.resize((w * scale, h * scale), Image.NEAREST)


def solid(size, color):
    return Image.new("RGB", (size, size), rgba(color)[:3])


def legacy_icon(fg, scale, round_icon):
    """API 26 미만용 48dp 아이콘. 보이는 72dp(36칸)를 48dp에 담는 칸당 px의 정수 내림으로 그린다."""
    size = int(LEGACY_DP * scale)
    k = legacy_px(scale)
    off = (size - N * k) // 2
    assert (size - N * k) % 2 == 0, scale
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    img.paste(render(fg, k, bg=NIGHT), (off, off))
    if not round_icon:
        return img.convert("RGB")
    # 원 테두리도 칸 단위로 계단지게 자른다. 칸 중심이 원 안이면 남긴다.
    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    r = size / 2
    for j in range(N):
        for i in range(N):
            cx, cy = (i + 0.5 - N / 2) * k, (j + 0.5 - N / 2) * k
            if cx * cx + cy * cy <= r * r:
                x0, y0 = off + i * k, off + j * k
                draw.rectangle([x0, y0, x0 + k - 1, y0 + k - 1], fill=255)
    img.putalpha(mask)
    return img


def store_decor():
    """스토어 아이콘 배경 칸(None = 밤색). 가운데에서 멀어질수록 Bayer 4×4로 밤색에 섞이는 후광 위에 별을 얹는다."""
    r0, r1, r2 = STORE_HALO_RADII
    c = N / 2
    out = [[None] * N for _ in range(N)]
    for y in range(N):
        for x in range(N):
            r = ((x + 0.5 - c) ** 2 + (y + 0.5 - c) ** 2) ** 0.5
            t = BAYER4[y % 4][x % 4] / 16
            if r < r0:
                out[y][x] = STORE_HALO_INNER
            elif r < r1:
                out[y][x] = STORE_HALO_OUTER if (r - r0) / (r1 - r0) > t else STORE_HALO_INNER
            elif r < r2:
                out[y][x] = None if (r - r1) / (r2 - r1) > t else STORE_HALO_OUTER
    for x, y, color in STORE_DOTS:
        out[y][x] = color
    for x, y in STORE_SPARKLES:
        out[y][x] = STAR_CORE
        for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            out[y + dy][x + dx] = STAR_ARM
    return out


def layered(base, top):
    return [[t or b for b, t in zip(base_row, top_row)] for base_row, top_row in zip(base, top)]


def framed_icon(fg, px, cells, border):
    """가운데 cells칸을 칸당 px로 그리고 둘레 border px를 밤색으로 채운 정사각 아이콘."""
    c0 = (N - cells) // 2
    art = render(fg, px, bg=NIGHT).crop((c0 * px, c0 * px, (c0 + cells) * px, (c0 + cells) * px))
    img = solid(cells * px + 2 * border, NIGHT)
    img.paste(art.convert("RGB"), (border, border))
    return img


def splash_logo(logo, scale):
    canvas = int(SPLASH_CANVAS_DP * scale)
    art = render(logo, splash_px(scale))
    assert (canvas - art.width) % 2 == 0 and (canvas - art.height) % 2 == 0, scale
    img = Image.new("RGBA", (canvas, canvas), (0, 0, 0, 0))
    img.paste(art, ((canvas - art.width) // 2, (canvas - art.height) // 2))
    return img


def center(grid, cells):
    """런처 격자의 가운데 cells칸. 그림이 잘리면 실패한다."""
    c0 = (N - cells) // 2
    assert all(grid[y][x] is None for y in range(N) for x in range(N)
               if not (c0 <= x < c0 + cells and c0 <= y < c0 + cells)), cells
    return [row[c0:c0 + cells] for row in grid[c0:c0 + cells]]


def icon_grids(fg):
    """격자 칸 수 → 아이콘 격자."""
    return {16: load_grid(SMALL_GRIDS[16], 16), 24: load_grid(SMALL_GRIDS[24], 24), 32: center(fg, 32)}


def icon_frames(fg):
    grids = icon_grids(fg)
    return {size: render(grids[cells], px) for size, (cells, px) in ICON_FRAMES.items()}


@dataclass(frozen=True)
class Ico:
    """.ico 한 파일의 크기별 그림(리샘플링 없이 그대로 담는다).

    bmp=True는 지금까지 데스크톱 릴리스에 써 온 아이콘과 같은 형식(32비트 BMP 프레임 + 1비트 AND 마스크)이다.
    electron-builder 경로에 새 형식을 들이지 않으려고 데스크톱은 BMP, 웹은 작은 PNG 프레임을 쓴다.
    """
    frames: tuple
    bmp: bool


def ico_bytes(ico):
    blobs = []
    for img in ico.frames:
        img = img.convert("RGBA")
        w, h = img.size
        if not ico.bmp:
            buf = io.BytesIO()
            img.save(buf, "PNG", optimize=True)
            blobs.append(buf.getvalue())
            continue
        px = img.load()
        stride = (w + 31) // 32 * 4
        color, mask = bytearray(), bytearray()
        for y in range(h - 1, -1, -1):
            bits = bytearray(stride)
            for x in range(w):
                r, g, b, a = px[x, y]
                color += bytes((b, g, r, a))
                if a == 0:
                    bits[x // 8] |= 0x80 >> (x % 8)
            mask += bits
        header = struct.pack("<IiiHHIIiiII", 40, w, 2 * h, 1, 32, 0, len(color) + len(mask), 0, 0, 0, 0)
        blobs.append(header + bytes(color) + bytes(mask))
    out = bytearray(struct.pack("<HHH", 0, 1, len(blobs)))
    offset = len(out) + 16 * len(blobs)
    for img, blob in zip(ico.frames, blobs):
        w, h = img.size
        out += struct.pack("<BBBBHHII", w % 256, h % 256, 0, 0, 1, 32, len(blob), offset)
        offset += len(blob)
    return bytes(out) + b"".join(blobs)


_font = None


def pixel_text(text, scale, color):
    """갈무리11을 원래 격자(12px)에 안티앨리어싱 없이 찍은 뒤 정수배 최근접 확대한다."""
    global _font
    if _font is None:
        _font = ImageFont.truetype(str(FONT), FONT_PX)
    box = _font.getbbox(text)
    mask = Image.new("1", (box[2] + 1, 16), 0)
    draw = ImageDraw.Draw(mask)
    draw.fontmode = "1"
    draw.text((0, 0), text, font=_font, fill=1)
    mask = mask.crop((0, box[1], box[2], box[3]))
    out = Image.new("RGBA", mask.size, (0, 0, 0, 0))
    out.paste(Image.new("RGBA", mask.size, rgba(color)), (0, 0), mask.convert("L"))
    return out.resize((mask.width * scale, mask.height * scale), Image.NEAREST)


def banner_layout(spec, logo):
    """로고·글줄의 (x, y, 칸당 px, 이미지)."""
    lx, ly = spec["logo"]
    art = render(logo, BANNER_LOGO_SCALE)
    tx = lx + art.width + BANNER_TEXT_GAP
    items = [(lx, ly, BANNER_LOGO_SCALE, art)]
    items += [(tx, ly + dy, scale, pixel_text(text, scale, color)) for text, dy, scale, color in BANNER_TEXT]
    return items


def banner(spec, logo):
    img = Image.new("RGBA", spec["size"], rgba(NIGHT))
    draw = ImageDraw.Draw(img)
    u = BANNER_LOGO_SCALE
    for x, y, color in spec["stars"]:
        draw.rectangle([x, y, x + u - 1, y + u - 1], fill=rgba(color))
    for cx, cy in spec["sparkles"]:
        for dx, dy in ((0, 0), (-u, 0), (u, 0), (0, -u), (0, u)):
            color = STAR_CORE if (dx, dy) == (0, 0) else STAR_ARM
            draw.rectangle([cx + dx, cy + dy, cx + dx + u - 1, cy + dy + u - 1], fill=rgba(color))
    for x, y, _scale, art in banner_layout(spec, logo):
        img.paste(art, (x, y), art)
    return img.convert("RGB")


def build():
    """{출력 경로: 내용}. 내용은 PIL 이미지 또는 SVG 문자열이다."""
    fg = load_grid()
    mono = mono_grid(fg)
    logo = parse_logo()
    out = {
        LAUNCHER / "launcher-foreground.svg": svg_of(fg),
        LAUNCHER / "launcher-monochrome.svg": svg_of(mono),
        LAUNCHER / "launcher-background.svg": svg_of([[None] * N for _ in range(N)], bg=NIGHT),
    }
    for name, scale in DENSITIES.items():
        k = adaptive_px(scale)
        mipmap = ANDROID_RES / f"mipmap-{name}"
        out[mipmap / "ic_launcher_foreground.png"] = render(fg, k)
        out[mipmap / "ic_launcher_background.png"] = solid(N * k, NIGHT)
        out[mipmap / "ic_launcher_monochrome.png"] = render(mono, k)
        out[mipmap / "ic_launcher.png"] = legacy_icon(fg, scale, round_icon=False)
        out[mipmap / "ic_launcher_round.png"] = legacy_icon(fg, scale, round_icon=True)
        out[ANDROID_RES / f"drawable-{name}" / "splashscreen_logo.png"] = splash_logo(logo, scale)

    # app.config.ts가 가리키는 Expo 생성용 원본. 같은 그림의 최대 해상도다.
    top = adaptive_px(DENSITIES["xxxhdpi"])
    out[IMAGES / "android-icon-foreground.png"] = render(fg, top)
    out[IMAGES / "android-icon-background.png"] = solid(N * top, NIGHT)
    out[IMAGES / "android-icon-monochrome.png"] = render(mono, top)
    out[IMAGES / "icon.png"] = framed_icon(fg, 24, 42, 8)
    out[IMAGES / "favicon.png"] = framed_icon(fg, 2, 32, 0)
    out[IMAGES / "splash-icon.png"] = render(logo, splash_px(DENSITIES["xxxhdpi"]))

    out[STORE / "icon-512.png"] = framed_icon(layered(store_decor(), fg), 12, 42, 4)
    out[STORE / "feature-graphic.png"] = banner(FEATURE, logo)
    out[OG_OUT] = banner(OG, logo)

    grids = icon_grids(fg)
    out[LAUNCHER / "planet-16.svg"] = svg_of(grids[16])
    out[LAUNCHER / "planet-24.svg"] = svg_of(grids[24])
    frames = icon_frames(fg)
    for size in (16, 32, 48):
        out[PUBLIC / f"favicon-{size}x{size}.png"] = frames[size]
    out[PUBLIC / "favicon.png"] = frames[32]
    out[PUBLIC / "favicon.ico"] = Ico(tuple(frames[s] for s in (16, 32, 48)), bmp=False)
    out[PUBLIC / "apple-touch-icon.png"] = render(center(fg, APPLE_TOUCH_CELLS), 5, bg=NIGHT)
    out[DESKTOP_ICONS / "app.ico"] = Ico(tuple(frames.values()), bmp=True)
    # app-32·48·128.ico는 저장소 안에서 쓰는 곳이 없다. 이름 크기 한 장만 담는다.
    for size in (32, 48, 128):
        out[DESKTOP_ICONS / f"app-{size}.ico"] = Ico((frames[size],), bmp=True)
    out[DESKTOP_ICONS / "tray.ico"] = Ico(tuple(frames[s] for s in (16, 24, 32)), bmp=True)
    return out


def write(outputs):
    for path, content in outputs.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        if isinstance(content, str):
            path.write_text(content, encoding="utf-8", newline="\n")
            info = ""
        elif isinstance(content, Ico):
            path.write_bytes(ico_bytes(content))
            info = [f.width for f in content.frames]
        else:
            if content.mode == "RGBA" and content.getextrema()[3][0] == 255:
                content = content.convert("RGB")
            content.save(path, optimize=True)
            info = content.size
        print(path.relative_to(REPO).as_posix(), info)


if __name__ == "__main__":
    write(build())
