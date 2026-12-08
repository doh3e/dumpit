"""손으로 그린 도트 글자 로고(Dumpit!)와 행성 로고를 웹·모바일 공용 데이터와 public SVG로 만든다.

실행: python -I frontend/scripts/pixel/gen_pixel_logo.py
"""
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
WEB_OUT = ROOT / "frontend" / "src" / "assets" / "pixel" / "logo.generated.js"
MOBILE_OUT = ROOT / "mobile" / "src" / "assets" / "pixel" / "logo.generated.ts"
BRAND_DIR = ROOT / "frontend" / "public" / "brand"
SVG_OUT = {"text": BRAND_DIR / "dumpit-logo-pixel.svg", "planet": BRAND_DIR / "dumpit-planet-logo-pixel.svg"}
HEADER = "// 생성 파일 — frontend/scripts/pixel/gen_pixel_logo.py로만 수정"

# 글자 칸 높이 18행: 0~13행은 대문자 높이, 14~17행은 내림 획(p)이다.
GLYPH_ROWS = 18
GLYPHS = {
    "D": ["##########..",
          "###########.",
          "###.....####",
          "###......###",
          "###......###",
          "###......###",
          "###......###",
          "###......###",
          "###......###",
          "###......###",
          "###......###",
          "###.....####",
          "###########.",
          "##########.."],
    "u": ["###....###",
          "###....###",
          "###....###",
          "###....###",
          "###....###",
          "###....###",
          "###....###",
          "###...####",
          "##########",
          ".#########"],
    "m": ["############..",
          "##############",
          "###..###...###",
          "###..###...###",
          "###..###...###",
          "###..###...###",
          "###..###...###",
          "###..###...###",
          "###..###...###",
          "###..###...###"],
    "p": ["#########.",
          "##########",
          "###....###",
          "###....###",
          "###....###",
          "###....###",
          "###....###",
          "###...####",
          "##########",
          "#########.",
          "###.......",
          "###.......",
          "###.......",
          "###......."],
    "i": ["###", "###", "###", "...", "###", "###", "###", "###", "###", "###", "###", "###", "###", "###"],
    "t": [".###....", ".###....", ".###....", "########", "########", ".###....", ".###....", ".###....",
          ".###....", ".###....", ".###....", ".####...", "..######", "...#####"],
    "!": ["####", "####", "####", "####", "####", "####", "####", ".##.", ".##.", "....", "....", "####",
          "####", "####"],
}
GLYPH_TOP = {"D": 0, "u": 4, "m": 4, "p": 4, "i": 0, "t": 0, "!": 0}

WORD = "Dumpit!"
RISE = 1
SHEAR_EVERY = 3
GAP = 2
OUTLINE = 1
EXTRUDE = 2

# 키 순서가 그리는 순서다(뒤 층이 위). 아래로 민 그림자 → 테두리 → 채움 → 윗변 하이라이트.
TEXT_COLORS = {"ext": "#CF3B21", "line": "#BB0A03", "fill": "#FEEAA7", "hl": "#FFF8DC"}

PLANET_W, PLANET_H = 112, 84
CX, CY, RADIUS = 56, 40, 27
LIGHT_X, LIGHT_Y = CX - 12, CY - 14
RING_TILT_DEG = -4.5
PLANET_COLORS = {
    "p0": "#9E2A1C", "p1": "#C23A26", "p2": "#E8573A", "p3": "#F28A5A", "p4": "#F8B98C",
    "r0": "#BB0A03", "r1": "#E9A23B", "r2": "#FEEAA7", "s": "#FEEAA7", "sg": "#E9B44C",
}
BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]
STARS = [(14, 14, True), (98, 12, True), (102, 64, False), (10, 58, False), (88, 76, False), (24, 76, True),
         (60, 6, False)]


def grid(w, h, value=False):
    return [[value] * w for _ in range(h)]


