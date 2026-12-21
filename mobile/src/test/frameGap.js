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

/**
 * PixelButton의 누르는 상자 위(아래) 끝에서 보이는 테두리까지. 띠가 상자 가운데 놓이고 테두리 2가 띠 밖에 그려진다.
 * 보조 모양의 아래 받침은 이 값에 넣지 않는다. button은 누르는 상자(Pressable)다.
 */
function buttonInset(button, border = 2) {
  const PixelFrame = require('../components/common/PixelFrame').default;
  const box = StyleSheet.flatten(button.props.style) || {};
  const band = button.findByType(PixelFrame).findAll((n) => typeof n.type === 'string')[1];
  return (box.minHeight - StyleSheet.flatten(band.props.style).minHeight - border * 2) / 2;
}

module.exports = { visibleRowGap, visibleInset, buttonInset };
