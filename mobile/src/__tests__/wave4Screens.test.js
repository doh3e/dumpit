const { afterEach, beforeEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');
const {
  ActivityIndicator,
  BackHandler,
  Linking,
  Modal,
  StyleSheet,
  Text,
  TextInput,
} = require('react-native');

let mockTheme;
let mockParams = {};
let mockNoticeQueryResult;
let mockNoticeDetailQueryResult;
let mockSignInWithGoogle;
let mockSubmitInquiry;
let mockFetchUnreadNotices;
let mockMarkNoticeRead;
const mockPush = jest.fn();
const mockBack = jest.fn();
const mockDismissTo = jest.fn();
const mockToastShow = jest.fn();
const mockToastError = jest.fn();
const mockConfirm = jest.fn();
const mockAnnounce = jest.fn();
const mockGetQueriesData = jest.fn(() => []);

jest.mock('@gorhom/bottom-sheet', () => {
  const { TextInput: RNTextInput } = require('react-native');
  return { BottomSheetTextInput: RNTextInput };
});
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 16, left: 0 }),
}));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 360, height: 780, scale: 3, fontScale: 1 }),
}));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('expo-router', () => ({
  router: {
    push: (...args) => mockPush(...args),
    back: (...args) => mockBack(...args),
    dismissTo: (...args) => mockDismissTo(...args),
  },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ getQueriesData: (...args) => mockGetQueriesData(...args) }),
  useQuery: (opts) => {
    const key = Array.isArray(opts.queryKey) ? opts.queryKey[0] : '';
    if (key === 'notice-detail') return mockNoticeDetailQueryResult;
    return mockNoticeQueryResult;
  },
}));
jest.mock('../theme/useTheme', () => ({ useTheme: () => mockTheme }));
jest.mock('../auth/AuthContext', () => ({
  useAuth: () => ({ signInWithGoogle: (...args) => mockSignInWithGoogle(...args) }),
}));
jest.mock('../auth/accountKey', () => ({
  useOptionalAccountKey: () => 'tester@example.com',
}));
jest.mock('../components/common/ToastProvider', () => ({
  useToast: () => ({ show: (...args) => mockToastShow(...args), error: (...args) => mockToastError(...args) }),
}));
jest.mock('../components/common/ConfirmDialogProvider', () => ({
  useConfirm: () => (...args) => mockConfirm(...args),
}));
jest.mock('../a11y/announce', () => ({
  announce: (...args) => mockAnnounce(...args),
}));
jest.mock('../hooks/useAccessibilityFlag', () => ({
  useReduceMotion: () => true,
}));
jest.mock('../api/notices', () => ({
  fetchNotices: jest.fn(),
  fetchUnreadNotices: (...args) => mockFetchUnreadNotices(...args),
  markNoticeRead: (...args) => mockMarkNoticeRead(...args),
}));
jest.mock('../api/inquiry', () => ({
  INQUIRY_LIMITS: { subject: 200, message: 3000 },
  submitInquiry: (...args) => mockSubmitInquiry(...args),
}));

const { GoogleSignInError } = require('../api/errors');
const { composeTheme } = require('../theme/compose');
const { contrastRatio } = require('../theme/contrast');
const { resolveFonts } = require('../theme/typography');
const { default: PixelFrame } = require('../components/common/PixelFrame');
const { default: PixelButton } = require('../components/common/PixelButton');
const { default: PixelDots } = require('../components/common/PixelDots');
const { PixelLoadingDots } = require('../components/common/PixelLoadingDots');
const { GoogleGIcon } = require('../components/common/GoogleGIcon');
const { flowHeight, linesHeight } = require('../test/rowPitch');
const { buttonInset } = require('../test/frameGap');
const { clearAllFormDrafts, readFormDraft, writeFormDraft } = require('../draft/formDraft');
const { clearNoticeCacheForTest, rememberNotice } = require('../notices/noticeHelpers');
const {
  APP_TOUR_STEPS,
  finishHomeTour,
  resetTourStoreForTest,
  startHomeTour,
} = require('../tour/tourStore');

