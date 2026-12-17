"""직접 그린 도트를 색 층 [(color, mask)]으로 그린다.

24칸 아이콘(토마토·붓 팔레트·펼치기 꺾쇠), 16칸 작은 번개, 32칸 완주 그림(결승 깃발 꽂은 행성)이다.
그림은 사용자가 확인한 시안과 칸 단위로 같아야 한다.
"""
import math
from pathlib import Path

import pixelate

SOURCES = Path(__file__).resolve().parent / "sources"

BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]
_LIGHT = (-0.55, -0.65, 0.53)
_LEN = math.sqrt(sum(c * c for c in _LIGHT))
LIGHT = tuple(c / _LEN for c in _LIGHT)


class Canvas:
    def __init__(self, n=pixelate.GRID):
        self.n = n
        self.px = [[None] * n for _ in range(n)]

    def set(self, x, y, color):
        if 0 <= x < self.n and 0 <= y < self.n and color:
            self.px[y][x] = color

    def layers(self):
        # 층 순서 = 색이 행 우선으로 처음 나타나는 순서. 생성 결과를 결정적으로 만든다.
        out = {}
        for y in range(self.n):
            for x in range(self.n):
                color = self.px[y][x]
                if color:
                    out.setdefault(color, [[False] * self.n for _ in range(self.n)])[y][x] = True
        return list(out.items())


def shade_ramp(t, x, y, ramp, spread=0.9):
    """t: 0(어둠)~1(밝음) → 램프 색, 경계는 4x4 바이어 디더."""
    k = len(ramp) - 1
    v = t * k + (BAYER[y % 4][x % 4] / 16 - 0.5) * spread
    return ramp[max(0, min(k, int(round(v))))]


def sphere_t(x, y, cx, cy, rx, ry):
    dx = (x + .5 - cx) / rx
    dy = (y + .5 - cy) / ry
    d2 = dx * dx + dy * dy
    if d2 > 1:
        return None
    nz = math.sqrt(1 - d2)
    lam = max(0.0, dx * LIGHT[0] + dy * LIGHT[1] + nz * LIGHT[2])
    return lam, d2


def outline(cv, region, color, dark=None):
    """region 가장자리 칸을 외곽선 색으로. dark가 있으면 빛 반대쪽(오른쪽·아래) 가장자리만 그 색."""
    for y in range(cv.n):
        for x in range(cv.n):
            if not region(x, y):
                continue
            edges = [(dx, dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)) if not region(x + dx, y + dy)]
            if edges:
                dark_side = any(dx > 0 or dy > 0 for dx, dy in edges)
                cv.set(x, y, dark if (dark and dark_side) else color)


def tomato():
    cv = Canvas()
    cx, cy, rx, ry = 12, 14.2, 9.3, 8.3
    red = ["#7A1C12", "#A2291A", "#C93624", "#E2513A", "#F27A5E", "#F9A68C"]

    def body(x, y):
        return 0 <= x < 24 and 0 <= y < 24 and ((x + .5 - cx) / rx) ** 2 + ((y + .5 - cy) / ry) ** 2 <= 1

    for y in range(24):
        for x in range(24):
            r = sphere_t(x, y, cx, cy, rx, ry)
            if r is None:
                continue
            lam, d2 = r
            t = 0.12 + 0.88 * lam
            if abs(x + .5 - (cx - 3.6)) < .5 and y > cy - 4 and d2 < .8:
                t -= .12
            if abs(x + .5 - (cx + 3.6)) < .5 and y > cy - 4 and d2 < .8:
                t -= .12
            cv.set(x, y, shade_ramp(t, x, y, red))
    outline(cv, body, "#6A1810", "#4A0F09")
    for x, y in ((7, 10), (8, 10), (7, 11), (9, 9)):
        cv.set(x, y, "#FFE6DA")
    cv.set(8, 11, "#FBC2AE")
    green_o, green_d, green_m, green_l = "#24421A", "#3E6B22", "#5E9A31", "#8CC452"
    leaf = {(12, 6), (11, 6), (13, 6), (12, 7), (11, 7), (13, 7),
            (10, 7), (9, 7), (8, 8), (14, 7), (15, 7), (16, 8),
            (10, 8), (11, 8), (12, 8), (13, 8), (14, 8), (12, 9), (11, 9), (13, 9),
            (9, 8), (15, 8)}
    for x, y in leaf:
        cv.set(x, y, green_m if (x + y) % 3 else green_l)
    for x, y in ((11, 7), (12, 7), (10, 8)):
        cv.set(x, y, green_l)
    outline(cv, lambda x, y: (x, y) in leaf, green_o, green_o)
    for x, y in ((12, 3), (12, 4), (12, 5)):
        cv.set(x, y, green_d)
    for x, y in ((13, 3), (13, 4)):
        cv.set(x, y, green_o)
    cv.set(11, 3, green_o)
    return cv.layers()


def corner(open_):
    """펼치기 꺾쇠. 열기 ↗은 윗변+오른변, 닫기 ↙은 그 전치(아랫변+왼변)다. 글자색을 따른다."""
    cv = Canvas()
    c = "currentColor"
    if open_:
        for x in range(8, 18):
            for y in (6, 7):
                cv.set(x, y, c)
        for y in range(6, 16):
            for x in (16, 17):
                cv.set(x, y, c)
    else:
        for x in range(6, 16):
            for y in (16, 17):
                cv.set(x, y, c)
        for y in range(8, 18):
            for x in (6, 7):
                cv.set(x, y, c)
    return cv.layers()


