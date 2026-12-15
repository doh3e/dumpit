/** 웹 frontend/src/shop/registry.js의 PLANET 이식 — 웹 registry.js와 동기화 필수.
 *  frames/fps 메타가 있으면 가로 프레임 시트 — PixelSprite가 스텝 재생. */
import { REWARD_ART, type RewardArt } from '../assets/pixel/rewards.generated';

export type SpriteEntry = { name: string; img: number; art?: RewardArt; frames?: number; fps?: number };

export const PLANET_SPRITES: Record<string, SpriteEntry> = {
  default: { name: '기본 행성', img: require('../../assets/shop/planet_default.png') },
  'planet.crimson': { name: '진홍 행성', img: require('../../assets/shop/planet_crimson.png') },
  'planet.ice': { name: '얼음 행성', img: require('../../assets/shop/planet_ice.png') },
  'planet.ringed': { name: '고리 행성', img: require('../../assets/shop/planet_ringed.png') },
  'planet.moon': { name: '달', img: require('../../assets/shop/planet_moon.png') },
  'planet.ocean': { name: '바다 행성', img: require('../../assets/shop/planet_ocean.png') },
  'planet.sprout': { name: '식물 행성', img: require('../../assets/shop/planet_sprout.png') },
  'planet.earth': { name: '지구', img: require('../../assets/shop/planet_earth.png') },
  'planet.jupiter': { name: '목성', img: require('../../assets/shop/planet_jupiter.png') },
  'planet.blossom': { name: '꽃 행성', img: require('../../assets/shop/planet_blossom.png') },
  'planet.candy': { name: '사탕 행성', img: require('../../assets/shop/planet_candy.png') },
  'planet.galaxy': { name: '나선 은하', img: require('../../assets/shop/planet_galaxy.png') },
  'planet.whale': { name: '우주 고래', img: require('../../assets/shop/planet_whale.png'), frames: 8, fps: 5 },
  'planet.sun': { name: '태양', img: require('../../assets/shop/planet_sun.png'), frames: 8, fps: 5 },
  'planet.blackhole': { name: '블랙홀', img: require('../../assets/shop/planet_blackhole.png'), frames: 8, fps: 5 },
  // 업적 전용 행성 4종 (상점 미판매)
  'planet.ach.aurora': { art: REWARD_ART['planet.ach.aurora'], name: '오로라 행성', img: require('../../assets/shop/planet_ach_aurora.png') },
  'planet.ach.comet': { art: REWARD_ART['planet.ach.comet'], name: '혜성 행성', img: require('../../assets/shop/planet_ach_comet.png') },
  'planet.ach.chrono': { art: REWARD_ART['planet.ach.chrono'], name: '시계 행성', img: require('../../assets/shop/planet_ach_chrono.png') },
  'planet.ach.crown': { art: REWARD_ART['planet.ach.crown'], name: '왕관 행성', img: require('../../assets/shop/planet_ach_crown.png') },
};

export function spriteFor(registry: Record<string, SpriteEntry>, code: string | undefined | null): SpriteEntry {
  return (code && registry[code]) || registry.default;
}
