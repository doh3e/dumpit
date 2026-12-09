function channels(hex: string): number[] {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

/** CSS `color-mix(in srgb, a t, b)` — 채널마다 a×t + b×(1−t)를 반올림한다(웹 pixelParts.test.js mix와 같은 식) */
export function mixHex(a: string, b: string, t: number): string {
  const [A, B] = [channels(a), channels(b)];
  return `#${A.map((v, i) => Math.round(v * t + B[i] * (1 - t)).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}
