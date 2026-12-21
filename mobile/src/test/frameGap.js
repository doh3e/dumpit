const { StyleSheet } = require('react-native');

const side = (style, s, axis) => style[`margin${s}`] ?? style[`margin${axis}`] ?? style.margin ?? 0;

/**
 * 가로로 이웃한 두 PixelFrame 상자 사이의 보이는 간격.
 * 테두리 2가 각 상자 밖에 그려지므로 줄 gap + 두 상자의 마주 보는 margin에서 2씩 뺀다.
 */
function visibleRowGap(left, right, rowGap, border = 2) {
  const a = StyleSheet.flatten(left.props.style) || {};
  const b = StyleSheet.flatten(right.props.style) || {};
  return rowGap + side(a, 'Right', 'Horizontal') + side(b, 'Left', 'Horizontal') - border * 2;
}

/** 줄 끝 상자의 보이는 가장자리가 줄 안쪽 선에서 떨어진 거리(음수면 선 밖으로 나온다) */
function visibleInset(node, edge, border = 2) {
  const s = StyleSheet.flatten(node.props.style) || {};
  return side(s, edge, 'Horizontal') - border;
}

module.exports = { visibleRowGap, visibleInset };
