# -*- coding: utf-8 -*-
"""도스이야기 굵은체(DOSIyagiBoldface) 서브셋 생성기 — 대시보드 '하루 제목' 전용.

원본(저장소에 넣지 않음, MIT): https://github.com/hurss/fonts  (DOSIyagiBoldface.ttf)
원본 SHA-256: 5548a69b50b9396b0d9c8141667ea8b8208ed61071aa9756e02a4e0f0d5c26f4
글자 범위: KS X 1001 한글 2,350자 + ASCII(0x20-0x7E) + 구두점 ·…“”‘’!?~,.
  (docs/performance/2026-07-12-frontend-first-load.md의 기존 서브셋과 같은 범위)

필요 패키지(저장소 밖 로컬 venv에서만): fonttools, brotli
실행: python subset_dos_iyagi.py <원본.ttf>   (어느 위치에서든, 저장소 루트는 이 파일 위치로 계산)
산출물: frontend/public/fonts/DOSIyagiBoldface.subset.woff2, mobile/assets/fonts/DOSIyagiBoldface.subset.ttf
"""
import hashlib
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

EXPECTED_SHA256 = "5548a69b50b9396b0d9c8141667ea8b8208ed61071aa9756e02a4e0f0d5c26f4"
ROOT = Path(__file__).resolve().parents[3]
OUT_WEB = ROOT / "frontend/public/fonts/DOSIyagiBoldface.subset.woff2"
OUT_APP = ROOT / "mobile/assets/fonts/DOSIyagiBoldface.subset.ttf"


def charset() -> str:
    hangul = []
    for hi in range(0xB0, 0xC9):
        for lo in range(0xA1, 0xFF):
            try:
                hangul.append(bytes([hi, lo]).decode("euc-kr"))
            except UnicodeDecodeError:
                pass
    ascii_ = "".join(chr(c) for c in range(0x20, 0x7F))
    return "".join(hangul) + ascii_ + "·…“”‘’!?~,."


def run(src: Path, out: Path, flavor, text: str) -> None:
    opts = subset.Options()
    opts.flavor = flavor
    opts.layout_features = ["*"]
    opts.notdef_outline = True
    font = subset.load_font(str(src), opts)
    sub = subset.Subsetter(opts)
    sub.populate(text=text)
    sub.subset(font)
    out.parent.mkdir(parents=True, exist_ok=True)
    subset.save_font(font, str(out), opts)


def main() -> None:
    src = Path(sys.argv[1])
    digest = hashlib.sha256(src.read_bytes()).hexdigest()
    if digest != EXPECTED_SHA256:
        sys.exit(f"원본 SHA-256 불일치: {digest}")
    text = charset()
    run(src, OUT_WEB, "woff2", text)
    run(src, OUT_APP, None, text)
    cmap = TTFont(str(OUT_APP)).getBestCmap()
    missing = sorted({c for c in text if ord(c) not in cmap})
    print(f"요청 {len(set(text))}자, 누락 {len(missing)}자")
    print("누락:", "".join(missing))
    print(f"woff2 {OUT_WEB.stat().st_size} B, ttf {OUT_APP.stat().st_size} B")


if __name__ == "__main__":
    main()
