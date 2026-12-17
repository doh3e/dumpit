"""도트 아이콘 원본 SVG·art.py 그림에서 웹·모바일 공용 경로 데이터(PIXEL_ICONS·PIXEL_ART)를 만든다.

실행: python -I frontend/scripts/pixel/gen_pixel_icons.py
"""
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import art
import pixelate

ROOT = HERE.parents[2]
SOURCES = HERE / "sources"
WEB_OUT = ROOT / "frontend" / "src" / "assets" / "pixel" / "icons.generated.js"
MOBILE_OUT = ROOT / "mobile" / "src" / "assets" / "pixel" / "icons.generated.ts"
INDEX_CSS = ROOT / "frontend" / "src" / "index.css"
HEADER = "// 생성 파일 — frontend/scripts/pixel/gen_pixel_icons.py로만 수정"

# 웹 PixelIcon.jsx의 color-mix(in srgb, cat 62%, #1A120C)·(cat 42%, #FFFFFF)와 같아야 한다.
CAT_LINE_MIX = (62, "#1A120C")
CAT_FILL_MIX = (42, "#FFFFFF")

# 목록 순서가 출력 순서다. cat 8개는 frontend/src/constants/categories.js의 icon 순서와 같아야 한다.
# kind 자리의 (선색, 채움색)은 테마와 무관한 고정색이며 art 두 층 [선, 채움]으로 낸다.
# 원본이 "art:이름"이면 art.py가 직접 그린 그림이다.
# 칸 수가 24가 아닌 그림(energy-sm 16칸)은 항목에 grid를 붙인다. PixelIcon은 크기를 그 칸 수의 배수로만 받는다.
ICONS = [
    ("work", "cat", "hackernoon/regular/briefcase.svg"),
    ("study", "cat", "hackernoon/regular/book-bookmark.svg"),
    ("appointment", "cat", "hackernoon/regular/comments.svg"),
    ("chore", "cat", "hackernoon/regular/broom.svg"),
    ("routine", "cat", "hackernoon/regular/refresh.svg"),
    ("health", "cat", "hackernoon/regular/heart.svg"),
    ("hobby", "cat", "hackernoon/regular/music.svg"),
    ("other", "cat", "hackernoon/regular/grid.svg"),
    ("energy", "gold", "hackernoon/regular/bolt.svg"),
    ("energy-sm", "gold", "art:energy-sm"),
    ("clock", "warn", "hackernoon/regular/clock.svg"),
    ("setting", "mono", "hackernoon/solid/cog-solid.svg"),
    ("plus", "mono", "hackernoon/solid/plus-solid.svg"),
    ("edit", "mono", "hackernoon/regular/edit.svg"),
    ("dump", "mono", "hackernoon/regular/face-thinking.svg"),
    ("play", "mono", "hackernoon/solid/play-solid.svg"),
    ("pause", "mono", "hackernoon/solid/pause-solid.svg"),
    ("stop", "mono", "own/stop.svg"),
    ("calendar", "art", "own/calendar.svg"),
    ("home", "mono", "hackernoon/regular/home.svg"),
    ("idea", "mono", "hackernoon/regular/lightbulb.svg"),
    ("user", "mono", "hackernoon/regular/user.svg"),
    ("coin", "gold", "streamline/coin.svg"),
    ("laptop", "mono", "pixelarticons/laptop.svg"),
    ("android", "mono", "pixelarticons/android.svg"),
    ("pin", ("#8E2A1F", "#E5675A"), "hackernoon/regular/thumbtack.svg"),
    ("sparkle", "gold", "hackernoon/regular/sparkles.svg"),
    ("moon", ("#6E5208", "#F3D36B"), "pixelarticons/moon.svg"),
    ("party", ("#7A3A12", "#F29B54"), "pixelarticons/party-popper.svg"),
    ("scissors", ("#6A7F95", "#D9E2EA"), "pixelarticons/scissors.svg"),
    ("bulb", ("#7A4A0A", "#FBE38E"), "hackernoon/regular/lightbulb.svg"),
    ("chat", ("#2F4A66", "#D6E6F5"), "hackernoon/regular/comment-dots.svg"),
    ("clipboard", ("#5A3A1E", "#E8C99A"), "hackernoon/regular/clipboard.svg"),
    ("menu", "mono", "hackernoon/regular/bars.svg"),
    ("download", "mono", "pixelarticons/download.svg"),
    ("sprout", ("#3E5F2E", "#8FC46A"), "hackernoon/regular/seedlings.svg"),
    ("target", ("#9E2F24", "#F6C7BF"), "pixelarticons/target.svg"),
    ("megaphone", ("#8E2A1F", "#E97C5A"), "hackernoon/regular/bullhorn.svg"),
    ("sun", ("#A0520F", "#F7B733"), "pixelarticons/sun.svg"),
    ("phone", ("#2E3A48", "#A9C0D3"), "pixelarticons/smartphone.svg"),
    ("eye", ("#2F4A66", "#FFFFFF"), "pixelarticons/eye.svg"),
    ("palette", "art", "art:palette"),
    ("tomato", "art", "art:tomato"),
    ("expand", "mono", "art:expand"),
    ("collapse", "mono", "art:collapse"),
]

