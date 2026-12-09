const { StyleSheet } = require('react-native');

/** 노드 자신의 style 크기에 hitSlop을 더한 터치 영역. 조상 clipping은 보지 않는다. */
function touchExtent(node) {
  const style = StyleSheet.flatten(node.props.style) || {};
  const slop = node.props.hitSlop;
  const edge = (side) => (typeof slop === 'number' ? slop : (slop && slop[side]) || 0);
  const w = style.width ?? style.minWidth ?? 0;
  const h = style.height ?? style.minHeight ?? 0;
  return { width: w + edge('left') + edge('right'), height: h + edge('top') + edge('bottom') };
}

module.exports = { touchExtent };
