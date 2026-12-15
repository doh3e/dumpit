import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { getApiErrorMessage } from '../../api/client';
import { useSaveSettings, useUserSettings } from '../../query/routineHooks';
import { useTheme } from '../../theme/useTheme';
import { MIN_TOUCH } from '../common/hit';
import PixelButton from '../common/PixelButton';
import { PixelField } from '../common/PixelField';
import { useToast } from '../common/ToastProvider';

const MAX_LENGTH = 500;

/**
 * AI 메모리 점선 섹션 (mypage_v2 D1 · B1 기준).
 * /me/settings.aiMemory 소비. 한글 IME 보호를 위해 ㉯ PixelField를 비제어 입력으로 사용한다.
 */
export function AiMemoryCard({ onEditFocus }: { onEditFocus?: (offset: number) => void }) {
  const { colors, fonts } = useTheme();
  const { data: settings } = useUserSettings();
  const save = useSaveSettings();
  const toast = useToast();

  const [editing, setEditing] = useState(false);
  const [charCount, setCharCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const editorTop = useRef(0);
  const draftRef = useRef('');

  if (!settings) return null;
  const memory = settings.aiMemory ?? '';
  const collapsible = memory.length > 40 || memory.split('\n').length > 3;

  const startEdit = () => {
    draftRef.current = memory;
    setCharCount(memory.length);
    setEditing(true);
  };

  const cancelEdit = () => {
    draftRef.current = memory;
    setCharCount(memory.length);
    setEditing(false);
  };

  const saveMemory = () => {
    setSaving(true);
    save.mutate(
      { aiMemory: draftRef.current.trim() },
      {
        onSuccess: () => {
          setEditing(false);
          toast.show('AI 메모리를 저장했어요.');
        },
        onError: (e) => toast.error(getApiErrorMessage(e, 'AI 메모리를 저장하지 못했어요.')),
        onSettled: () => setSaving(false),
      },
    );
  };

  return (
    <View style={styles.section}>
      <View style={styles.titleRow}>
        <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.fg, fontFamily: fonts.displayBold }]}>
          AI 메모리
        </Text>
        {!editing ? (
          <Pressable
            onPress={startEdit}
            accessibilityRole="button"
            accessibilityLabel="AI 메모리 수정"
            style={({ pressed }) => [
              styles.editBtn,
              { backgroundColor: pressed ? colors.chip : 'transparent' },
            ]}
          >
            <Text style={[styles.editLabel, { color: colors.fg, fontFamily: fonts.display }]}>수정</Text>
          </Pressable>
        ) : null}
      </View>

      <Text style={[styles.hint, { color: colors.sub, fontFamily: fonts.body }]}>
        우선순위 기준, 자주 쓰는 용어, 생활 패턴을 적어두면 AI가 할 일과 아이디어를 분석할 때 참고해요.
      </Text>

      {editing ? (
        <View
          style={styles.editWrap}
          onLayout={({ nativeEvent }) => {
            editorTop.current = nativeEvent.layout.y;
            onEditFocus?.(editorTop.current);
          }}
        >
          {/* 한글 IME 조합 보호 — 비제어 입력(defaultValue + ref) */}
          <PixelField
            testID="ai-memory-field"
            autoFocus
            onFocus={() => onEditFocus?.(editorTop.current)}
            surface="page"
            defaultValue={memory}
            onChangeText={(text) => {
              draftRef.current = text;
              setCharCount(text.length);
            }}
            maxLength={MAX_LENGTH}
            currentLength={charCount}
            showCount
            multiline
            numberOfLines={4}
            inputStyle={styles.editor}
            placeholder={'예) 운동 관련 일이 나에게 제일 중요해요.\n예) "펌"은 회사 프로젝트를 뜻해요.'}
            accessibilityLabel="AI 메모리"
          />
          <View style={styles.actions}>
            <PixelButton label="취소" secondary disabled={saving} onPress={cancelEdit} />
            <PixelButton label="저장" busy={saving} onPress={saveMemory} />
          </View>
        </View>
      ) : (
        <View>
          <Text numberOfLines={collapsible && !expanded ? 3 : undefined} style={[styles.memory, { color: memory ? colors.fg : colors.sub, fontFamily: fonts.body }]}>
            {memory || '저장된 AI 메모리가 없어요'}
          </Text>
          {collapsible ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={expanded ? 'AI 메모리 접기' : 'AI 메모리 전체 보기'}
              accessibilityState={{ expanded }}
              style={styles.more}
              onPress={() => setExpanded(!expanded)}
            >
              <Text style={[styles.editLabel, { color: colors.fg, fontFamily: fonts.display }]}>
                {expanded ? '접기' : '전체 보기'}
              </Text>
            </Pressable>
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 40,
  },
  sectionTitle: { fontSize: 17, lineHeight: 24 },
  editBtn: {
    minHeight: MIN_TOUCH,
    justifyContent: 'center',
    paddingHorizontal: 8,
    marginRight: -8,
    borderRadius: 0,
  },
  editLabel: { fontSize: 13, lineHeight: 18, textDecorationLine: 'underline' },
  hint: { fontSize: 12, lineHeight: 18 },
  editWrap: { gap: 10 },
  editor: { maxHeight: 108 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  more: { minHeight: MIN_TOUCH, alignSelf: 'flex-start', justifyContent: 'center' },
  memory: { fontSize: 14, lineHeight: 21 },
});
