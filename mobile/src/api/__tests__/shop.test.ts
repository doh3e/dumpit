import { equipItem, purchaseItem } from '../shop';
import { api } from '../client';

jest.mock('../client', () => ({ api: { post: jest.fn(), put: jest.fn() } }));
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
