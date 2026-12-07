import gallery from '../../assets/shop/pets/gallery.json';
import { PET_FRAMES } from './petFrames';
import type { SpriteEntry } from './spriteRegistry';

const stations: Record<string, { default: string; variants: Record<string, string> }> = {
  'station.cat': {
    default: 'C1',
    variants: { ginger: 'C1', black: 'C2', gray: 'C3', brown: 'C4', white: 'C5', 'gray-tabby': 'C6' },
  },
  'station.dog': {
    default: 'D1',
    variants: {
      'golden-retriever': 'D1', akita: 'D2', 'great-dane': 'D3',
      schnauzer: 'D4', 'saint-bernard': 'D5', 'siberian-husky': 'D6',
    },
  },
  'station.hamster': { default: 'S1', variants: {} },
  'station.squirrel': { default: 'S2', variants: {} },
};
const pets = Object.fromEntries(gallery.map((pet) => [pet.id, pet]));

export function isPetStation(code: string): boolean {
  return Object.hasOwn(stations, code);
}

export function petSpriteFor(
  code: string,
  variant?: string | null,
  action: 'idle' | 'action' = 'idle',
): SpriteEntry | undefined {
  if (!isPetStation(code)) return undefined;
  const station = stations[code];
  const id = variant && Object.hasOwn(station.variants, variant) ? station.variants[variant] : station.default;
  const pet = pets[id];
  const sprite = pet[action];
  const frameImages = PET_FRAMES[sprite.file];
  const [left, top, right, bottom] = sprite.box;
  return {
    name: pet.name,
    img: frameImages[0],
    frameImages,
    frames: sprite.frames,
    fps: 5,
    cell: sprite.cell,
    box: [left, top, right, bottom],
  };
}