def crop(mask):
    ys = [y for y, row in enumerate(mask) if any(row)]
    xs = [x for x in range(len(mask[0])) if any(row[x] for row in mask)]
    return [row[min(xs):max(xs) + 1] for row in mask[min(ys):max(ys) + 1]]


def wordmark():
    """글자마다 RISE칸씩 올라가고, 위쪽 행일수록 SHEAR_EVERY행마다 1칸씩 오른쪽으로 민 기울임 글자."""
    mask = grid(sum(len(GLYPHS[c][0]) + GAP for c in WORD) + 40, GLYPH_ROWS + RISE * len(WORD) + 8)
    left = 2
    for k, c in enumerate(WORD):
        glyph = GLYPHS[c]
        top = GLYPH_TOP[c] + RISE * (len(WORD) - 1 - k) + 2
        for r, row in enumerate(glyph):
            shift = (GLYPH_ROWS - 1 - (GLYPH_TOP[c] + r)) // SHEAR_EVERY
            for col, ch in enumerate(row):
                if ch == "#":
                    mask[top + r][left + col + shift] = True
        left += len(glyph[0]) + GAP
    return crop(mask)


def dilate(mask, k):
    h, w = len(mask), len(mask[0])
    out = grid(w, h)
    for y in range(h):
        for x in range(w):
            if mask[y][x]:
                for yy in range(max(0, y - k), min(h, y + k + 1)):
                    for xx in range(max(0, x - k), min(w, x + k + 1)):
                        out[yy][xx] = True
    return out


def text_masks():
    glyphs = wordmark()
    pad = OUTLINE + EXTRUDE + 1
    w, h = len(glyphs[0]) + 2 * pad, len(glyphs) + 2 * pad
    fill = grid(w, h)
    for y, row in enumerate(glyphs):
        for x, on in enumerate(row):
            fill[y + pad][x + pad] = on
    line = dilate(fill, OUTLINE)
    ext = grid(w, h)
    for y in range(h):
        for x in range(w):
            if line[y][x]:
                for k in range(1, EXTRUDE + 1):
                    if y + k < h:
                        ext[y + k][x] = True
    hl = [[fill[y][x] and y > 0 and not fill[y - 1][x] for x in range(w)] for y in range(h)]
    return {"ext": ext, "line": line, "fill": fill, "hl": hl}, w, h


def label_layers(labels, colors):
    """칸마다 붙은 이름별로 행 단위 런을 모은다. 층 순서는 이름이 처음 나온 순서다."""
    by = {}
    for y, row in enumerate(labels):
        x = 0
        while x < len(row):
            label = row[x]
            if label is None:
                x += 1
                continue
            start = x
            while x < len(row) and row[x] == label:
                x += 1
            by.setdefault(label, []).append(f"M{start} {y}h{x - start}v1h-{x - start}z")
    return [{"color": colors[label], "d": "".join(runs)} for label, runs in by.items()]


def text_logo():
    masks, w, h = text_masks()
    layers = []
    for key, color in TEXT_COLORS.items():
        labels = [[key if on else None for on in row] for row in masks[key]]
        layers += label_layers(labels, {key: color})
    return {"w": w, "h": h, "layers": layers}


