import { mixHex } from '../mix';

describe('mixHex', () => {
  it('CSS color-mix(in srgb)처럼 채널마다 반올림해 대문자 #RRGGBB를 낸다', () => {
    expect(mixHex('#F2E9D8', '#2B2442', 0.5)).toBe('#8F878D');
    expect(mixHex('#000000', '#FFFFFF', 0.5)).toBe('#808080');
  });

  it('t = 1이면 첫 색 그대로', () => {
    expect(mixHex('#D13F30', '#3A2C21', 1)).toBe('#D13F30');
  });
});
