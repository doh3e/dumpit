/** 코드→스프라이트 (웹 shop/registry.js STICKER_SPRITES 이식). 에셋은 frontend에서 복사 */
import { REWARD_ART } from '../assets/pixel/rewards.generated';
import type { SpriteEntry } from '../shop/spriteRegistry';

export const STICKER_SPRITES: Record<string, SpriteEntry> = {
  'sticker.heart': { name: '하트', img: require('../../assets/shop/sticker_heart.png') },
  'sticker.important': { name: '중요', img: require('../../assets/shop/sticker_important.png') },
  'sticker.star': { name: '별', img: require('../../assets/shop/sticker_star.png') },
  'sticker.fire': { name: '불꽃', img: require('../../assets/shop/sticker_fire.png') },
  'sticker.check': { name: '체크', img: require('../../assets/shop/sticker_check.png') },
  'sticker.circle': { name: '동그라미', img: require('../../assets/shop/sticker_circle.png') },
  'sticker.cross': { name: '엑스', img: require('../../assets/shop/sticker_cross.png') },
  'sticker.clover': { name: '네잎클로버', img: require('../../assets/shop/sticker_clover.png') },
  // 업적 전용 스티커 8종 (상점 미판매)
  'sticker.ach.sprout': { art: REWARD_ART['sticker.ach.sprout'], name: '새싹 배지', img: require('../../assets/shop/sticker_ach_sprout.png') },
  'sticker.ach.medal': { art: REWARD_ART['sticker.ach.medal'], name: '백 개 메달', img: require('../../assets/shop/sticker_ach_medal.png') },
  'sticker.ach.spark': { art: REWARD_ART['sticker.ach.spark'], name: '주간 불꽃', img: require('../../assets/shop/sticker_ach_spark.png') },
  'sticker.ach.cloud': { art: REWARD_ART['sticker.ach.cloud'], name: '생각 구름', img: require('../../assets/shop/sticker_ach_cloud.png') },
  'sticker.ach.prism': { art: REWARD_ART['sticker.ach.prism'], name: '프리즘', img: require('../../assets/shop/sticker_ach_prism.png') },
  'sticker.ach.tomato': { art: REWARD_ART['sticker.ach.tomato'], name: '황금 토마토', img: require('../../assets/shop/sticker_ach_tomato.png') },
  'sticker.ach.ribbon': { art: REWARD_ART['sticker.ach.ribbon'], name: '리본', img: require('../../assets/shop/sticker_ach_ribbon.png') },
  'sticker.ach.trophy': { art: REWARD_ART['sticker.ach.trophy'], name: '트로피', img: require('../../assets/shop/sticker_ach_trophy.png') },
};
