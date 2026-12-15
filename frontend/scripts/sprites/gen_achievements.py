# gen_achievements.py — 업적 전용 꾸미기 12종(스티커 8종 16×16 + 행성 4종 32×32) 도트 생성기
# 사용: python gen_achievements.py
# 출력: frontend/src/assets/shop/ 및 mobile/assets/shop/ (상점 미판매 전용 꾸미기)
import json
import math
from pathlib import Path
from PIL import Image
import gen_stickers as S
import gen_planets as P

ROOT = Path(__file__).resolve().parents[3]
FE_DIR = ROOT / 'frontend' / 'src' / 'assets' / 'shop'
MO_DIR = ROOT / 'mobile' / 'assets' / 'shop'

BLUE = (S.hx('#D7F2FA'), S.hx('#85D3EA'), S.hx('#45A5C8'), S.hx('#276F91'))
PURPLE = (S.hx('#EFE0FB'), S.hx('#C79AEF'), S.hx('#9462D4'), S.hx('#633A9E'))
TEAL = (S.hx('#D2F5EE'), S.hx('#7ED9C7'), S.hx('#3FA897'), S.hx('#246E63'))
AMBER = (S.hx('#FFF0C9'), S.hx('#F7C86A'), S.hx('#E09532'), S.hx('#A35F17'))
ROSE = (S.hx('#FCE0E8'), S.hx('#F29AB2'), S.hx('#D95B7E'), S.hx('#9E3353'))
MARK = S.hx('#FFFFFF')


def sticker_ach_sprout():
    img = S.new_canvas()
    S.pixmap(img, [
        '..XXX....XXX..',
        '.XXXXX..XXXXX.',
        '.XXXXXX.XXXXX.',
        '..XXXXX.XXXX..',
        '....XXXXXX....',
        '......XX......',
        '......XX......',
        '......XX......',
        '......XX......',
        '.....XXXX.....',
        '....XXXXXX....',
    ], 1, 3, MARK)
    S.shade(img, S.GREEN)
    return img


def sticker_ach_medal():
    img = S.new_canvas()
    S.pixmap(img, [
        '..XXX....XXX..',
        '...XXX..XXX...',
        '....XXXXXX....',
        '.....XXXX.....',
    ], 1, 1, MARK)
    S.shade(img, S.RED)
    body = S.new_canvas()
    S.disc(body, 8, 10.5, 4.6, MARK)
    S.shade(body, S.GOLD)
    img.alpha_composite(body)
    return img


def sticker_ach_spark():
    img = S.new_canvas()
    S.pixmap(img, [
        '......XX......',
        '......XX......',
        '.....XXXX.....',
        '....XXXXXX....',
        '..XXXXXXXXXX..',
        'XXXXXXXXXXXXXX',
        'XXXXXXXXXXXXXX',
        '..XXXXXXXXXX..',
        '....XXXXXX....',
        '.....XXXX.....',
        '......XX......',
        '......XX......',
    ], 1, 2, MARK)
    S.shade(img, AMBER)
    return img


def sticker_ach_cloud():
    img = S.new_canvas()
    S.disc(img, 5.5, 9.0, 3.6, MARK)
    S.disc(img, 9.5, 7.5, 4.2, MARK)
    S.disc(img, 11.8, 9.6, 2.8, MARK)
    S.block(img, 4, 9, MARK, 9, 4)
    S.shade(img, BLUE)
    return img


def sticker_ach_prism():
    img = S.new_canvas()
    S.poly(img, [(8, 1.5), (14.2, 8), (8, 14.5), (1.8, 8)], MARK)
    S.shade(img, PURPLE)
    return img


def sticker_ach_tomato():
    img = S.new_canvas()
    S.disc(img, 8, 9.5, 5.2, MARK)
    S.shade(img, S.GOLD)
    cap = S.new_canvas()
    S.pixmap(cap, [
        '.....XX.....',
        '..XXXXXXXX..',
        '....XXXX....',
    ], 2, 2, MARK)
    S.shade(cap, S.GREEN)
    img.alpha_composite(cap)
    return img


def sticker_ach_ribbon():
    img = S.new_canvas()
    S.pixmap(img, [
        '.XXXX....XXXX.',
        'XXXXXX..XXXXXX',
        'XXXXXXXXXXXXXX',
        '.XXXXXXXXXXXX.',
        '...XXXXXXXX...',
        '....XXXXXX....',
        '...XXX..XXX...',
        '..XXX....XXX..',
        '..XX......XX..',
    ], 1, 4, MARK)
    S.shade(img, ROSE)
    return img


def sticker_ach_trophy():
    img = S.new_canvas()
    S.pixmap(img, [
        '..XXXXXXXXXX..',
        'XXXXXXXXXXXXXX',
        'XX.XXXXXXXX.XX',
        'XX.XXXXXXXX.XX',
        '.XXXXXXXXXXXX.',
        '...XXXXXXXX...',
        '....XXXXXX....',
        '......XX......',
        '......XX......',
        '....XXXXXX....',
        '...XXXXXXXX...',
    ], 1, 2, MARK)
    S.shade(img, S.GOLD)
    return img