const NoticesScreen = require('../../app/notices').default;
const NoticeViewScreen = require('../../app/notice-view').default;
const { NoticePopup } = require('../components/notice/NoticePopup');
const HelpScreen = require('../../app/help').default;
const HelpViewScreen = require('../../app/help-view').default;
const LoginScreenModule = require('../../app/login');
const LoginScreen = LoginScreenModule.default;
const { NIGHT_SKY } = LoginScreenModule;
const InquiryScreen = require('../../app/inquiry').default;
const { HomeTourOverlay } = require('../components/tour/HomeTourOverlay');

global.IS_REACT_ACT_ENVIRONMENT = true;

const textOf = (node) => [].concat(node.props.children)
  .map((c) => (typeof c === 'string' || typeof c === 'number' ? String(c) : (c && c.props ? textOf(c) : '')))
  .join('');
const allTexts = (tree) => tree.root.findAllByType(Text).map(textOf);
const flat = (node) => StyleSheet.flatten(node.props.style) || {};

function pressables(tree, match) {
  const hit = (n) => typeof n.type !== 'string' && 'onPress' in n.props && match(n);
  return tree.root.findAll((n) => hit(n) && !(n.parent && hit(n.parent)));
}
const byLabel = (tree, label) => {
  const found = pressables(tree, (n) => n.props.accessibilityLabel === label)[0];
  if (!found) throw new Error(`Button "${label}" not found`);
  return found;
};

let mounted = [];
async function render(element) {
  let tree;
  await act(async () => { tree = create(element); });
  await act(async () => { await Promise.resolve(); });
  mounted.push(tree);
  return tree;
}

const SAMPLE_PINNED = {
  noticeId: 'n-pin',
  title: '덤핏 베타 서비스 운영 안내',
  content: '베타 안내 본문입니다.',
  pinned: true,
  popup: false,
  publishAt: '2026-08-01T09:00:00',
  createdAt: '2026-08-01T09:00:00',
  updatedAt: '2026-08-01T09:00:00',
};

const SAMPLE_REGULAR = {
  noticeId: 'n-reg',
  title: '도트 리디자인 업데이트 안내',
  content: '업데이트 **본문**입니다.',
  pinned: false,
  popup: true,
  publishAt: '2026-12-10T10:00:00',
  createdAt: '2026-12-10T10:00:00',
  updatedAt: '2026-12-11T12:00:00',
};

beforeEach(() => {
  mockTheme = { ...composeTheme('light', null, { highContrast: false }), fonts: resolveFonts(false), scheme: 'light' };
  mockParams = {};
  mockPush.mockReset();
  mockBack.mockReset();
  mockDismissTo.mockReset();
  mockToastShow.mockReset();
  mockToastError.mockReset();
  mockConfirm.mockReset().mockResolvedValue(true);
  mockAnnounce.mockReset();
  mockGetQueriesData.mockReset().mockReturnValue([]);
  mockSignInWithGoogle = jest.fn().mockResolvedValue(undefined);
  mockSubmitInquiry = jest.fn().mockResolvedValue(undefined);
  mockFetchUnreadNotices = jest.fn().mockResolvedValue([]);
  mockMarkNoticeRead = jest.fn().mockResolvedValue(undefined);
  clearNoticeCacheForTest();
  clearAllFormDrafts('tester@example.com');
  resetTourStoreForTest();
  mockNoticeQueryResult = {
    data: {
      pinned: [SAMPLE_PINNED],
      notices: [SAMPLE_REGULAR],
      page: 0,
      totalPages: 2,
      totalElements: 4,
    },
    isLoading: false,
    isFetching: false,
    isError: false,
    refetch: jest.fn(() => Promise.resolve()),
  };
  mockNoticeDetailQueryResult = {
    data: SAMPLE_REGULAR,
    isLoading: false,
    isFetching: false,
    isError: false,
    refetch: jest.fn(() => Promise.resolve()),
  };
});

