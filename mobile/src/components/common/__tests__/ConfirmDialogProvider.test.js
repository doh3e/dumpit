const { afterEach, beforeEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { StyleSheet, Text } = require('react-native');
const { act, create } = require('react-test-renderer');

let mockTheme;
const mockAnnounce = jest.fn();

jest.mock('../../../theme/useTheme', () => ({ useTheme: () => mockTheme }));
jest.mock('../../../a11y/announce', () => ({ announce: (...args) => mockAnnounce(...args) }));

const { composeTheme } = require('../../../theme/compose');
const { resolveFonts } = require('../../../theme/typography');
const { ConfirmDialogProvider, useConfirm } = require('../ConfirmDialogProvider');
const { default: PixelFrame } = require('../PixelFrame');
const { visibleInset, visibleRowGap } = require('../../../test/frameGap');

global.IS_REACT_ACT_ENVIRONMENT = true;

function setTheme(scheme = 'light') {
  mockTheme = { ...composeTheme(scheme, null, { highContrast: false }), fonts: resolveFonts(false), scheme };
}
setTheme();

const ConfirmProbe = React.forwardRef(function ConfirmProbe(_props, ref) {
  const confirm = useConfirm();
  React.useImperativeHandle(ref, () => confirm, [confirm]);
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
  return buttonNode.find((n) => typeof n.type === 'string' && flat(n).minHeight === 36);
}

describe('ConfirmDialogProvider', () => {
  let trees = [];

  beforeEach(() => {
    setTheme();
    mockAnnounce.mockReset();
    trees = [];
  });

  afterEach(() => {
    act(() => trees.forEach((t) => t.unmount()));
    trees = [];
  });

  function mountProvider() {
    const ref = React.createRef();
    let tree;
    act(() => {
      tree = create(
        <ConfirmDialogProvider>
          <ConfirmProbe ref={ref} />
        </ConfirmDialogProvider>,
      );
    });
    trees.push(tree);
    return { tree, confirm: (opts) => ref.current(opts) };
  }

  it('Provider 바깥에서 useConfirm을 부르면 오류를 던진다', () => {
    const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(() => {
        act(() => {
          create(<ConfirmProbe />);
        });
      }).toThrow('useConfirm은 ConfirmDialogProvider 안에서만 사용');
    } finally {
      errSpy.mockRestore();
    }
  });

  it('기본 확인창: 보조 [취소] + 대표 [확인], 선택에 따라 false/true를 돌려준다', async () => {
    const { tree, confirm } = mountProvider();
    let pending;
    await act(async () => {
      pending = confirm({ title: 'AI 재분석', body: '지금 바로 적용돼요.', cancelLabel: '취소', confirmLabel: '재분석' });
      await Promise.resolve();
    });

    expect(mockAnnounce).toHaveBeenCalledWith('AI 재분석. 지금 바로 적용돼요.');
    const dialog = dialogNode(tree);
    expect(dialog.find((n) => n.type === Text && n.props.accessibilityRole === 'header').props.children).toBe('AI 재분석');
    const buttons = dialogButtons(tree);
    expect(buttons.map((b) => b.props.accessibilityLabel)).toEqual(['취소', '재분석']);
    expect(flat(bandOf(buttons[0])).backgroundColor).toBe(mockTheme.colors.card);
    expect(flat(bandOf(buttons[1])).backgroundColor).toBe(mockTheme.colors.accentFill);
    // 시트·확인창 안쪽은 16(스펙 §6.3)
    const card = flat(dialog);
    const pad = (side, axis) => card[`padding${side}`] ?? card[`padding${axis}`] ?? card.padding;
    expect([pad('Left', 'Horizontal'), pad('Right', 'Horizontal'), pad('Top', 'Vertical'), pad('Bottom', 'Vertical')])
      .toEqual([16, 16, 16, 16]);
    // 웹 .px-dlg-foot처럼 두 버튼의 보이는 간격 8, 오른쪽 버튼의 보이는 끝은 안쪽 16 선
    const actions = dialog.find((n) => typeof n.type === 'string' && flat(n).flexDirection === 'row' && flat(n).justifyContent === 'flex-end');
    expect(visibleRowGap(buttons[0], buttons[1], flat(actions).gap)).toBe(8);
    expect(visibleInset(buttons[1], 'Right')).toBe(0);

    let result;
    await act(async () => {
      buttons[0].props.onPress();
      result = await pending;
    });
    expect(result).toBe(false);

    await act(async () => {
      pending = confirm({ title: 'AI 재분석', body: '지금 바로 적용돼요.' });
      await Promise.resolve();
    });
    const confirmButtons = dialogButtons(tree);
    expect(confirmButtons.map((b) => b.props.accessibilityLabel)).toEqual(['취소', '확인']);
    await act(async () => {
      confirmButtons[1].props.onPress();
      result = await pending;
    });
    expect(result).toBe(true);
  });

  it('위험 확인창(danger): 확인 버튼이 위험색 테두리·글자를 쓰고 true로 확정된다', async () => {
    const { tree, confirm } = mountProvider();
    let pending;
    await act(async () => {
      pending = confirm({
        title: '할 일 삭제',
        body: '이 할 일을 삭제할까요?',
        cancelLabel: '취소',
        confirmLabel: '삭제',
        danger: true,
      });
      await Promise.resolve();
    });

    const [, dangerBtn] = dialogButtons(tree);
    expect(dangerBtn.props.accessibilityLabel).toBe('삭제');
    expect(flat(bandOf(dangerBtn)).backgroundColor).toBe(mockTheme.colors.card);
    expect(dangerBtn.findByType(PixelFrame).props.color).toBe(mockTheme.colors.dangerText);
    expect(flat(dangerBtn.findByType(Text)).color).toBe(mockTheme.colors.dangerText);

    let result;
    await act(async () => {
      dangerBtn.props.onPress();
      result = await pending;
    });
    expect(result).toBe(true);
  });

  it('닫기 경고(primaryFirst): 왼쪽 [계속 쓰기]가 대표 채움(false), 오른쪽 [닫기]가 보조 테두리(true)', async () => {
    const { tree, confirm } = mountProvider();
    let pending;
    await act(async () => {
      pending = confirm({
        title: '저장하지 않은 내용',
        body: '닫아도 임시저장돼요. 앱을 완전히 끄면 사라져요.',
        cancelLabel: '계속 쓰기',
        confirmLabel: '닫기',
        primaryFirst: true,
      });
      await Promise.resolve();
    });

    const [keepBtn, closeBtn] = dialogButtons(tree);
    expect(keepBtn.props.accessibilityLabel).toBe('계속 쓰기');
    expect(closeBtn.props.accessibilityLabel).toBe('닫기');
    expect(flat(bandOf(keepBtn)).backgroundColor).toBe(mockTheme.colors.accentFill);
    expect(flat(bandOf(closeBtn)).backgroundColor).toBe(mockTheme.colors.card);
    expect(closeBtn.findByType(PixelFrame).props.color).toBe(mockTheme.colors.pxLine);

    let result;
    await act(async () => {
      keepBtn.props.onPress();
      result = await pending;
    });
    expect(result).toBe(false);
  });

  it('안내 전용(singleButton): 버튼 하나만 보이고 버튼·배경 누름 모두 true로 닫힌다', async () => {
    const { tree, confirm } = mountProvider();
    let pending;
    await act(async () => {
      pending = confirm({
        title: '계정 복구 완료',
        body: '다시 오신 걸 환영해요.',
        confirmLabel: '확인',
        singleButton: true,
      });
      await Promise.resolve();
    });

    const buttons = dialogButtons(tree);
    expect(buttons).toHaveLength(1);
    expect(buttons[0].props.accessibilityLabel).toBe('확인');
    expect(flat(bandOf(buttons[0])).backgroundColor).toBe(mockTheme.colors.accentFill);

    let result;
    await act(async () => {
      buttons[0].props.onPress();
      result = await pending;
    });
    expect(result).toBe(true);

    // singleButton은 바깥 배경 탭도 true로 닫는다
    await act(async () => {
      pending = confirm({
        title: '안내',
        body: '확인했어요.',
        singleButton: true,
      });
      await Promise.resolve();
    });
    const backdrop = tree.root.find((n) => typeof n.type !== 'string' && n.props.testID === 'confirm-backdrop');
    await act(async () => {
      backdrop.props.onPress();
      result = await pending;
    });
    expect(result).toBe(true);
  });
});