STREAMLINE_CELLS = 21


def load_layers(src):
    if src.startswith("art:"):
        return art.draw(src[4:])
    return pixelate.color_layers((SOURCES / src).read_text(encoding="utf-8"))


def load_mask(src):
    if src.startswith("art:"):
        masks = [mask for _, mask in art.draw(src[4:])]
        n = len(masks[0])
        return [[any(mask[r][c] for mask in masks) for c in range(n)] for r in range(n)]
    text = (SOURCES / src).read_text(encoding="utf-8")
    if src.startswith("streamline/"):
        view = float(re.search(r'viewBox="0 0 ([\d.]+) \1"', text).group(1))
        n, unit, off = pixelate.snap_grid(text, view, STREAMLINE_CELLS)
        return pixelate.center(pixelate.mask_of(text, n, unit, off))
    return pixelate.mask_of(text)


def build_icons():
    icons = {}
    for key, kind, src in ICONS:
        if kind == "art":
            source = load_layers(src)
            layers = [{"d": pixelate.path_d(mask), "color": color} for color, mask in source]
            icons[key] = {"kind": kind, "grid": len(source[0][1]), "layers": layers}
            continue
        mask = load_mask(src)
        if isinstance(kind, tuple):
            line, fill = kind
            layers = [(line, mask), (fill, pixelate.interior(mask))]
            icons[key] = {"kind": "art", "grid": len(mask), "layers": [{"d": pixelate.path_d(m), "color": c} for c, m in layers]}
            continue
        fill = None if kind == "mono" else pixelate.path_d(pixelate.interior(mask)) or None
        icons[key] = {"kind": kind, "grid": len(mask), "line": pixelate.path_d(mask), "fill": fill}
    return icons


def build_art():
    out = {}
    for key, draw in art.ARTWORKS.items():
        layers = draw()
        out[key] = {
            "grid": len(layers[0][1]),
            "layers": [{"d": pixelate.path_d(mask), "color": color} for color, mask in layers],
        }
    return out


def mix(base, percent, other):
    """CSS color-mix(in srgb, base percent%, other)를 채널별 반올림한 hex."""
    pairs = zip(bytes.fromhex(base[1:]), bytes.fromhex(other[1:]))
    return "#" + "".join(f"{(a * percent + b * (100 - percent) + 50) // 100:02X}" for a, b in pairs)