afterEach(async () => {
  for (const t of mounted) {
    await act(async () => t.unmount());
  }
  mounted = [];
  jest.restoreAllMocks();
});

describe('공지사항 목록·읽기(notices.tsx · notice-view.tsx)', () => {
  it('고정 공지 우선 + 고정 꼬리표 + 오른쪽 등록일 + 점선 행 + 탭 시 /notice-view 이동(아코디언 없음)', async () => {
    const tree = await render(<NoticesScreen />);
    expect(tree.root.findAllByType(PixelDots).length).toBeGreaterThanOrEqual(2);

    const texts = allTexts(tree);
    expect(texts).toContain('고정');
    expect(texts).toContain('26.08.01');
    expect(texts).toContain('26.12.10');
    expect(texts.indexOf('덤핏 베타 서비스 운영 안내')).toBeLessThan(texts.indexOf('도트 리디자인 업데이트 안내'));
    // 인라인 본문 펼침 없음
    expect(texts.join(' ')).not.toContain('베타 안내 본문입니다.');

    const row = pressables(tree, (n) => n.props.accessibilityLabel?.includes('도트 리디자인 업데이트 안내'))[0];
    await act(async () => row.props.onPress());
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/notice-view', params: { id: 'n-reg' } });
  });

  it('R1: 공지 행은 상자 + 구분선 2 = 한 줄 48, 제목 두 줄 56', async () => {
    const tree = await render(<NoticesScreen />);
    const row = pressables(tree, (n) => n.props.accessibilityLabel?.includes('도트 리디자인 업데이트 안내'))[0];
    const style = flat({ props: { style: row.props.style({ pressed: false }) } });
    const title = row.findAllByType(Text).find((n) => n.props.numberOfLines === 2);
    const line = linesHeight([title]);
    expect(flowHeight(style, line) + 2).toBe(48);
    expect(flowHeight(style, line * 2) + 2).toBe(56);
    expect(style.minHeight).toBeGreaterThanOrEqual(48);
  });

  it('빈·로딩·오류/다시 시도 상태를 모두 렌더링한다', async () => {
    mockNoticeQueryResult = { data: undefined, isLoading: true, isFetching: true, isError: false, refetch: jest.fn() };
    let tree = await render(<NoticesScreen />);
    expect(allTexts(tree)).toContain('불러오는 중');

    mockNoticeQueryResult = {
      data: { pinned: [], notices: [], page: 0, totalPages: 0, totalElements: 0 },
      isLoading: false, isFetching: false, isError: false, refetch: jest.fn(),
    };
    tree = await render(<NoticesScreen />);
    expect(allTexts(tree)).toContain('아직 공지가 없어요.');

    const refetch = jest.fn(() => Promise.resolve());
    mockNoticeQueryResult = { data: undefined, isLoading: false, isFetching: false, isError: true, refetch };
    tree = await render(<NoticesScreen />);
    expect(allTexts(tree)).toContain('공지를 불러오지 못했어요.');
    await act(async () => byLabel(tree, '다시 시도').props.onPress());
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('notice-view.tsx는 등록일·수정일·점선·본문과 오류 재시도를 렌더링한다', async () => {
    rememberNotice(SAMPLE_REGULAR);
    mockParams = { id: 'n-reg' };
    let tree = await render(<NoticeViewScreen />);
    const texts = allTexts(tree);
    expect(texts).toContain('도트 리디자인 업데이트 안내');
    expect(texts).toContain('26.12.10 등록');
    expect(texts).toContain('· 26.12.11 수정');
    expect(tree.root.findAllByType(PixelDots).length).toBeGreaterThanOrEqual(1);

    clearNoticeCacheForTest();
    const refetch = jest.fn(() => Promise.resolve());
    mockNoticeDetailQueryResult = { data: undefined, isLoading: false, isFetching: false, isError: true, refetch };
    tree = await render(<NoticeViewScreen />);
    expect(allTexts(tree)).toContain('공지를 불러오지 못했어요.');
    await act(async () => byLabel(tree, '다시 시도').props.onPress());
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});

describe('업데이트 공지 팝업(NoticePopup.tsx)', () => {
  it('0px PixelFrame 도트 창 + 지난 공지 + [확인]을 표시하고 확인했어요!가 없다', async () => {
    mockFetchUnreadNotices.mockResolvedValue([SAMPLE_REGULAR]);
    const tree = await render(<NoticePopup />);
    const frame = tree.root.findByProps({ testID: 'notice-popup-frame' });
    expect(flat(frame).borderRadius).toBe(0);
    expect(tree.root.findAllByType(PixelDots).length).toBeGreaterThanOrEqual(2);

    const texts = allTexts(tree);
    expect(texts).toContain('공지사항');
    expect(texts).toContain('26.12.10');
    expect(texts).toContain('도트 리디자인 업데이트 안내');
    expect(texts).toContain('지난 공지');
    expect(texts).toContain('확인');
    expect(texts).not.toContain('확인했어요!');

    await act(async () => byLabel(tree, '지난 공지').props.onPress());
    expect(mockMarkNoticeRead).toHaveBeenCalledWith('n-reg');
    expect(mockPush).toHaveBeenCalledWith('/notices');
  });

  it('홈 둘러보기가 활성 중이면 숨기고, 종료되면 즉시 나타난다', async () => {
    startHomeTour();
    mockFetchUnreadNotices.mockResolvedValue([SAMPLE_REGULAR]);
    const tree = await render(<NoticePopup />);
    expect(tree.root.findAllByType(Modal)).toHaveLength(0);

    await act(async () => { finishHomeTour(); });
    expect(tree.root.findAllByType(Modal)).toHaveLength(1);
    expect(allTexts(tree)).toContain('도트 리디자인 업데이트 안내');
  });
});

describe('도움말 목록·읽기(help.tsx · help-view.tsx)', () => {
  it('화면 둘러보기 다시 보기 띠 + 7개 점선 행, 구 기능명/느낌표/확인했어요! 없음', async () => {
    const tree = await render(<HelpScreen />);
    expect(tree.root.findAllByType(PixelDots).length).toBeGreaterThanOrEqual(6);

    const texts = allTexts(tree);
    const joined = texts.join(' ');
    expect(texts).toContain('화면 둘러보기 다시 보기');
    expect(texts).toContain('베타 서비스와 AI 사용량');
    expect(texts).toContain('대시보드');
    expect(texts).toContain('브레인덤프');
    expect(texts).toContain('아이디어');
    expect(texts).toContain('루틴');
    expect(texts).toContain('뽀모도로');
    expect(texts).toContain('마이페이지와 업적');
    expect(joined).not.toContain('확인했어요!');
    expect(joined).not.toContain('아이디어 덤프');
    expect(joined).not.toContain('포모도로');
    expect(joined).not.toContain('하루일과표');
    expect(joined).not.toContain('!');

    await act(async () => byLabel(tree, '화면 둘러보기 다시 보기').props.onPress());
    expect(mockDismissTo).toHaveBeenCalledWith('/(tabs)?tour=1');

    await act(async () => byLabel(tree, '브레인덤프').props.onPress());
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/help-view', params: { id: 'brain-dump' } });
  });

  it('R1: 도움말 행(제목 + 요약 두 줄)은 상자 + 구분선 2 = 56', async () => {
    const tree = await render(<HelpScreen />);
    const row = byLabel(tree, '브레인덤프');
    const style = flat({ props: { style: row.props.style({ pressed: false }) } });
    const textCol = row.findAllByType(Text)[0].parent;
    expect(flowHeight(style, linesHeight(row.findAllByType(Text), flat(textCol).gap)) + 2).toBe(56);
  });

  it('help-view.tsx는 AI 사용량 점선 표(1·1·3·5·5·1점, 일일 총 한도 100점)와 통일된 해요체를 보여준다', async () => {
    mockParams = { id: 'ai' };
    const tree = await render(<HelpViewScreen />);
    const texts = allTexts(tree);
    const joined = texts.join(' ');
    expect(texts).toContain('베타 서비스와 AI 사용량');
    expect(texts).toContain('일일 총 한도');
    expect(texts).toContain('100점');
    expect(texts).toContain('태스크 추가 및 AI 분석');
    expect(texts).toContain('브레인덤프 분석');
    expect(texts).toContain('아이디어 분석');
    expect(texts).toContain('아이디어를 태스크로 변환');
    expect(texts.filter((t) => t === '1점')).toHaveLength(3);
    expect(texts.filter((t) => t === '3점')).toHaveLength(1);
    expect(texts.filter((t) => t === '5점')).toHaveLength(2);
    expect(joined).not.toContain('있습니다');
    expect(joined).not.toContain('!');
  });
});

describe('앱 밤하늘 로그인(login.tsx)', () => {
  it('고정 밤하늘 #1B162C + 정적 별 + Wave 0 카피 + 0px 크림 버튼 + 12px 약관 대비 4.5 이상', async () => {
    const tree = await render(<LoginScreen />);
    const screen = tree.root.findByProps({ testID: 'login-screen' });
    expect(flat(screen).backgroundColor).toBe('#1B162C');
    expect(tree.root.findByProps({ testID: 'login-stars' }).props.children.length).toBeGreaterThan(0);

    const texts = allTexts(tree);
    expect(texts).toContain('머릿속 일을 적으면, 할 일로 정리해 줘요');
    expect(texts).toContain('순서 없이 적은 메모도 마감과 우선순위로 나눠요.');
    expect(texts).toContain('그냥 적어 두기만 하세요');
    expect(texts).toContain('Google로 시작하기');

    const gBtn = tree.root.findByType(PixelButton);
    expect(gBtn.props.size).toBe('lg');
    const gFrame = tree.root.findByType(PixelFrame);
    expect(gFrame.props.color).toBe('#FFFDF6');
    expect(gFrame.findAll((n) => typeof n.type === 'string' && flat(n).backgroundColor === '#FFFDF6').length).toBeGreaterThan(0);
    // 로그인 전 모양: G는 글 왼쪽, 아래 5 받침은 btnDrop
    expect(gFrame.props.drop).toEqual({ color: NIGHT_SKY.btnDrop, height: 5 });
    const gIcon = gFrame.findByType(GoogleGIcon);
    const gLabel = gFrame.findAllByType(Text).find((n) => textOf(n) === 'Google로 시작하기');
    const band = gIcon.parent;
    expect(band.children.indexOf(gIcon)).toBeLessThan(band.children.indexOf(gLabel));
    // 로그인 전 글꼴: 굵은 제목 글꼴(웹 .land-gbtn Galmuri 700과 같다)
    expect(gBtn.props.labelFont).toBe(mockTheme.fonts.displayBold);
    expect(flat(gLabel).fontFamily).toBe(mockTheme.fonts.displayBold);
    const consentNode = tree.root.findAllByType(Text).find((n) => textOf(n).includes('만 14세 이상'));
    expect(flat(consentNode).fontSize).toBeGreaterThanOrEqual(12);
    expect(contrastRatio(NIGHT_SKY.sub, NIGHT_SKY.bg)).toBeGreaterThanOrEqual(4.5);
  });

  it('진행 중에는 원형 스피너 대신 3칸 도트 로딩을, 실패 시 오류 코드 줄을 보존한다', async () => {
    let rejectLogin;
    mockSignInWithGoogle.mockImplementationOnce(() => new Promise((_res, rej) => { rejectLogin = rej; }));
    const tree = await render(<LoginScreen />);

    await act(async () => {
      tree.root.findByType(PixelButton).props.onPress();
    });
    expect(mockSignInWithGoogle).toHaveBeenCalledTimes(1);
    const busyBtn = tree.root.findByType(PixelButton);
    expect(busyBtn.props.busy).toBe(true);
    expect(busyBtn.props.disabled).toBeFalsy();
    expect(tree.root.findAllByType(ActivityIndicator)).toHaveLength(0);
    expect(tree.root.findAllByType(PixelLoadingDots)).toHaveLength(1);
    // 글 자리에 도트만 보이고 단추 전체를 흐리게 하지 않는다
    expect(allTexts(tree)).not.toContain('Google로 시작하기');
    expect(tree.root.findAllByType(GoogleGIcon)).toHaveLength(0);
    expect(flat(tree.root.findByType(PixelFrame)).opacity).toBe(1);

    const err = new GoogleSignInError('10', 'developer error');
    await act(async () => { rejectLogin(err); });
    const texts = allTexts(tree);
    expect(texts).toContain('오류 코드 GSI-10');
  });
});

describe('문의하기 화면(inquiry.tsx)', () => {
  it('별표·빠르게 약속 문구 없이 비제어 ㉯ 입력·3,000 카운터·닫기 경고·임시저장·하단 이메일 한 줄을 제공한다', async () => {
    let backListener = null;
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_ev, fn) => {
      backListener = fn;
      return { remove: jest.fn(() => { backListener = null; }) };
    });

    const tree = await render(<InquiryScreen />);
    const texts = allTexts(tree);
    expect(texts.join(' ')).not.toContain('*');
    expect(texts.join(' ')).not.toContain('빠르게 확인할 수 있어요');
    expect(texts).toContain('0 / 3,000');
    expect(texts).toContain('이메일로 문의');
    // 문의 보내기 → 아래 점선 보이는 간격 24 = 버튼 안쪽 + 본문 gap + 점선 위 여백
    const send = byLabel(tree, '문의 보내기');
    const body = send.parent.parent;
    let scroller = body;
    while (!scroller.props.contentContainerStyle) scroller = scroller.parent;
    const divider = body.children[body.children.indexOf(send.parent) + 1];
    expect(divider.type).toBe(PixelDots);
    expect(buttonInset(send) + StyleSheet.flatten(scroller.props.contentContainerStyle).gap + flat(divider).marginTop).toBe(24);

    const [subjectInput, messageInput] = tree.root.findAllByType(TextInput);
    expect(subjectInput.props.value).toBeUndefined();
    expect(messageInput.props.value).toBeUndefined();

    await act(async () => {
      subjectInput.props.onChangeText('루틴 문의');
      messageInput.props.onChangeText('자세한 상황입니다.');
    });
    expect(allTexts(tree)).toContain('10 / 3,000');
    expect(readFormDraft('tester@example.com', 'inquiry:new')).toEqual({
      subject: '루틴 문의',
      message: '자세한 상황입니다.',
    });

    // 안드로이드 뒤로가기 가로채기 → 닫기 경고 확인창
    mockConfirm.mockResolvedValueOnce(false);
    expect(typeof backListener).toBe('function');
    await act(async () => { backListener(); });
    expect(mockConfirm).toHaveBeenCalledWith(expect.objectContaining({ title: '저장하지 않은 내용' }));
    expect(mockBack).not.toHaveBeenCalled();

    // 전송 성공 → 느낌표 없는 토스트 + 임시저장 삭제
    await act(async () => byLabel(tree, '문의 보내기').props.onPress());
    expect(mockSubmitInquiry).toHaveBeenCalledWith('루틴 문의', '자세한 상황입니다.');
    expect(mockToastShow).toHaveBeenCalledWith('문의를 보냈어요.');
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(readFormDraft('tester@example.com', 'inquiry:new')).toBeNull();
  });

  it('저장된 임시저장이 있으면 DraftRestoredStrip을 표시하고 지우기로 초기화한다', async () => {
    writeFormDraft('tester@example.com', 'inquiry:new', { subject: '복원 제목', message: '복원 내용' });
    const openSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    const tree = await render(<InquiryScreen />);
    expect(allTexts(tree)).toContain('임시저장한 내용을 불러왔어요.');

    await act(async () => byLabel(tree, '임시저장 지우기').props.onPress());
    expect(allTexts(tree)).not.toContain('임시저장한 내용을 불러왔어요.');
    expect(readFormDraft('tester@example.com', 'inquiry:new')).toBeNull();

    const mailLink = pressables(tree, (n) => n.props.accessibilityLabel?.startsWith('이메일로 문의'))[0];
    await act(async () => mailLink.props.onPress());
    expect(openSpy).toHaveBeenCalledWith('mailto:dumpitadmin@gmail.com');
  });
});

describe('홈 5단계 화면 둘러보기 오버레이(HomeTourOverlay.tsx)', () => {
  it('5단계 문구·TalkBack 낭독·덮개 닫기 금지·뒤로가기 건너뛰기·마지막 단계 UI를 검증한다', async () => {
    const onNext = jest.fn();
    const onSkip = jest.fn();
    let backListener = null;
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_ev, fn) => {
      backListener = fn;
      return { remove: jest.fn(() => { backListener = null; }) };
    });

    const tree = await render(<HomeTourOverlay visible step={0} onNext={onNext} onSkip={onSkip} />);
    expect(allTexts(tree)).toContain('지금 할 일');
    expect(allTexts(tree)).toContain('1 / 5');
    expect(mockAnnounce).toHaveBeenCalledWith(
      `1/5, ${APP_TOUR_STEPS[0].title}, ${APP_TOUR_STEPS[0].body}`,
    );

    // 덮개 클릭은 닫지 않는다
    await act(async () => { tree.root.findByProps({ testID: 'tour-backdrop' }).props.onPress(); });
    expect(onSkip).not.toHaveBeenCalled();

    // 안드로이드 뒤로가기는 건너뛰기 실행
    let handled = false;
    await act(async () => { handled = backListener(); });
    expect(handled).toBe(true);
    expect(onSkip).toHaveBeenCalledTimes(1);

    // 2~4단계 확인
    for (let i = 1; i <= 3; i += 1) {
      await act(async () => tree.update(<HomeTourOverlay visible step={i} onNext={onNext} onSkip={onSkip} />));
      expect(allTexts(tree)).toContain(APP_TOUR_STEPS[i].title);
      expect(allTexts(tree)).toContain(`${i + 1} / 5`);
      expect(allTexts(tree)).toContain('건너뛰기');
      expect(allTexts(tree)).toContain('다음');
    }

    // 5단계(마지막): [건너뛰기] 숨김, '다시 보기: MY › 도움말' + [시작하기]
    await act(async () => tree.update(<HomeTourOverlay visible step={4} onNext={onNext} onSkip={onSkip} />));
    const lastTexts = allTexts(tree);
    expect(lastTexts).toContain('아래 탭');
    expect(lastTexts).toContain('5 / 5');
    expect(lastTexts).not.toContain('건너뛰기');
    expect(lastTexts).toContain('다시 보기: MY › 도움말');
    expect(lastTexts).toContain('시작하기');
    expect(mockAnnounce).toHaveBeenLastCalledWith(
      `5/5, ${APP_TOUR_STEPS[4].title}, ${APP_TOUR_STEPS[4].body}`,
    );

    await act(async () => byLabel(tree, '시작하기').props.onPress());
    expect(onNext).toHaveBeenCalledTimes(1);
  });
});
