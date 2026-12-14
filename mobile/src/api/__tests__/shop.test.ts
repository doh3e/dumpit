import { equipItem, fetchOwnedStickers, purchaseItem } from '../shop';
import { api } from '../client';

jest.mock('../client', () => ({ api: { get: jest.fn(), post: jest.fn(), put: jest.fn() } }));
const mockedApi = api as jest.Mocked<typeof api>;

beforeEach(() => {
  jest.clearAllMocks();
  mockedApi.post.mockResolvedValue({ data: { message: 'ok', remainingCoins: 400, equipped: true } });
  mockedApi.put.mockResolvedValue({});
});

it('구매와 장착 요청 본문은 code뿐이다', async () => {
  // 추가 인자가 있어도 본문에 실리지 않아야 한다
  await (purchaseItem as (...args: unknown[]) => Promise<unknown>)('bg.ocean', 'extra');
  await (equipItem as (...args: unknown[]) => Promise<unknown>)('bg.rose', 'extra');
  expect(mockedApi.post).toHaveBeenCalledWith('/shop/purchase', { code: 'bg.ocean' });
  expect(mockedApi.put).toHaveBeenCalledWith('/shop/equip', { code: 'bg.rose' });
});

it('fetchOwnedStickers는 상점 보유 스티커와 업적 전용 ownedStickers를 중복 없이 병합한다', async () => {
  mockedApi.get.mockResolvedValueOnce({
    data: {
      coinBalance: 100,
      items: [
        { code: 'sticker.star', type: 'STICKER', slot: null, name: '별', description: '', price: 30, tier: 'COLOR', owned: true, equipped: false },
        { code: 'sticker.heart', type: 'STICKER', slot: null, name: '하트', description: '', price: 30, tier: 'COLOR', owned: false, equipped: false },
        { code: 'bg.ocean', type: 'THEME', slot: 'BACKGROUND', name: '오션', description: '', price: 100, tier: 'COLOR', owned: true, equipped: true },
      ],
      ownedStickers: ['sticker.star', 'sticker.ach.sprout', 'sticker.ach.trophy'],
    },
  });

  const result = await fetchOwnedStickers();
  expect(mockedApi.get).toHaveBeenCalledWith('/shop/catalog');
  expect(result).toEqual(['sticker.star', 'sticker.ach.sprout', 'sticker.ach.trophy']);
});
