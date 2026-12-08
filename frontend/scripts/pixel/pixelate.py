"""칸 경계에 맞춘 도트 SVG를 칸 마스크로 바꾸고 행 단위 런 경로로 내보낸다.

직선 path(M L H V Z)·polygon·rect만 읽는다. 그 밖의 요소는 칸 계산에서 조용히 빠지므로 예외로 막는다.
"""
import re
from collections import deque

GRID = 24
TOK = re.compile(r"[MmHhVvLlZz]|-?\d*\.?\d+")
TAG = re.compile(r"<([A-Za-z][\w:-]*)([^>]*)>")
ATTR = re.compile(r'([\w:-]+)="([^"]*)"')


def parse_path(d):
    subpaths, cur, x, y, sx, sy, cmd = [], [], 0.0, 0.0, 0.0, 0.0, None
    toks = TOK.findall(d.replace(",", " "))
    i = 0
    while i < len(toks):
        t = toks[i]
        if t.isalpha():
            cmd = t
            i += 1
            if cmd in "Zz":
                if cur:
                    subpaths.append(cur)
                cur, x, y = [], sx, sy
            continue
        if cmd in "Mm":
            nx, ny = float(toks[i]), float(toks[i + 1])
            i += 2
            if cmd == "m":
                nx, ny = x + nx, y + ny
            if cur:
                subpaths.append(cur)
            x, y, sx, sy = nx, ny, nx, ny
            cur = [(x, y)]
            cmd = "l" if cmd == "m" else "L"
        elif cmd in "Ll":
            nx, ny = float(toks[i]), float(toks[i + 1])
            i += 2
            x, y = (x + nx, y + ny) if cmd == "l" else (nx, ny)
            cur.append((x, y))
        elif cmd in "Hh":
            v = float(toks[i])
            i += 1
            x = x + v if cmd == "h" else v
            cur.append((x, y))
        elif cmd in "Vv":
            v = float(toks[i])
            i += 1
            y = y + v if cmd == "v" else v
            cur.append((x, y))
        else:
            raise ValueError(cmd)
    if cur:
        subpaths.append(cur)
    return subpaths


def winding(px, py, polys):
    w = 0
    for poly in polys:
        n = len(poly)
        for k in range(n):
            (x1, y1), (x2, y2) = poly[k], poly[(k + 1) % n]
            if y1 <= py < y2 or y2 <= py < y1:
                xi = x1 + (py - y1) * (x2 - x1) / (y2 - y1)
                if xi > px:
                    w += 1 if y2 > y1 else -1
    return w


def polygons(svg_text):
    polys = []
    for tag, raw in TAG.findall(svg_text):
        attrs = dict(ATTR.findall(raw))
        if "transform" in attrs:
            raise ValueError(f"transform은 지원하지 않는다: <{tag}>")
        if "evenodd" in raw:
            raise ValueError(f"evenodd 채움 규칙은 지원하지 않는다(non-zero만 처리): <{tag}>")
        if tag == "path":
            polys += parse_path(attrs["d"])
        elif tag == "polygon":
            nums = [float(v) for v in attrs["points"].replace(",", " ").split()]
            polys.append(list(zip(nums[0::2], nums[1::2])))
        elif tag == "rect":
            x, y = float(attrs.get("x", 0)), float(attrs.get("y", 0))
            w, h = float(attrs["width"]), float(attrs["height"])
            polys.append([(x, y), (x + w, y), (x + w, y + h), (x, y + h)])
        elif tag != "svg":
            raise ValueError(f"지원하지 않는 요소: <{tag}>")
    return polys


def mask_of(svg_text, n=GRID, unit=1.0, off=0.0):
    polys = polygons(svg_text)
    return [[winding(off + (c + 0.5) * unit, off + (r + 0.5) * unit, polys) != 0 for c in range(n)] for r in range(n)]


def color_layers(svg_text, n=GRID):
    layers = []
    for tag, raw in TAG.findall(svg_text):
        if tag == "svg":
            continue
        fill = dict(ATTR.findall(raw)).get("fill")
        if fill is None:
            raise ValueError(f"fill 없는 요소: <{tag}>")
        layers.append((fill, mask_of(f"<{tag}{raw}>", n)))
    return layers


def exterior(mask):
    n = len(mask)
    seen = [[False] * n for _ in range(n)]
    q = deque((r, c) for r in range(n) for c in range(n) if (r in (0, n - 1) or c in (0, n - 1)) and not mask[r][c])
    for r, c in q:
        seen[r][c] = True
    while q:
        r, c = q.popleft()
        for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            rr, cc = r + dr, c + dc
            if 0 <= rr < n and 0 <= cc < n and not mask[rr][cc] and not seen[rr][cc]:
                seen[rr][cc] = True
                q.append((rr, cc))
    return seen


def interior(mask):
    ext = exterior(mask)
    n = len(mask)
    return [[not mask[r][c] and not ext[r][c] for c in range(n)] for r in range(n)]


def runs(cells):
    out = []
    n = len(cells)
    for r in range(n):
        c = 0
        while c < n:
            if cells[r][c]:
                s = c
                while c < n and cells[r][c]:
                    c += 1
                out.append((s, r, c - s))
            else:
                c += 1
    return out


def path_d(cells):
    return "".join(f"M{x} {y}h{w}v1h-{w}z" for x, y, w in runs(cells))


def snap_grid(svg_text, view, cells):
    # Streamline Pixel은 칸 경계가 반 칸 밀린 파일이 있다. 좌표 잔차가 작은 시작점을 고르고,
    # 반 칸 밀렸으면 잘린 끝 칸을 빼서 cells - 1칸으로 본다.
    unit = view / cells
    values = [v for poly in polygons(svg_text) for pt in poly for v in pt]

    def residual(off):
        return sum(min(((v - off) / unit) % 1, 1 - ((v - off) / unit) % 1) for v in values)

    off = min((0.0, unit / 2), key=residual)
    return (cells if off == 0.0 else cells - 1), unit, off


def center(mask, size=GRID):
    n = len(mask)
    pad = (size - n) // 2
    out = [[False] * size for _ in range(size)]
    for r in range(n):
        for c in range(n):
            out[r + pad][c + pad] = mask[r][c]
    return out
