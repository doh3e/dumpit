# mobile/scripts/gen_widget_assets.py
# 위젯 1배 도트 에셋 생성 — 원본 격자 그대로의 PNG(알파 0/255)만 굽는다. 확대는 런타임이 정수배 최근접으로 한다.
# 실행: python scripts/gen_widget_assets.py  (mobile/ 에서)
import glob
import os
import re

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPO = os.path.dirname(ROOT)
FONTS = os.path.join(ROOT, "assets", "fonts")
SHOP = os.path.join(ROOT, "assets", "shop")
ICONS_TS = os.path.join(ROOT, "src", "assets", "pixel", "icons.generated.ts")
PIXEL_MARK = os.path.join(REPO, "frontend", "src", "components", "common", "PixelMark.jsx")
MODULE = os.path.join(ROOT, "modules", "dumpit-widget", "android", "src", "main")
RES = os.path.join(MODULE, "res")
OUT = os.path.join(RES, "drawable-nodpi")
OUT_XML = os.path.join(RES, "drawable")
KOTLIN_OUT = os.path.join(MODULE, "java", "kr", "dumpit", "widget", "WidgetAssetsGenerated.kt")

DGM_FILE, DGM_EM, DGM_CELL_H = "DungGeunMo.ttf", 16, 16
GALMURI_FILE, GALMURI_EM, GALMURI_CELL_H = "Galmuri11-Bold.ttf", 12, 14

# Kotlin dgmParts·마감 글자 검사가 이 문자열을 원본으로 본다.
DGM_CHARSET = "0123456789:/() ABCDEFGHIJKLMNOPQRSTUVWXYZ오늘내일월화수목금토마감지남시"

PHRASES = {
    "w_p_now": "지금 할 일",
    "w_p_complete": "완료하기",
    "w_p_alldone_1": "오늘 할 일을",
    "w_p_alldone_2": "완주했어요",
    "w_p_empty": "지금 할 일이 없어요",
    "w_p_login": "로그인이 필요해요",
    "w_p_orbit_now": "지금",
    "w_p_pomodoro": "뽀모도로",
}

CATS = ["work", "study", "appointment", "chore", "routine", "health", "hobby", "other"]
MONO_ICONS = {"w_i_play": "play", "w_i_pause": "pause", "w_i_stop": "stop", "w_i_setting": "setting"}
PATTERN_SKINS = ["sprout", "galaxy", "wood", "candy"]
SCHEMES = ["light", "dark"]
PATTERN_SCALE = 3
PLANET_GRID = 32
PLANET_SRC_SCALE = 12

WHITE = (255, 255, 255, 255)
RECT = re.compile(r"M(\d+) (\d+)h(\d+)v(\d+)h-(\d+)z")


def hex_rgba(color: str):
    return (int(color[1:3], 16), int(color[3:5], 16), int(color[5:7], 16), 255)


def draw_path(img: Image.Image, d: str, color):
    """`M{x} {y}h{w}v{h}h-{w}z` 사각형만 있는 경로를 정수 좌표로 칠한다."""
    pos = 0
    for m in RECT.finditer(d):
        if m.start() != pos:
            raise ValueError(f"지원하지 않는 경로 명령: {d[pos:m.start()]!r}")
        pos = m.end()
        x, y, w, h, w2 = (int(v) for v in m.groups())
        if w != w2:
            raise ValueError(f"사각형이 아닌 경로: {m.group(0)}")
        for yy in range(y, y + h):
            for xx in range(x, x + w):
                img.putpixel((xx, yy), color)
    if pos != len(d):
        raise ValueError(f"지원하지 않는 경로 명령: {d[pos:]!r}")


def slice_balanced(src: str, start: int) -> str:
    """start 위치의 `{`부터 짝이 맞는 `}`까지(문자열 리터럴 안의 괄호는 없다고 본다)."""
    depth = 0
    for i in range(start, len(src)):
        if src[i] == "{":
            depth += 1
        elif src[i] == "}":
            depth -= 1
            if depth == 0:
                return src[start:i + 1]
    raise ValueError("짝이 맞지 않는 중괄호")


