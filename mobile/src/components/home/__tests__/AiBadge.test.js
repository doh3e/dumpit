const { beforeEach, describe, expect, it, jest } = require('@jest/globals');
const React = require('react');
const { act, create } = require('react-test-renderer');
const { StyleSheet, Text } = require('react-native');

let mockTheme;

jest.mock('../../../theme/useTheme', () => ({
  useTheme: () => mockTheme,
}));
jest.mock('../../common/ToastProvider', () => ({
  useToast: () => ({ show: jest.fn() }),
}));

const { composeTheme } = require('../../../theme/compose');
const { resolveFonts } = require('../../../theme/typography');
const { AiBadge } = require('../AiBadge');

global.IS_REACT_ACT_ENVIRONMENT = true;

async function renderBadge(remaining) {
  let tree;
  await act(async () => {
    tree = create(React.createElement(AiBadge, { usage: { used: 100 - remaining, remaining, limit: 100 } }));
  });
  return tree;
}

describe('AiBadge 잔여량 색 단계·이름', () => {
  beforeEach(() => {
    mockTheme = { ...composeTheme('light', null, {}), fonts: resolveFonts(false), scheme: 'light' };
  });

  it.each([
    [50, 'fg'],
    [49, 'warnText'],
    [10, 'warnText'],
    [9, 'dangerText'],
  ])('AI 사용량 %i/100은 %s 색',  async (remaining, key) => {
    const tree = await renderBadge(remaining);
    const text = tree.root.findAllByType(Text).find((n) => String(n.props.children) === String(remaining));
    expect(StyleSheet.flatten(text.props.style).color).toBe(mockTheme.colors[key]);
    expect(tree.root.findAll((n) => n.props.accessibilityLabel === `AI 사용량 ${remaining}/100`)).not.toHaveLength(0);
  });
});
