"""도트 아이콘 원본 SVG에서 웹·모바일 공용 24칸 경로 데이터를 만든다.

실행: python -I frontend/scripts/pixel/gen_pixel_icons.py
"""
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import pixelate

ROOT = HERE.parents[2]
SOURCES = HERE / "sources"
WEB_OUT = ROOT / "frontend" / "src" / "assets" / "pixel" / "icons.generated.js"
MOBILE_OUT = ROOT / "mobile" / "src" / "assets" / "pixel" / "icons.generated.ts"
HEADER = "// 생성 파일 — frontend/scripts/pixel/gen_pixel_icons.py로만 수정"

# 목록 순서가 출력 순서다. cat 8개는 frontend/src/constants/categories.js의 icon 순서와 같아야 한다.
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
    ("clock", "mono", "hackernoon/regular/clock.svg"),
    ("setting", "mono", "hackernoon/solid/cog-solid.svg"),
    ("plus", "mono", "hackernoon/solid/plus-solid.svg"),
    ("edit", "mono", "hackernoon/regular/edit.svg"),
    ("dump", "mono", "hackernoon/regular/face-thinking.svg"),
    ("play", "mono", "hackernoon/solid/play-solid.svg"),
    ("pause", "mono", "hackernoon/solid/pause-solid.svg"),
    ("stop", "mono", "own/stop.svg"),
    ("calendar", "mono", "own/calendar.svg"),
    ("home", "mono", "hackernoon/regular/home.svg"),
    ("idea", "mono", "hackernoon/regular/lightbulb.svg"),
    ("user", "mono", "hackernoon/regular/user.svg"),
    ("coin", "gold", "streamline/coin.svg"),
    ("laptop", "mono", "pixelarticons/laptop.svg"),
    ("android", "mono", "pixelarticons/android.svg"),
]

STREAMLINE_CELLS = 21
# 달력 원본은 지금 앱의 여러 색 그림이다. 종이 칸을 빼야 한 겹으로 그렸을 때 머리띠·날짜 칸이 보인다.
CALENDAR_PAPER = re.compile(r'<path fill="#FDF8EE" d="[^"]*"/>')


def load_mask(src):
    text = (SOURCES / src).read_text(encoding="utf-8")
    if src.startswith("streamline/"):
        view = float(re.search(r'viewBox="0 0 ([\d.]+) \1"', text).group(1))
        n, unit, off = pixelate.snap_grid(text, view, STREAMLINE_CELLS)
        return pixelate.center(pixelate.mask_of(text, n, unit, off))
    if src == "own/calendar.svg":
        text, removed = CALENDAR_PAPER.subn("", text)
        if removed != 1:
            raise ValueError(f"달력 종이 칸 path를 찾지 못했다({removed}개)")
    return pixelate.mask_of(text)


def build_icons():
    icons = {}
    for key, kind, src in ICONS:
        mask = load_mask(src)
        fill = None if kind == "mono" else pixelate.path_d(pixelate.interior(mask)) or None
        icons[key] = {"kind": kind, "line": pixelate.path_d(mask), "fill": fill}
    return icons


def render():
    lines = []
    for key, icon in build_icons().items():
        fill = "null" if icon["fill"] is None else f"'{icon['fill']}'"
        lines.append(f"  {key}: {{ kind: '{icon['kind']}', line: '{icon['line']}', fill: {fill} }},")
    icons = "{\n" + "\n".join(lines) + "\n}"
    web = f"{HEADER}\nexport const PIXEL_GRID = {pixelate.GRID}\n\nexport const PIXEL_ICONS = {icons}\n"
    mobile = (
        f"{HEADER}\n"
        "export type PixelIconKind = 'cat' | 'gold' | 'mono'\n"
        "export type PixelIconData = { kind: PixelIconKind; line: string; fill: string | null }\n\n"
        f"export const PIXEL_GRID = {pixelate.GRID}\n\n"
        f"export const PIXEL_ICONS = {icons} satisfies Record<string, PixelIconData>\n\n"
        "export type PixelIconName = keyof typeof PIXEL_ICONS\n"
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
