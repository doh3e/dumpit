import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type TextLayoutEventData,
  type ViewStyle,
} from 'react-native';
import type { DumpSegment } from '../../api/types';
import { citedSegments, highlightColor, isDimmed, leadPart, type ClientItem } from '../../brainDump/items';
import { useReduceMotion } from '../../hooks/useAccessibilityFlag';
import { mixHex } from '../../theme/mix';
import { useTheme } from '../../theme/useTheme';
import { MIN_TOUCH } from '../common/hit';
import PixelFrame from '../common/PixelFrame';
import PixelMark from '../common/PixelMark';

/**
 * 시안 dump_v1 B3·B4 .phone .op·.ophead·.obox 치수.
 * scrollGap: 판 안에서 첫 근거 줄 위에 남길 여백(웹 DumpOriginal SCROLL_GAP과 같다)
 */
export const PANEL = {
  padTop: 2,
  padBottom: 8,
  head: 40,
  bodyTop: 8,
  body: 212,
  frame: 2,
  textPadTop: 10,
  textPadX: 12,
  fade: 22,
  scrollGap: 24,
} as const;

// 판은 스크롤 맨 위에 붙어 있어 판 위 여백(padTop) 밖으로 넓힌 자리는 눌리지 않는다. 위는 그 여백까지만,
// 모자란 만큼은 아래로 넓혀 판 맨 위에서도 48dp가 되게 한다.
const HEAD_SLOP = { top: PANEL.padTop, bottom: MIN_TOUCH - PANEL.head - PANEL.padTop };
const FADE_STEP = 2;
const RESCUE_LABEL_CHARS = 20;
const RESCUE_TEXT = ' ＋항목으로 ';

/** 판 머리 개수. 펼친 항목이 없으면 문장 수와 흐린 잡담 수(머리글 줄 제외), 있으면 칠한 문장 수다. */
export function panelCount(segments: DumpSegment[], items: ClientItem[], activeKey: string | null): string {
  const active = items.find((item) => item.key === activeKey);
  if (active) {
    const marked = new Set(active.sourceSegments);
    return `강조 ${segments.filter((segment) => marked.has(segment.n)).length}문장`;
  }
  const cited = citedSegments(items);
  return `문장 ${segments.length} · 잡담 ${segments.filter((segment) => isDimmed(segment, cited)).length}`;
}

type Line = { text: string; y: number };

/** 보이는 글의 offset 글자가 든 줄의 y. 줄 글자 수를 차례로 더해 찾는다. */
export function sourceLineY(lines: Line[], offset: number): number | null {
  let end = 0;
  for (const line of lines) {
    end += line.text.length;
    if (offset < end) return line.y;
  }
  return lines.length > 0 ? lines[lines.length - 1].y : null;
}

const sameLines = (a: Line[] | null, b: Line[]) => a !== null && a.length === b.length
  && a.every((line, i) => line.text === b[i].text && line.y === b[i].y);

// 문장 앞 20자. 코드 포인트로 세어 이모지를 가르지 않는다.
const rescueLabel = (sentence: string) => `'${Array.from(sentence.trim()).slice(0, RESCUE_LABEL_CHARS).join('')}' 항목으로`;

type Part =
  | { kind: 'plain'; text: string }
  | { kind: 'hl' | 'nz'; text: string }
  | { kind: 'rescue'; text: string; segment: DumpSegment; sentence: string };

/** 위치는 저장 원문 기준 UTF-16 [start, end)라 slice로 그대로 자른다. firstMark는 보이는 글(＋항목으로 포함) 기준이다. */
function buildParts(text: string, segments: DumpSegment[], items: ClientItem[], active: ClientItem | null) {
  const marked = new Set(active?.sourceSegments ?? []);
  const cited = citedSegments(items);
  const parts: Part[] = [];
  let shown = 0;
  let firstMark: number | null = null;
  const push = (part: Part) => {
    parts.push(part);
    shown += part.text.length;
  };
  let cursor = 0;
  for (const segment of [...segments].sort((a, b) => a.start - b.start)) {
    if (segment.start < cursor) continue;
    push({ kind: 'plain', text: text.slice(cursor, segment.start) });
    const sentence = text.slice(segment.start, segment.end);
    if (marked.has(segment.n)) {
      firstMark ??= shown;
      push({ kind: 'hl', text: sentence });
    } else if (isDimmed(segment, cited)) {
      push({ kind: 'nz', text: sentence });
      push({ kind: 'plain', text: ' ' });
      push({ kind: 'rescue', text: RESCUE_TEXT, segment, sentence });
    } else {
      push({ kind: 'plain', text: sentence });
    }
    cursor = segment.end;
  }
  push({ kind: 'plain', text: text.slice(cursor) });
  return { parts, firstMark };
}