def cat_duotone():
    css = INDEX_CSS.read_text(encoding="utf-8")
    duo = {}
    for key, kind, _ in ICONS:
        if kind != "cat":
            continue
        found = re.search(rf"\.cat-{key}\s*\{{\s*--cat:\s*(#[0-9A-Fa-f]{{6}})\s*;", css)
        if not found:
            raise ValueError(f"index.css에 .cat-{key}의 --cat 색이 없다")
        base = found.group(1).upper()
        duo[key] = {"line": mix(base, *CAT_LINE_MIX), "fill": mix(base, *CAT_FILL_MIX)}
    return duo


def layers_text(layers):
    return ", ".join(f"{{ d: '{layer['d']}', color: '{layer['color']}' }}" for layer in layers)


def entry(key, icon):
    name = key if key.isidentifier() else f"'{key}'"
    grid = "" if icon["grid"] == pixelate.GRID else f"grid: {icon['grid']}, "
    if icon["kind"] == "art":
        return f"  {name}: {{ kind: 'art', {grid}layers: [{layers_text(icon['layers'])}] }},"
    fill = "null" if icon["fill"] is None else f"'{icon['fill']}'"
    return f"  {name}: {{ kind: '{icon['kind']}', {grid}line: '{icon['line']}', fill: {fill} }},"


def render():
    icons = "{\n" + "\n".join(entry(key, icon) for key, icon in build_icons().items()) + "\n}"
    duo = "{\n" + "\n".join(
        f"  {key}: {{ line: '{pair['line']}', fill: '{pair['fill']}' }}," for key, pair in cat_duotone().items()
    ) + "\n}"
    arts = "{\n" + "\n".join(
        f"  {key}: {{ grid: {item['grid']}, layers: [{layers_text(item['layers'])}] }},"
        for key, item in build_art().items()
    ) + "\n}"
    web = (
        f"{HEADER}\nexport const PIXEL_GRID = {pixelate.GRID}\n\nexport const PIXEL_ICONS = {icons}\n\n"
        f"export const CAT_DUOTONE = {duo}\n\n"
        f"export const PIXEL_ART = {arts}\n"
    )
    mobile = (
        f"{HEADER}\n"
        "export type PixelIconKind = 'cat' | 'gold' | 'warn' | 'mono' | 'art'\n"
        "// art는 원본 색을 그대로 쓰는 그림이다. layers는 그리는 순서이고 color는 테마와 무관하다.\n"
        "export type PixelArtLayer = { d: string; color: string }\n"
        "// grid가 없으면 PIXEL_GRID칸이다. 있으면 viewBox와 크기 배수를 그 칸 수로 맞춰야 칸이 번지지 않는다.\n"
        "export type PixelIconData =\n"
        "  | { kind: Exclude<PixelIconKind, 'art'>; grid?: number; line: string; fill: string | null }\n"
        "  | { kind: 'art'; grid?: number; layers: PixelArtLayer[] }\n\n"
        f"export const PIXEL_GRID = {pixelate.GRID}\n\n"
        f"export const PIXEL_ICONS = {icons} satisfies Record<string, PixelIconData>\n\n"
        "export type PixelIconName = keyof typeof PIXEL_ICONS\n\n"
        "// RN은 color-mix를 못 쓰므로 웹 PixelIcon의 cat 2색 규칙을 미리 계산해 둔 값이다.\n"
        f"export const CAT_DUOTONE = {duo} satisfies Record<string, {{ line: string; fill: string }}>\n\n"
        "export type PixelCatKey = keyof typeof CAT_DUOTONE\n\n"
        "// 24칸 아이콘 세트와 칸 수가 다른 그림이다. color는 테마와 무관하다.\n"
        "export type PixelArtData = { grid: number; layers: PixelArtLayer[] }\n\n"
        f"export const PIXEL_ART = {arts} satisfies Record<string, PixelArtData>\n\n"
        "export type PixelArtName = keyof typeof PIXEL_ART\n"
    )
    return web, mobile


def main():
    web, mobile = render()
    for path, text in ((WEB_OUT, web), (MOBILE_OUT, mobile)):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8", newline="\n")
        print(path.relative_to(ROOT).as_posix())


if __name__ == "__main__":
    main()