def planet_ach_aurora():
    img = P.new_canvas()
    pal = [P.hx('#CFFAF0'), P.hx('#6FE0CC'), P.hx('#3A9E9C'), P.hx('#255A7A'), P.hx('#1B2F52')]
    P.disc(img, 16, 16, 11.5, P.sphere_shade(pal))
    # 오로라 띠
    band = [P.hx('#E8FFE8'), P.hx('#8DF5C8'), P.hx('#B48BF5')]
    for y in range(6, 26):
        for x in range(6, 26):
            if P.in_disc(x, y, 16, 16, 11.2):
                wave = math.sin(x * 0.35) * 2.2 + 13
                if abs(y - wave) < 1.3:
                    P.put(img, x, y, band[(x // 3) % len(band)])
    return img


def planet_ach_comet():
    img = P.new_canvas()
    # 꼬리
    tail_pal = [P.hx('#FFF2B2'), P.hx('#7AD4F5'), P.hx('#3E82BA')]
    for i in range(16):
        tx = 18 + i
        ty = 14 - int(i * 0.55)
        w = max(1, 5 - i // 3)
        for dy in range(-w, w + 1):
            c = tail_pal[min(2, abs(dy) // 2 + i // 6)]
            P.put(img, tx, ty + dy, c)
    # 행성 본체
    pal = [P.hx('#FFF6D6'), P.hx('#9FE4FF'), P.hx('#4AA3DF'), P.hx('#275A94')]
    P.disc(img, 13, 18, 8.8, P.sphere_shade(pal))
    return img


def planet_ach_chrono():
    img = P.new_canvas()
    pal = [P.hx('#FFF1C7'), P.hx('#F2C56B'), P.hx('#C78836'), P.hx('#7A4B1A')]
    P.disc(img, 16, 16, 11.5, P.sphere_shade(pal))
    face = [P.hx('#FFFDF6'), P.hx('#F0DFBB'), P.hx('#D2B888')]
    P.disc(img, 16, 16, 8.2, P.sphere_shade(face))
    hand = P.hx('#3A2C21')
    P.polyline(img, [(16, 16), (16, 10)], hand, thick=2)
    P.polyline(img, [(16, 16), (21, 16)], hand, thick=2)
    return img


def planet_ach_crown():
    img = P.new_canvas()
    pal = [P.hx('#FBE3F2'), P.hx('#D493EA'), P.hx('#8E52B8'), P.hx('#4E2873')]
    P.disc(img, 16, 18, 10.2, P.sphere_shade(pal))
    # 위쪽 도트 왕관
    crown_light = P.hx('#FFF0A6')
    crown_base = P.hx('#E9B44C')
    crown_dark = P.hx('#9E6A1A')
    rows = [
        'XX....XX....XX',
        'XX...XXXX...XX',
        'XXX..XXXX..XXX',
        'XXXXXXXXXXXXXX',
        'XXXXXXXXXXXXXX',
    ]
    for dy, row in enumerate(rows):
        for dx, ch in enumerate(row):
            if ch == 'X':
                c = crown_light if dy == 0 else (crown_dark if dy == 4 else crown_base)
                P.put(img, 9 + dx, 4 + dy, c)
    return img


ASSETS = {
    'sticker_ach_sprout.png': sticker_ach_sprout,
    'sticker_ach_medal.png': sticker_ach_medal,
    'sticker_ach_spark.png': sticker_ach_spark,
    'sticker_ach_cloud.png': sticker_ach_cloud,
    'sticker_ach_prism.png': sticker_ach_prism,
    'sticker_ach_tomato.png': sticker_ach_tomato,
    'sticker_ach_ribbon.png': sticker_ach_ribbon,
    'sticker_ach_trophy.png': sticker_ach_trophy,
    'planet_ach_aurora.png': planet_ach_aurora,
    'planet_ach_comet.png': planet_ach_comet,
    'planet_ach_chrono.png': planet_ach_chrono,
    'planet_ach_crown.png': planet_ach_crown,
}


def export_mobile_art(images):
    # 같은 색의 가로 구간을 묶어 앱에서 실제 화면 픽셀 경계에 맞춰 그린다.
    out = ROOT / 'mobile' / 'src' / 'assets' / 'pixel' / 'rewards.generated.ts'
    lines = [
        '// frontend/scripts/sprites/gen_achievements.py에서 생성',
        'export type RewardArt = { grid: number; layers: Record<string, [number, number, number][]> };',
        '',
        'export const REWARD_ART = {',
    ]
    for name, img in images.items():
        code = Path(name).stem.replace('_', '.')
        layers = {}
        for y in range(img.height):
            x = 0
            while x < img.width:
                color = img.getpixel((x, y))
                end = x + 1
                while end < img.width and img.getpixel((end, y)) == color:
                    end += 1
                if color[3]:
                    assert color[3] == 255
                    layers.setdefault('#%02X%02X%02X' % color[:3], []).append([x, y, end])
                x = end
        lines.append(f"  '{code}': {{ grid: {img.width}, layers: {{")
        for color, runs in layers.items():
            lines.append(f"    '{color}': {json.dumps(runs, separators=(',', ':'))},")
        lines.append('  } },')
    lines.append('} satisfies Record<string, RewardArt>;')
    out.write_text('\n'.join(lines) + '\n', encoding='utf8')


def main():
    FE_DIR.mkdir(parents=True, exist_ok=True)
    MO_DIR.mkdir(parents=True, exist_ok=True)
    images = {name: fn() for name, fn in ASSETS.items()}
    export_mobile_art(images)
    for name, img in images.items():
        img.save(FE_DIR / name)
        img.save(MO_DIR / name)
        print(f'generated {name} ({img.width}x{img.height})')


if __name__ == '__main__':
    main()
