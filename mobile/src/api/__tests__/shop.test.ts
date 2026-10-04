import { equipItem, purchaseItem } from '../shop';
import { api } from '../client';

jest.mock('../client', () => ({ api: { post: jest.fn(), put: jest.fn() } }));
const mockedApi = api as jest.Mocked<typeof api>;

beforeEach(() => {
  jest.clearAllMocks();
  mockedApi.post.mockResolvedValue({ data: { message: 'ok', remainingCoins: 400, equipped: true } });
  mockedApi.put.mockResolvedValue({});
});

it('선택한 외형을 구매와 장착 요청에 전달한다', async () => {
  await purchaseItem('station.cat', 'black');
  await equipItem('station.dog', 'akita');
  expect(mockedApi.post).toHaveBeenCalledWith('/shop/purchase', { code: 'station.cat', variant: 'black' });
  expect(mockedApi.put).toHaveBeenCalledWith('/shop/equip', { code: 'station.dog', variant: 'akita' });
});

it('외형을 생략한 요청은 기존 code 본문만 보낸다', async () => {
  await purchaseItem('station.hamster');
  await equipItem('station.mint');
  expect(mockedApi.post).toHaveBeenCalledWith('/shop/purchase', { code: 'station.hamster' });
  expect(mockedApi.put).toHaveBeenCalledWith('/shop/equip', { code: 'station.mint' });
});