def parse_icons_ts():
    with open(ICONS_TS, encoding="utf-8") as f:
        src = f.read()
    icons = {}
    block = slice_balanced(src, src.index("{", src.index("export const PIXEL_ICONS")))
    for m in re.finditer(r"^  (\w+): \{ kind: '(\w+)', line: '([^']*)', fill: (?:'([^']*)'|null) \}", block, re.M):
        icons[m.group(1)] = (m.group(3), m.group(4))
    duo = {}
    block = slice_balanced(src, src.index("{", src.index("export const CAT_DUOTONE")))
    for m in re.finditer(r"(\w+): \{ line: '(#[0-9A-Fa-f]{6})', fill: '(#[0-9A-Fa-f]{6})' \}", block):
        duo[m.group(1)] = (m.group(2), m.group(3))
    art_block = slice_balanced(src, src.index("{", src.index("export const PIXEL_ART")))
    finish = slice_balanced(art_block, art_block.index("{", art_block.index("finish:")))
    layers = re.findall(r"\{ d: '([^']*)', color: '(#[0-9A-Fa-f]{6})' \}", finish)
    return icons, duo, layers


def parse_marks():
    with open(PIXEL_MARK, encoding="utf-8") as f:
        src = f.read()
    block = slice_balanced(src, src.index("{", src.index("const PATHS")))
    return dict(re.findall(r"(\w+): '([^']*)'", block))


def render_text(text: str, font: ImageFont.FreeTypeFont, cell_h: int, width: int | None = None):
    w = width if width is not None else int(round(sum(font.getlength(c) for c in text)))
    img = Image.new("1", (w, cell_h), 0)
    d = ImageDraw.Draw(img)
    d.fontmode = "1"
    d.text((0, 0), text, font=font, fill=1, anchor="la")
    out = Image.new("RGBA", (w, cell_h), (0, 0, 0, 0))
    px = img.load()
    for y in range(cell_h):
        for x in range(w):
            if px[x, y]:
                out.putpixel((x, y), WHITE)
    return out


def save(img: Image.Image, directory: str, name: str):
    os.makedirs(directory, exist_ok=True)
    img.save(os.path.join(directory, f"{name}.png"))