function Fade({ edge, color }: { edge: 'top' | 'bottom'; color: string }) {
  const steps = PANEL.fade / FADE_STEP;
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.fade, edge === 'top' ? { top: 0 } : { bottom: 0 }]}
    >
      {Array.from({ length: steps }, (_, i) => {
        // 가장자리 띠가 가장 진하다
        const fromEdge = edge === 'top' ? i : steps - 1 - i;
        return <View key={i} style={{ height: FADE_STEP, backgroundColor: color, opacity: (steps - fromEdge) / (steps + 1) }} />;
      })}
    </View>
  );
}

type Props = {
  text: string;
  segments: DumpSegment[];
  items: ClientItem[];
  /** 칠할 항목(펼친 항목) */
  activeKey: string | null;
  open: boolean;
  onToggle: () => void;
  onRescue: (segment: DumpSegment) => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

/**
 * 결과 화면 "적은 글" 판(시안 B3·B4): 목록 위에 붙는 띠. 접힘이 기본이고, 항목을 펼치면 부르는 쪽이 open을 켠다.
 * 펼치면 판 안에서 칠한 첫 문장 줄로 스크롤한다(onTextLayout 줄 위치).
 */
export default function DumpOriginalPanel({
  text, segments, items, activeKey, open, onToggle, onRescue, disabled = false, style,
}: Props) {
  const { colors, fonts, scheme } = useTheme();
  const reduceMotion = useReduceMotion();
  const scrollRef = useRef<ScrollView>(null);
  const scrolledFor = useRef<string | null>(null);
  const metrics = useRef({ y: 0, content: 0 });
  const [lines, setLines] = useState<Line[] | null>(null);
  const [fades, setFades] = useState({ top: false, bottom: false });
  const active = items.find((item) => item.key === activeKey) ?? null;
  const { parts, firstMark } = useMemo(() => buildParts(text, segments, items, active), [text, segments, items, active]);
  const count = panelCount(segments, items, activeKey);

  // 판을 다시 펼치거나 다른 항목을 펼칠 때마다 한 번 스크롤한다. 줄 위치는 글을 그린 뒤에 온다.
  useEffect(() => {
    if (!open) metrics.current = { y: 0, content: 0 };
    if (!open || activeKey === null) {
      scrolledFor.current = null;
      return;
    }
    if (firstMark === null || lines === null || scrolledFor.current === activeKey) return;
    const y = sourceLineY(lines, firstMark);
    if (y === null) return;
    scrolledFor.current = activeKey;
    scrollRef.current?.scrollTo({ y: Math.max(0, PANEL.textPadTop + y - PANEL.scrollGap), animated: !reduceMotion });
  }, [open, activeKey, firstMark, lines, reduceMotion]);

  const handleTextLayout = (event: NativeSyntheticEvent<TextLayoutEventData>) => {
    const next = event.nativeEvent.lines.map((line) => ({ text: line.text, y: line.y }));
    if (!sameLines(lines, next)) setLines(next);
  };

  // 흐림 띠는 스크롤 위치가 끝을 넘나들 때만 다시 그린다
  const syncFades = (y: number, content: number) => {
    metrics.current = { y, content };
    const next = { top: y > 0, bottom: y + PANEL.body < content - 1 };
    setFades((current) => (current.top === next.top && current.bottom === next.bottom ? current : next));
  };

  // 안드로이드는 글 안 단추(중첩 Text)를 link 역할일 때만 TalkBack 항목으로 내고, 이름도 보이는 글자로 읽는다.
  // 그래서 판 글 자체에 문장마다 "'…' 항목으로" 동작을 달아 TalkBack 동작 메뉴로 같은 일을 하게 한다.
  const rescueActions = disabled ? [] : parts.flatMap((part) => (part.kind === 'rescue'
    ? [{ name: `rescue-${part.segment.n}`, label: rescueLabel(part.sentence) }]
    : []));
  const handleAction = (actionName: string) => {
    const n = Number(actionName.replace('rescue-', ''));
    const segment = segments.find((s) => s.n === n);
    if (segment && !disabled) onRescue(segment);
  };

  const color = active ? highlightColor(leadPart(active).category, scheme === 'dark') : null;
  const markStyle = color
    ? { backgroundColor: mixHex(color, colors.card, scheme === 'dark' ? 0.24 : 0.26), textDecorationLine: 'underline' as const, textDecorationColor: color }
    : null;

  return (
    <View testID="dump-panel" style={[styles.panel, { backgroundColor: colors.bg }, style]}>
      <Pressable
        testID="dump-panel-head"
        onPress={onToggle}
        hitSlop={HEAD_SLOP}
        accessibilityRole="button"
        accessibilityLabel={`적은 글, ${count}`}
        accessibilityState={{ expanded: open }}
        style={[styles.head, { backgroundColor: colors.chip }]}
      >
        <Text style={[styles.headTitle, { color: colors.fg, fontFamily: fonts.displayBold }]}>적은 글</Text>
        <Text numberOfLines={1} style={[styles.count, { color: colors.accentText, fontFamily: fonts.chrome }]}>{count}</Text>
        <View style={styles.toggle}>
          <Text style={[styles.toggleText, { color: colors.fg, fontFamily: fonts.display }]}>{open ? '접기' : '펼치기'}</Text>
          <PixelMark name="chevron" size={12} color={colors.fg} rotate={open ? 180 : 0} />
        </View>
      </Pressable>
      {open ? (
        <PixelFrame testID="dump-panel-body" color={colors.line} style={[styles.body, { backgroundColor: colors.card }]}>
          <ScrollView
            ref={scrollRef}
            testID="dump-panel-scroll"
            nestedScrollEnabled
            scrollEventThrottle={16}
            onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>) => (
              syncFades(event.nativeEvent.contentOffset.y, event.nativeEvent.contentSize.height))}
            onContentSizeChange={(_width, height) => syncFades(metrics.current.y, height)}
            contentContainerStyle={styles.textBox}
          >
            <Text
              testID="dump-original-text"
              onTextLayout={handleTextLayout}
              accessibilityActions={rescueActions}
              onAccessibilityAction={(event) => handleAction(event.nativeEvent.actionName)}
              style={[styles.text, { color: colors.fg, fontFamily: fonts.body }]}
            >
              {parts.map((part, i) => {
                if (part.kind === 'hl') return <Text key={i} testID="dump-hl" style={markStyle}>{part.text}</Text>;
                if (part.kind === 'nz') return <Text key={i} testID="dump-nz" style={{ color: colors.sub }}>{part.text}</Text>;
                if (part.kind === 'rescue') {
                  // 글 흐름 안 단추라 48dp를 두지 않는다(결정 7) — 키우면 위아래 줄 글자를 덮는다
                  return (
                    <Text
                      key={i}
                      accessibilityRole="button"
                      accessibilityLabel={rescueLabel(part.sentence)}
                      accessibilityState={{ disabled }}
                      onPress={disabled ? undefined : () => onRescue(part.segment)}
                      style={[styles.rescue, { backgroundColor: colors.accentSoft, color: colors.onAccentSoft, fontFamily: fonts.displayBold }]}
                    >
                      {part.text}
                    </Text>
                  );
                }
                return <Text key={i}>{part.text}</Text>;
              })}
            </Text>
          </ScrollView>
          {fades.top ? <Fade edge="top" color={colors.card} /> : null}
          {fades.bottom ? <Fade edge="bottom" color={colors.card} /> : null}
        </PixelFrame>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { paddingTop: PANEL.padTop, paddingBottom: PANEL.padBottom },
  head: { height: PANEL.head, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 10, paddingRight: 8 },
  headTitle: { fontSize: 14, lineHeight: 20 },
  count: { flexShrink: 1, fontSize: 12, lineHeight: 16 },
  toggle: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 4 },
  toggleText: { fontSize: 13, lineHeight: 18 },
  body: {
    height: PANEL.body,
    marginTop: PANEL.bodyTop,
    marginHorizontal: PANEL.frame,
    marginBottom: PANEL.frame,
  },
  textBox: { paddingTop: PANEL.textPadTop, paddingBottom: PANEL.textPadTop, paddingHorizontal: PANEL.textPadX },
  text: { fontSize: 14, lineHeight: 24.5 },
  rescue: { fontSize: 12 },
  fade: { position: 'absolute', left: 0, right: 0, height: PANEL.fade },
});
