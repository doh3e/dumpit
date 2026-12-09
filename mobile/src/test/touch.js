const { StyleSheet } = require('react-native');

/** 노드 자신의 style 크기. hitSlop은 더하지 않는다(부모 밖에서 안 먹으므로). 조상 clipping은 보지 않는다. */
function touchExtent(node) {
  const style = StyleSheet.flatten(node.props.style) || {};
  const w = style.width ?? style.minWidth ?? 0;
  const h = style.height ?? style.minHeight ?? 0;
  return { width: w, height: h };
}

module.exports = { touchExtent };