def build(out_dir: str = OUT, kotlin_out: str = KOTLIN_OUT, xml_dir: str | None = None):
    xml_dir = xml_dir if xml_dir is not None else (OUT_XML if out_dir == OUT else os.path.join(os.path.dirname(out_dir), "drawable"))

    dgm = ImageFont.truetype(os.path.join(FONTS, DGM_FILE), DGM_EM)
    advance = {}
    for ch in DGM_CHARSET:
        adv = int(round(dgm.getlength(ch)))
        advance[ch] = adv
        if ch == " ":
            continue
        img = render_text(ch, dgm, DGM_CELL_H, adv)
        save(img, out_dir, f"w_g_{ord(ch):x}")

    galmuri = ImageFont.truetype(os.path.join(FONTS, GALMURI_FILE), GALMURI_EM)
    phrases = {}
    for name, text in PHRASES.items():
        img = render_text(text, galmuri, GALMURI_CELL_H)
        save(img, out_dir, name)
        phrases[name] = (img.width, img.height)

    icons, duo, finish_layers = parse_icons_ts()
    for name, key in MONO_ICONS.items():
        line, fill = icons[key]
        img = Image.new("RGBA", (24, 24), (0, 0, 0, 0))
        if fill:
            draw_path(img, fill, WHITE)
        draw_path(img, line, WHITE)
        save(img, out_dir, name)
    for cat in CATS:
        line, fill = icons[cat]
        line_c, fill_c = duo[cat]
        img = Image.new("RGBA", (24, 24), (0, 0, 0, 0))
        if fill:
            draw_path(img, fill, hex_rgba(fill_c))
        draw_path(img, line, hex_rgba(line_c))
        save(img, out_dir, f"w_i_cat_{cat}")

    marks = parse_marks()
    for key in ("check", "chevron"):
        img = Image.new("RGBA", (12, 12), (0, 0, 0, 0))
        draw_path(img, marks[key], WHITE)
        save(img, out_dir, f"w_m_{key}")

    finish = Image.new("RGBA", (32, 32), (0, 0, 0, 0))
    for d, color in finish_layers:
        draw_path(finish, d, hex_rgba(color))
    save(finish, out_dir, "w_a_finish")

    planets = []
    for path in sorted(glob.glob(os.path.join(SHOP, "planet_*.png"))):
        suffix = os.path.splitext(os.path.basename(path))[0][len("planet_"):]
        sheet = Image.open(path).convert("RGBA")
        cell = sheet.height
        if cell != PLANET_GRID * PLANET_SRC_SCALE:
            raise ValueError(f"{path}: 칸 높이 {cell}는 {PLANET_GRID}x{PLANET_SRC_SCALE}가 아니다")
        first = sheet.crop((0, 0, cell, cell))
        small = first.resize((PLANET_GRID, PLANET_GRID), Image.NEAREST)
        if small.resize((cell, cell), Image.NEAREST).tobytes() != first.tobytes():
            raise ValueError(f"{path}: 첫 칸이 정확한 x{PLANET_SRC_SCALE} 확대가 아니다")
        save(small, out_dir, f"w_planet_{suffix}")
        planets.append(suffix)

    os.makedirs(xml_dir, exist_ok=True)
    for skin in PATTERN_SKINS:
        for scheme in SCHEMES:
            tile = Image.open(os.path.join(SHOP, f"pattern_{skin}_{scheme}.png")).convert("RGBA")
            tile = tile.resize((tile.width * PATTERN_SCALE, tile.height * PATTERN_SCALE), Image.NEAREST)
            name = f"w_pattern_{skin}_{scheme}"
            save(tile, out_dir, name)
            xml = (
                '<?xml version="1.0" encoding="utf-8"?>\n'
                f'<bitmap xmlns:android="http://schemas.android.com/apk/res/android"\n'
                f'    android:src="@drawable/{name}"\n'
                '    android:tileMode="repeat"\n'
                '    android:filter="false"\n'
                '    android:antialias="false" />\n'
            )
            with open(os.path.join(xml_dir, f"{name}_tile.xml"), "w", encoding="utf-8", newline="\n") as f:
                f.write(xml)

    write_kotlin(kotlin_out, advance, phrases, planets)


def kotlin_char(ch: str) -> str:
    return f"'\\u{ord(ch):04X}'"


def write_kotlin(path: str, advance: dict, phrases: dict, planets: list):
    adv = ",\n".join(f"        {kotlin_char(c)} to {a}" for c, a in advance.items())
    phr = ",\n".join(f'        "{n}" to Pair({w}, {h})' for n, (w, h) in phrases.items())
    pl = ",\n".join(f'        "{s}"' for s in planets)
    src = f"""// 생성 파일 — mobile/scripts/gen_widget_assets.py로만 수정
package kr.dumpit.widget

internal object WidgetAssets {{
    const val DGM_EM = {DGM_EM}
    const val DGM_CELL_H = {DGM_CELL_H}
    const val GALMURI_EM = {GALMURI_EM}
    const val GALMURI_CELL_H = {GALMURI_CELL_H}

    val DGM_ADVANCE: Map<Char, Int> = mapOf(
{adv},
    )

    val PHRASES: Map<String, Pair<Int, Int>> = mapOf(
{phr},
    )

    val PLANETS: Set<String> = setOf(
{pl},
    )
}}
"""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(src)


if __name__ == "__main__":
    build()
    print(f"done → {OUT}")
