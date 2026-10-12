import { isPetStation, petSpriteFor } from '../petSprites';
import { PLANET_SPRITES, STATION_SPRITES, spriteFor } from '../spriteRegistry';
import gallery from '../../../assets/shop/pets/gallery.json';
import { PET_FRAMES } from '../petFrames';

describe('동물 정거장 외형', () => {
  it.each([
    ['station.cat', 'ginger', '치즈 고양이'],
    ['station.cat', 'black', '검정 고양이'],
    ['station.cat', 'gray', '회색 고양이'],
    ['station.cat', 'brown', '갈색 고양이'],
    ['station.cat', 'white', '흰색 고양이'],
    ['station.cat', 'gray-tabby', '회색 줄무늬 고양이'],
    ['station.dog', 'golden-retriever', '골든 리트리버'],
    ['station.dog', 'akita', '아키타'],
    ['station.dog', 'great-dane', '그레이트 데인'],
    ['station.dog', 'schnauzer', '슈나우저'],
    ['station.dog', 'saint-bernard', '세인트 버나드'],
    ['station.dog', 'siberian-husky', '시베리안 허스키'],
  ])('%s의 %s를 서버 외형 키로 조회한다', (code, variant, name) => {
    expect(petSpriteFor(code, variant)).toEqual(expect.objectContaining({
      name, frames: 10, fps: 5, img: expect.anything(),
    }));
    expect(petSpriteFor(code, variant, 'action')).toEqual(expect.objectContaining({
      name, frames: code === 'station.cat' ? 5 : 3, fps: 5, img: expect.anything(),
    }));
  });

  it.each([undefined, null, 'unknown', '__proto__', 'constructor', 'toString'])('외형 %s는 종별 기본 외형으로 복원한다', (variant) => {
    expect(petSpriteFor('station.cat', variant)).toEqual(expect.objectContaining({
      name: '치즈 고양이', cell: 50, box: [14, 18, 35, 32], frames: 10,
    }));
    expect(petSpriteFor('station.dog', variant)).toEqual(expect.objectContaining({
      name: '골든 리트리버', cell: 100, box: [34, 39, 67, 61], frames: 10,
    }));
  });

  it('기존 햄스터 코드는 토끼를 표시하고 다람쥐는 별도 코드를 사용한다', () => {
    expect(petSpriteFor('station.hamster')).toEqual(expect.objectContaining({
      name: '회색 토끼', frames: 2, cell: 64, box: [20, 21, 42, 40],
    }));
    expect(petSpriteFor('station.hamster', null, 'action')).toEqual(expect.objectContaining({
      name: '회색 토끼', frames: 4, cell: 64, box: [19, 19, 43, 40],
    }));
    expect(petSpriteFor('station.squirrel')).toEqual(expect.objectContaining({
      name: '다람쥐', frames: 2, cell: 64, box: [18, 16, 40, 32],
    }));
    expect(petSpriteFor('station.squirrel', null, 'action')).toEqual(expect.objectContaining({
      name: '다람쥐', frames: 3, cell: 64, box: [16, 12, 46, 32],
    }));
  });

  it('동물 외 정거장과 행성은 기존 레지스트리를 사용한다', () => {
    for (const code of ['station.mint', 'planet.sun', '', 'constructor', '__proto__']) {
      expect(isPetStation(code)).toBe(false);
      expect(petSpriteFor(code)).toBeUndefined();
    }
    for (const code of ['station.cat', 'station.dog', 'station.hamster', 'station.squirrel']) {
      expect(isPetStation(code)).toBe(true);
    }
    expect(spriteFor(STATION_SPRITES, 'station.mint').name).toBe('민트 정거장');
    expect(spriteFor(PLANET_SPRITES, 'planet.whale')).toEqual(expect.objectContaining({ frames: 8, fps: 5 }));
    expect(spriteFor(STATION_SPRITES, undefined)).toBe(STATION_SPRITES.default);
  });

  it('기존 정거장 조회도 새 동물 원본의 기본 외형으로 연결한다', () => {
    expect(spriteFor(STATION_SPRITES, 'station.cat')).toEqual(petSpriteFor('station.cat'));
    expect(spriteFor(STATION_SPRITES, 'station.dog')).toEqual(petSpriteFor('station.dog'));
    expect(spriteFor(STATION_SPRITES, 'station.hamster')).toEqual(petSpriteFor('station.hamster'));
    expect(spriteFor(STATION_SPRITES, 'station.squirrel')).toEqual(petSpriteFor('station.squirrel'));
  });

  it('14종의 28동작은 원본 좌표와 5fps를 보존하며 해당 파생 프레임을 반환한다', () => {
    const variants: Record<string, [string, string | null]> = {
      C1: ['station.cat', 'ginger'], C2: ['station.cat', 'black'], C3: ['station.cat', 'gray'],
      C4: ['station.cat', 'brown'], C5: ['station.cat', 'white'], C6: ['station.cat', 'gray-tabby'],
      D1: ['station.dog', 'golden-retriever'], D2: ['station.dog', 'akita'], D3: ['station.dog', 'great-dane'],
      D4: ['station.dog', 'schnauzer'], D5: ['station.dog', 'saint-bernard'], D6: ['station.dog', 'siberian-husky'],
      S1: ['station.hamster', null], S2: ['station.squirrel', null],
    };
    for (const pet of gallery) {
      for (const action of ['idle', 'action'] as const) {
        const [code, variant] = variants[pet.id];
        const sprite = petSpriteFor(code, variant, action)!;
        const expected = PET_FRAMES[pet[action].file];
        expect(sprite.frameImages).toBe(expected);
        expect(sprite.frameImages).toHaveLength(pet[action].frames);
        expect(sprite.img).toBe(expected[0]);
        expect(sprite).toEqual(expect.objectContaining({
          cell: pet[action].cell, box: pet[action].box, frames: pet[action].frames, fps: 5,
        }));
      }
    }
    expect(spriteFor(PLANET_SPRITES, 'planet.whale').frameImages).toBeUndefined();
    expect(spriteFor(STATION_SPRITES, 'station.mint').frameImages).toBeUndefined();
  });
});