def bolt_small():
    """버튼 안 비용 표시용 16칸 번개(energy-sm). 24칸 energy를 2/3로 다시 찍은 외곽선이고 energy처럼 점대칭이다.
    날개 가로줄 5칸·안쪽 세로선 3칸 차이로 위아래 반쪽이 가운데서 겹쳐야 Z로 읽힌다(벌리면 기운 마름모가 된다).
    16은 24의 정수배가 아니라 energy를 줄여 쓰면 칸이 번진다. 색·채움은 ICONS의 kind(gold)가 정한다."""
    rows = [
        "................",
        "..........#.....",
        ".........##.....",
        "........##......",
        ".......###......",
        "......##.#......",
        ".....##..#####..",
        "....##.....##...",
        "...##.....##....",
        "..#####..##.....",
        "......#.##......",
        "......###.......",
        "......##........",
        ".....##.........",
        ".....#..........",
        "................",
    ]
    cv = Canvas(len(rows))
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch == "#":
                cv.set(x, y, "currentColor")
    return cv.layers()


def brush():
    """pixelarticons brush에 칠한 팔레트: 붓털 흰색, 쇠고리 회색, 손잡이 나무색."""
    cv = Canvas()
    m = pixelate.mask_of((SOURCES / "pixelarticons" / "brush.svg").read_text(encoding="utf-8"))
    inner = pixelate.interior(m)
    for y in range(24):
        for x in range(24):
            if inner[y][x]:
                if y <= 9:
                    cv.set(x, y, "#FFFFFF")
                elif y <= 13:
                    cv.set(x, y, "#B8BED0")
                else:
                    cv.set(x, y, "#C98A4A")
            if m[y][x]:
                cv.set(x, y, "#4A4F5C" if 10 <= y <= 13 else "#5A3A1E")
    return cv.layers()


def planet_flag():
    """결승 깃발을 꽂은 덤핏 행성(32칸). 행성·고리 색과 고리 기울기는 행성 로고와 맞춘다."""
    n = 32
    cv = Canvas(n)
    cx, cy, r = 14.0, 20.0, 9.0
    orange = ["#7A1F14", "#9E2A1C", "#C23A26", "#E8573A", "#F28A5A", "#F8B98C"]
    ring_o, ring_d, ring_l = "#8E2A1F", "#E9A23B", "#FEEAA7"
    ink, cloth = "#33271E", "#FFFDF6"
    ang = math.radians(-4.5)
    ca, sa = math.cos(ang), math.sin(ang)

    def ring_uv(x, y):
        dx, dy = x + .5 - cx, y + .5 - cy
        return dx * ca + dy * sa, -dx * sa + dy * ca

    def in_ell(x, y, a, b):
        u, v = ring_uv(x, y)
        return (u / a) ** 2 + (v / b) ** 2 <= 1

    def ring(x, y):
        return in_ell(x, y, 14.5, 4.2) and not in_ell(x, y, 11.2, 2.4)

    def planet(x, y):
        return (x + .5 - cx) ** 2 + (y + .5 - cy) ** 2 <= r * r

    def paint_ring(front):
        for y in range(n):
            for x in range(n):
                if not ring(x, y):
                    continue
                _, v = ring_uv(x, y)
                if (v >= 0) != front:
                    continue
                inner = in_ell(x, y, 12.9, 3.3)
                cv.set(x, y, ring_l if (not inner and v < 0.6) else ring_d)

    paint_ring(front=False)
    for y in range(n):
        for x in range(n):
            if planet(x, y):
                lam, _ = sphere_t(x, y, cx, cy, r, r)
                cv.set(x, y, shade_ramp(0.1 + 0.9 * lam, x, y, orange))
    outline(cv, planet, "#7A1F14", "#5A150D")
    for x, y in ((10, 14), (11, 14), (10, 15), (12, 13)):
        cv.set(x, y, "#FFE6D2")
    paint_ring(front=True)
    for y in range(n):
        for x in range(n):
            if ring(x, y) and ring_uv(x, y)[1] >= 0 and not ring(x, y + 1) and not planet(x, y + 1):
                cv.set(x, y, ring_o)

    for y in range(2, 13):
        cv.set(18, y, "#5A3A1E")
        cv.set(19, y, "#8B6A44" if y > 3 else "#5A3A1E")
    cv.set(18, 1, "#F5C842")
    cv.set(19, 1, "#F5C842")
    wave = [0, 0, 1, 1, 1, 0, 0, 0, 1]
    for i, x in enumerate(range(20, 29)):
        top = 3 + wave[i]
        for j, y in enumerate(range(top, top + 6)):
            cv.set(x, y, ink if ((i // 2) + (j // 2)) % 2 == 0 else cloth)
        cv.set(x, top - 1, ink)
        cv.set(x, top + 6, ink)
    for y in (2, 3, 4, 6, 7, 8, 9):
        cv.set(29, y, ink)

    def twinkle(x, y, arm):
        for d in range(1, arm + 1):
            for dx, dy in ((d, 0), (-d, 0), (0, d), (0, -d)):
                cv.set(x + dx, y + dy, "#E9B44C")
        cv.set(x, y, "#FFF6C8")

    twinkle(5, 6, 2)
    twinkle(28, 17, 1)
    twinkle(3, 15, 1)
    return cv.layers()


DRAWINGS = {
    "tomato": tomato,
    "palette": brush,
    "expand": lambda: corner(True),
    "collapse": lambda: corner(False),
    "energy-sm": bolt_small,
}

# 24칸 아이콘 세트와 칸 수가 달라 PIXEL_ICONS가 아닌 PIXEL_ART로 낸다. 격자 크기는 층 마스크 크기다.
ARTWORKS = {
    "finish": planet_flag,
}


def draw(name):
    return DRAWINGS[name]()
