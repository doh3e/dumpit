// 모바일 crispDp(mobile/src/components/common/PixelGlyph.tsx)와 같은 식이어야 한다.
// 칸 경계를 물리 픽셀에 맞춰야 데스크톱 줌 0.9·OS 125%/150% 배율에서도 도트가 번지지 않는다.
export function crispPx(base, grid, dpr) {
  return grid * Math.max(1, Math.round((base * dpr) / grid)) / dpr
}
