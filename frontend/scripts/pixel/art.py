"""직접 그린 도트(토마토·붓 팔레트·펼치기 꺾쇠)를 24칸 색 층 [(color, mask)]으로 그린다.

그림은 사용자가 확인한 시안(research/2026-12-pixel-redesign/scripts/build_art2.py)과 칸 단위로 같아야 한다.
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
            # 세로 골 두 줄 — 토마토 마디감
            if abs(x + .5 - (cx - 3.6)) < .5 and y > cy - 4 and d2 < .8:
                t -= .12
            if abs(x + .5 - (cx + 3.6)) < .5 and y > cy - 4 and d2 < .8:
                t -= .12
            cv.set(x, y, shade_ramp(t, x, y, red))
    outline(cv, body, "#6A1810", "#4A0F09")
    for x, y in ((7, 10), (8, 10), (7, 11), (9, 9)):
        cv.set(x, y, "#FFE6DA")
    cv.set(8, 11, "#FBC2AE")
    # 꼭지(별 모양 잎 5갈래) + 줄기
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


DRAWINGS = {
    "tomato": tomato,
    "palette": brush,
    "expand": lambda: corner(True),
    "collapse": lambda: corner(False),
}


def draw(name):
    return DRAWINGS[name]()
