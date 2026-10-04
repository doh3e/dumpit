/* global __dirname */
import React from 'react';
import { Image, StyleSheet } from 'react-native';
import { act, create } from 'react-test-renderer';
import { describe, expect, it, jest } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';

jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Rect: 'Rect',
  Path: 'Path',
}));

const { PixelIcon } = require('../PixelIcon');

function svgSource(file) {
  const source = fs.readFileSync(path.resolve(__dirname, '../../../../assets/icons', file), 'utf8');
  const attributes = text => Object.fromEntries([...text.matchAll(/([a-zA-Z]+)="([^"]*)"/g)].map(([, key, value]) => [key, value]));
  return {
    viewBox: source.match(/viewBox="([^"]+)"/)[1],
    rects: [...source.matchAll(/<rect\s([^>]+)\/>/g)].map(([, text]) => attributes(text)),
  };
}

describe('PixelIcon 벡터 경로', () => {
  it.each([
    ['gear', 12, 'setting.svg'],
    ['gear', 24, 'setting.svg'],
    ['clock', 12, 'deadline-16.svg'],
    ['clock', 16, 'deadline-16.svg'],
    ['clock', 17, 'deadline-20.svg'],
    ['clock', 24, 'deadline-20.svg'],
  ])('%s %idp는 %s의 원본 도형과 색상을 보존한다', (name, size, file) => {
    let tree;
    act(() => { tree = create(<PixelIcon name={name} size={size} />); });
    const svg = tree.root.findAllByType('Svg');
    expect(svg).toHaveLength(1);
    expect(tree.root.findAllByType(Image)).toHaveLength(0);
    const source = svgSource(file);
    expect(svg[0].props.viewBox).toBe(source.viewBox);
    expect(StyleSheet.flatten(svg[0].props.style).width).toBe(size);
    expect(StyleSheet.flatten(svg[0].props.style).height).toBe(size);
    const rects = tree.root.findAllByType('Rect').map(({ props }) => Object.fromEntries(
      ['x', 'y', 'width', 'height', 'fill'].map(key => [key, String(props[key])]),
    ));
    expect(rects).toEqual(source.rects);
    expect(tree.root.findAllByType('Path')).toHaveLength(0);
    act(() => tree.unmount());
  });

  it.each(['gear', 'clock', 'sparkle'])('%s는 외부 style과 장식용 접근성 의미를 유지한다', (name) => {
    const style = [{ marginLeft: 4 }, { opacity: 0.5, width: 28 }];
    let tree;
    act(() => { tree = create(<PixelIcon name={name} size={20} style={style} />); });
    const node = name === 'sparkle' ? tree.root.findByType(Image) : tree.root.findByType('Svg');
    expect(StyleSheet.flatten(node.props.style)).toEqual({ width: 28, height: 20, marginLeft: 4, opacity: 0.5 });
    if (name !== 'sparkle') {
      expect(node.props.width ?? StyleSheet.flatten(node.props.style).width).toBe(28);
    }
    expect(node.props.accessibilityElementsHidden).toBe(true);
    expect(node.props.importantForAccessibility).toMatch(/^no/);
    act(() => tree.unmount());
  });

  it('다른 아이콘은 기존 PNG와 contain 표시를 유지한다', () => {
    let tree;
    act(() => { tree = create(<PixelIcon name="sparkle" />); });
    const image = tree.root.findByType(Image);
    expect(image.props.source).toBe(require('../../../../assets/icons/ui_sparkle.png'));
    expect(image.props.resizeMode).toBe('contain');
    expect(StyleSheet.flatten(image.props.style)).toEqual({ width: 16, height: 16 });
    expect(tree.root.findAllByType('Svg')).toHaveLength(0);
    act(() => tree.unmount());
  });
});