def planet_logo():
    tilt = math.radians(RING_TILT_DEG)
    cos_t, sin_t = math.cos(tilt), math.sin(tilt)

    def ring_uv(x, y):
        dx, dy = x + 0.5 - CX, y + 0.5 - CY
        return dx * cos_t + dy * sin_t, -dx * sin_t + dy * cos_t

    def in_ring(x, y, rx, ry):
        u, v = ring_uv(x, y)
        return (u / rx) ** 2 + (v / ry) ** 2 <= 1.0

    def ring_label(x, y):
        if not in_ring(x, y, 50, 11.5) or in_ring(x, y, 41.5, 9):
            return "r0"
        return "r1" if in_ring(x, y, 46, 10.2) and not in_ring(x, y, 44, 9.6) else "r2"

    def planet_label(x, y):
        d = math.hypot(x + 0.5 - LIGHT_X, y + 0.5 - LIGHT_Y) / (RADIUS * 1.9)
        t = d * 16 + BAYER[y % 4][x % 4] / 16 * 2.4
        return ["p4", "p3", "p2", "p1", "p0"][min(4, max(0, int(t / 3.6)))]

    px = grid(PLANET_W, PLANET_H, None)

    def paint_ring(front):
        for y in range(PLANET_H):
            for x in range(PLANET_W):
                if in_ring(x, y, 52, 13) and not in_ring(x, y, 40, 8) and (ring_uv(x, y)[1] >= 0) == front:
                    px[y][x] = ring_label(x, y)

    paint_ring(front=False)
    for y in range(PLANET_H):
        for x in range(PLANET_W):
            d = math.hypot(x + 0.5 - CX, y + 0.5 - CY)
            if d <= RADIUS:
                px[y][x] = "r0" if d > RADIUS - 1 else planet_label(x, y)
    paint_ring(front=True)

    for sx, sy, big in STARS:
        near = [(0, -1), (0, 1), (-1, 0), (1, 0)]
        far = [(0, -2), (0, 2), (-2, 0), (2, 0)]
        for dx, dy in [(0, 0)] + (near + far if big else near):
            x, y = sx + dx, sy + dy
            if 0 <= x < PLANET_W and 0 <= y < PLANET_H and px[y][x] is None:
                px[y][x] = "sg" if (dx, dy) == (0, 0) else "s"

    masks, w, h = text_masks()
    ox, oy = (PLANET_W - w) // 2 + 1, CY - h // 2 + 6
    for key in TEXT_COLORS:
        for y in range(h):
            for x in range(w):
                if masks[key][y][x] and 0 <= oy + y < PLANET_H and 0 <= ox + x < PLANET_W:
                    px[oy + y][ox + x] = "L_" + key

    colors = dict(PLANET_COLORS, **{"L_" + key: color for key, color in TEXT_COLORS.items()})
    return {"w": PLANET_W, "h": PLANET_H, "layers": label_layers(px, colors)}


def build_logos():
    return {"text": text_logo(), "planet": planet_logo()}


def svg_of(logo):
    paths = "".join(f'<path fill="{layer["color"]}" d="{layer["d"]}"/>' for layer in logo["layers"])
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {logo["w"]} {logo["h"]}" '
            f'shape-rendering="crispEdges">{paths}</svg>')


def js_object(logos):
    lines = ["{"]
    for name, logo in logos.items():
        lines += [f"  {name}: {{", f"    w: {logo['w']},", f"    h: {logo['h']},", "    layers: ["]
        lines += [f"      {{ color: '{layer['color']}', d: '{layer['d']}' }}," for layer in logo["layers"]]
        lines += ["    ],", "  },"]
    lines.append("}")
    return "\n".join(lines)


def render():
    logos = build_logos()
    body = js_object(logos)
    web = f"{HEADER}\nexport const LOGOS = {body}\n"
    mobile = (
        f"{HEADER}\n"
        "// layers는 그리는 순서다(뒤 층이 위). color는 테마와 무관한 고정값이다.\n"
        "export type PixelLogoLayer = { color: string; d: string }\n"
        "export type PixelLogoData = { w: number; h: number; layers: PixelLogoLayer[] }\n\n"
        f"export const LOGOS = {body} satisfies Record<string, PixelLogoData>\n\n"
        "export type PixelLogoVariant = keyof typeof LOGOS\n"
    )
    outputs = {WEB_OUT: web, MOBILE_OUT: mobile}
    outputs.update({SVG_OUT[name]: svg_of(logo) for name, logo in logos.items()})
    return outputs


def main():
    for path, text in render().items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8", newline="\n")
        print(path.relative_to(ROOT).as_posix())


if __name__ == "__main__":
    main()
