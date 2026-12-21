const { afterEach, beforeEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { StyleSheet, Text } = require('react-native');
const { act, create } = require('react-test-renderer');

let mockTheme;
const mockAnnounce = jest.fn();

jest.mock('../../theme/useTheme', () => ({ useTheme: () => mockTheme }));
jest.mock('../../a11y/announce', () => ({ announce: (...args) => mockAnnounce(...args) }));

const { AccountKeyContext } = require('../../auth/accountKey');
const { ConfirmDialogProvider } = require('../../components/common/ConfirmDialogProvider');
const { composeTheme } = require('../../theme/compose');
const { resolveFonts } = require('../../theme/typography');
const { readFormDraft, resetAllFormDraftsForTest } = require('../formDraft');
const { useDraftGuard } = require('../useDraftGuard');

global.IS_REACT_ACT_ENVIRONMENT = true;

function setTheme(scheme = 'light') {
  mockTheme = { ...composeTheme(scheme, null, { highContrast: false }), fonts: resolveFonts(false), scheme };
}
setTheme();

const GuardProbe = React.forwardRef(function GuardProbe(props, ref) {
  const guard = useDraftGuard(props);
  React.useImperativeHandle(ref, () => guard, [guard]);
  return null;
});

function flat(node) {
  return StyleSheet.flatten(typeof node.props.style === 'function' ? node.props.style({ pressed: false }) : node.props.style) || {};
}

function dialogNode(tree) {
  return tree.root.find((n) => typeof n.type === 'string' && n.props.testID === 'confirm-dialog');
}

function dialogButtons(tree) {
  const hit = (n) => typeof n.type !== 'string' && n.props.accessibilityRole === 'button';
  return dialogNode(tree).findAll((n) => hit(n) && !(n.parent && hit(n.parent)));
}

function bandOf(buttonNode) {
  return buttonNode.find((n) => typeof n.type === 'string' && flat(n).minHeight === 40);
}

describe('useDraftGuard', () => {
  let trees = [];

  beforeEach(() => {
    setTheme();
    resetAllFormDraftsForTest();
    mockAnnounce.mockReset();
    trees = [];
  });

  afterEach(() => {
    act(() => trees.forEach((t) => t.unmount()));
    trees = [];
  });

  function renderGuard(props, accountKey = 'me@example.com') {
    const ref = React.createRef();
    const element = (nextProps = props, nextAccount = accountKey) => (
      <AccountKeyContext.Provider value={nextAccount}>
        <ConfirmDialogProvider>
          <GuardProbe ref={ref} {...nextProps} />
        </ConfirmDialogProvider>
      </AccountKeyContext.Provider>
    );
    let tree;
    act(() => { tree = create(element()); });
    trees.push(tree);
    return {
      tree,
      ref,
      rerender: (nextProps, nextAccount = accountKey) => {
        act(() => { tree.update(element(nextProps, nextAccount)); });
      },
    };
  }

  it('새 폼은 clean 상태면 확인창 없이 바로 닫고, dirty면 자동 임시저장 후 확인창을 띄운다', async () => {
    const onClose = jest.fn();
    const { tree, ref, rerender } = renderGuard({
      formKey: 'task:new',
      enabled: true,
      isDirty: false,
      snapshot: { title: '', memo: '' },
    });

    // clean 상태: 확인창 없이 즉시 닫기
    let closed;
    await act(async () => {
      closed = await ref.current.requestClose(onClose);
    });
    expect(closed).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(readFormDraft('me@example.com', 'task:new')).toBeNull();

    // dirty 상태: 자동 임시저장 + 확인창
    onClose.mockClear();
    rerender({
      formKey: 'task:new',
      enabled: true,
      isDirty: true,
      snapshot: { title: '작성 중인 할 일', memo: '세부 메모' },
    });
    expect(readFormDraft('me@example.com', 'task:new')).toEqual({ title: '작성 중인 할 일', memo: '세부 메모' });

    let closePromise;
    await act(async () => {
      closePromise = ref.current.requestClose(onClose);
      await Promise.resolve();
    });

    const dialog = dialogNode(tree);
    const allTexts = dialog.findAllByType(Text).map((n) => n.props.children);
    expect(allTexts).toContain('저장하지 않은 내용');
    expect(allTexts).toContain('닫아도 임시저장돼요. 앱을 완전히 끄면 사라져요.');

    // primaryFirst 배치: [계속 쓰기](대표 채움) 먼저, [닫기](보조 테두리) 나중
    const buttons = dialogButtons(tree);
    expect(buttons.map((b) => b.props.accessibilityLabel)).toEqual(['계속 쓰기', '닫기']);
    expect(flat(bandOf(buttons[0])).backgroundColor).toBe(mockTheme.colors.accentFill);
    expect(flat(bandOf(buttons[1])).backgroundColor).toBe(mockTheme.colors.card);

    // [계속 쓰기] → 닫지 않고 유지
    await act(async () => {
      buttons[0].props.onPress();
      closed = await closePromise;
    });
    expect(closed).toBe(false);
    expect(onClose).not.toHaveBeenCalled();

    // 다시 닫기 시도 → [닫기] → 닫고 임시저장 유지
    await act(async () => {
      closePromise = ref.current.requestClose(onClose);
      await Promise.resolve();
    });
    const nextButtons = dialogButtons(tree);
    await act(async () => {
      nextButtons[1].props.onPress();
      closed = await closePromise;
    });
    expect(closed).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(readFormDraft('me@example.com', 'task:new')).toEqual({ title: '작성 중인 할 일', memo: '세부 메모' });
  });

  it('수정 폼은 초기값과 같으면 바로 닫고, 변경되었다가 원복하면 임시저장을 지운다', async () => {
    const onClose = jest.fn();
    const initial = { title: '원래 제목', memo: '원래 메모' };
    const { ref, rerender } = renderGuard({
      formKey: 'task:edit:t-1',
      enabled: true,
      isDirty: false,
      snapshot: initial,
    });

    let closed;
    await act(async () => {
      closed = await ref.current.requestClose(onClose);
    });
    expect(closed).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);

    rerender({
      formKey: 'task:edit:t-1',
      enabled: true,
      isDirty: true,
      snapshot: { title: '바꾼 제목', memo: '원래 메모' },
    });
    expect(readFormDraft('me@example.com', 'task:edit:t-1')).toEqual({ title: '바꾼 제목', memo: '원래 메모' });

    // 초기값으로 되돌리면 clean → 자동 삭제
    rerender({
      formKey: 'task:edit:t-1',
      enabled: true,
      isDirty: false,
      snapshot: initial,
    });
    expect(readFormDraft('me@example.com', 'task:edit:t-1')).toBeNull();
  });

  it('다시 열 때 loadDraft로 복원하고 clearDraft로 임시저장과 복원 배너를 비운다', () => {
    const { ref, rerender } = renderGuard({
      formKey: 'task:new',
      enabled: true,
      isDirty: true,
      snapshot: { title: '남겨둔 제목' },
    });

    // 닫힘
    rerender({
      formKey: 'task:new',
      enabled: false,
      isDirty: false,
      snapshot: { title: '' },
    });

    let restoredDraft;
    act(() => {
      restoredDraft = ref.current.loadDraft('task:new');
    });
    expect(restoredDraft).toEqual({ title: '남겨둔 제목' });
    expect(ref.current.restored).toBe(true);

    act(() => {
      ref.current.clearDraft('task:new');
    });
    expect(ref.current.restored).toBe(false);
    expect(readFormDraft('me@example.com', 'task:new')).toBeNull();

    act(() => {
      restoredDraft = ref.current.loadDraft('task:new');
    });
    expect(restoredDraft).toBeNull();
    expect(ref.current.restored).toBe(false);
  });
});
