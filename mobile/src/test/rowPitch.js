const { StyleSheet } = require('react-native');

const pick = (s, base, side, axis) => s[`${base}${side}`] ?? s[`${base}${axis}`] ?? s[base] ?? 0;

/** 상자가 세로 흐름에서 차지하는 높이: max(minHeight, 내용 + 위아래 padding) + 위아래 margin(음수면 줄어든다) */
function flowHeight(style, content) {
  const s = StyleSheet.flatten(style) || {};
  const box = Math.max(
    s.minHeight ?? 0,
    s.height ?? 0,
    content + pick(s, 'padding', 'Top', 'Vertical') + pick(s, 'padding', 'Bottom', 'Vertical'),
  );
  return box + pick(s, 'margin', 'Top', 'Vertical') + pick(s, 'margin', 'Bottom', 'Vertical');
}

/** 글자 노드들의 줄 높이 합 + 사이 gap */
function linesHeight(textNodes, gap = 0) {
  const lines = textNodes.map((n) => StyleSheet.flatten(n.props.style).lineHeight);
  return lines.reduce((a, b) => a + b, 0) + gap * Math.max(0, lines.length - 1);
}

module.exports = { flowHeight, linesHeight };
