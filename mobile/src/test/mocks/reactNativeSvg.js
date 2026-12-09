// react-native-svg의 모든 구성요소를 호스트 문자열로 내보낸다(named export는 이름 그대로).
const base = { __esModule: true, default: 'Svg' };

module.exports = new Proxy(base, {
  get(target, prop) {
    if (prop in target) return target[prop];
    if (typeof prop === 'string' && /^[A-Z]/.test(prop)) return prop;
    return undefined;
  },
});
