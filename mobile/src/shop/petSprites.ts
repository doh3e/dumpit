import gallery from '../../assets/shop/pets/gallery.json';
import type { SpriteEntry } from './spriteRegistry';

const images: Record<string, number> = {
  'cat-1-idle.png': require('../../assets/shop/pets/cat-1-idle.png'),
  'cat-1-licking-1.png': require('../../assets/shop/pets/cat-1-licking-1.png'),
  'cat-2-idle.png': require('../../assets/shop/pets/cat-2-idle.png'),
  'cat-2-licking-1.png': require('../../assets/shop/pets/cat-2-licking-1.png'),
  'cat-3-idle.png': require('../../assets/shop/pets/cat-3-idle.png'),
  'cat-3-licking-1.png': require('../../assets/shop/pets/cat-3-licking-1.png'),
  'cat-4-idle.png': require('../../assets/shop/pets/cat-4-idle.png'),
  'cat-4-licking-1.png': require('../../assets/shop/pets/cat-4-licking-1.png'),
  'cat-5-idle.png': require('../../assets/shop/pets/cat-5-idle.png'),
  'cat-5-licking-1.png': require('../../assets/shop/pets/cat-5-licking-1.png'),
  'cat-6-idle.png': require('../../assets/shop/pets/cat-6-idle.png'),
  'cat-6-licking-1.png': require('../../assets/shop/pets/cat-6-licking-1.png'),
  'golden-retriever-idle.png': require('../../assets/shop/pets/golden-retriever-idle.png'),
  'golden-retriever-bark.png': require('../../assets/shop/pets/golden-retriever-bark.png'),
  'akita-idle.png': require('../../assets/shop/pets/akita-idle.png'),
  'akita-bark.png': require('../../assets/shop/pets/akita-bark.png'),
  'great-dane-idle.png': require('../../assets/shop/pets/great-dane-idle.png'),
  'great-dane-bark.png': require('../../assets/shop/pets/great-dane-bark.png'),
  'schnauzer-idle.png': require('../../assets/shop/pets/schnauzer-idle.png'),
  'schnauzer-bark.png': require('../../assets/shop/pets/schnauzer-bark.png'),
  'saint-bernard-idle.png': require('../../assets/shop/pets/saint-bernard-idle.png'),
  'saint-bernard-bark.png': require('../../assets/shop/pets/saint-bernard-bark.png'),
  'siberian-husky-idle.png': require('../../assets/shop/pets/siberian-husky-idle.png'),
  'siberian-husky-bark.png': require('../../assets/shop/pets/siberian-husky-bark.png'),
  'bunny-idle.png': require('../../assets/shop/pets/bunny-idle.png'),
  'bunny-walk.png': require('../../assets/shop/pets/bunny-walk.png'),
  'squirrel-idle.png': require('../../assets/shop/pets/squirrel-idle.png'),
  'squirrel-run.png': require('../../assets/shop/pets/squirrel-run.png'),
};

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
  const [left, top, right, bottom] = sprite.box;
  return {
    name: pet.name,
    img: images[sprite.file],
    frames: sprite.frames,
    fps: 5,
    cell: sprite.cell,
    box: [left, top, right, bottom],
  };
}
