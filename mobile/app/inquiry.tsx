import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BackHandler,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getApiErrorMessage } from '../src/api/client';
import { INQUIRY_LIMITS, submitInquiry } from '../src/api/inquiry';
import { useOptionalAccountKey } from '../src/auth/accountKey';
import { DraftRestoredStrip } from '../src/components/common/DraftRestoredStrip';
import { MIN_TOUCH } from '../src/components/common/hit';
import PixelButton from '../src/components/common/PixelButton';
import PixelDots from '../src/components/common/PixelDots';
import { PixelField } from '../src/components/common/PixelField';
import { useToast } from '../src/components/common/ToastProvider';
import { ScreenHeader } from '../src/components/shell/ScreenHeader';
import { readFormDraft } from '../src/draft/formDraft';
import { useDraftGuard } from '../src/draft/useDraftGuard';
import { useContentFrame } from '../src/layout/useContentFrame';
import { PRIVACY_URL } from '../src/legal/links';
import { useTheme } from '../src/theme/useTheme';

const SUPPORT_EMAIL = 'dumpitadmin@gmail.com';
const FORM_KEY = 'inquiry:new';

type InquiryDraft = {
  subject: string;
  message: string;
};

/** 문의하기 화면(misc_v2 H1) — ㉯ 비제어 한글 입력 + 닫기 경고·임시저장 + 하단 이메일 한 줄 */
export default function InquiryScreen() {
  const { colors, fonts } = useTheme();
  const insets = useSafeAreaInsets();
  const frame = useContentFrame();
  const toast = useToast();
  const accountKey = useOptionalAccountKey();

  const [initialDraft] = useState<InquiryDraft | null>(() =>
    accountKey ? readFormDraft<InquiryDraft>(accountKey, FORM_KEY) : null,
  );

  // 한글 IME 조합이 끊기지 않도록 입력은 uncontrolled로 둔다 (Fabric controlled input 이슈)
  const [subject, setSubject] = useState(initialDraft?.subject ?? '');
  const [message, setMessage] = useState(initialDraft?.message ?? '');
  const [initialSubject, setInitialSubject] = useState(initialDraft?.subject ?? '');
  const [initialMessage, setInitialMessage] = useState(initialDraft?.message ?? '');
  const [inputVersion, setInputVersion] = useState(0);
  const [draftRestored, setDraftRestored] = useState(() => initialDraft != null);
  const [sending, setSending] = useState(false);

  const snapshot = useMemo<InquiryDraft>(() => ({ subject, message }), [subject, message]);
  const isDirty = Boolean(subject.trim() || message.trim());

  const { clearDraft, requestClose } = useDraftGuard<InquiryDraft>({
    formKey: FORM_KEY,
    enabled: true,
    isDirty,
    snapshot,
  });

  const handleClearDraft = () => {
    clearDraft();
    setDraftRestored(false);
    setSubject('');
    setMessage('');
    setInitialSubject('');
    setInitialMessage('');
    setInputVersion((v) => v + 1);
  };

  const handleBack = useCallback(() => {
    if (sending) return;
    void requestClose(() => router.back());
  }, [requestClose, sending]);

  useEffect(() => {
    if (!isDirty || sending) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleBack();
      return true;
    });
    return () => sub.remove();
  }, [handleBack, isDirty, sending]);

  const canSend = subject.trim().length > 0 && message.trim().length > 0 && !sending;

  const onSubmit = async () => {
    if (!canSend) return;
    setSending(true);
    try {
      await submitInquiry(subject.trim(), message.trim());
      clearDraft();
      toast.show('문의를 보냈어요.');
      router.back();
    } catch (e) {
      toast.error(getApiErrorMessage(e, '문의를 보내지 못했어요. 잠시 후 다시 시도해주세요.'));
      setSending(false);
    }
  };

  return (
    <View style={styles.screen}>
      <ScreenHeader title="문의하기" onBack={handleBack} />

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[styles.body, frame, { paddingBottom: insets.bottom + 36 }]}
          keyboardShouldPersistTaps="handled"
        >
          {draftRestored ? <DraftRestoredStrip onClear={handleClearDraft} /> : null}

          <Text style={[styles.infoLine, { color: colors.sub, fontFamily: fonts.body }]}>
            답변은 가입에 사용한 구글 계정 이메일로 보내드려요.
          </Text>

          <View style={styles.form}>
            <PixelField
              key={`subject-${inputVersion}`}
              testID="inquiry-subject"
              surface="page"
              label="제목"
              defaultValue={initialSubject}
              onChangeText={setSubject}
              placeholder="무엇을 도와드릴까요?"
              maxLength={INQUIRY_LIMITS.subject}
              editable={!sending}
              accessibilityLabel="제목"
            />

            <PixelField
              key={`message-${inputVersion}`}
              testID="inquiry-message"
              surface="page"
              label="내용"
              defaultValue={initialMessage}
              onChangeText={setMessage}
              placeholder="겪으신 상황을 자세히 적어주세요."
              maxLength={INQUIRY_LIMITS.message}
              multiline
              showCount
              currentLength={message.length}
              editable={!sending}
              accessibilityLabel="내용"
              inputStyle={styles.textarea}
            />

            <Text style={[styles.hint, { color: colors.sub, fontFamily: fonts.body }]}>
              문의 내용과 처리 내역은{' '}
              <Text style={styles.link} onPress={() => Linking.openURL(PRIVACY_URL)}>
                개인정보처리방침
              </Text>
              에 따라 처리 완료 후 1년간 보관돼요.
            </Text>
          </View>

          <PixelButton
            label="문의 보내기"
            block
            onPress={() => { void onSubmit(); }}
            busy={sending}
            disabled={!canSend}
          />

          <PixelDots style={styles.divider} />

          <Pressable
            onPress={() => { void Linking.openURL(`mailto:${SUPPORT_EMAIL}`); }}
            accessibilityRole="link"
            accessibilityLabel={`이메일로 문의, ${SUPPORT_EMAIL}`}
            style={({ pressed }) => [
              styles.emailRow,
              { backgroundColor: pressed ? colors.chip : 'transparent' },
            ]}
          >
            <Text style={[styles.emailLabel, { color: colors.sub, fontFamily: fonts.body }]}>
              이메일로 문의
            </Text>
            <Text style={[styles.emailAddr, { color: colors.accentText, fontFamily: fonts.chrome }]}>
              {SUPPORT_EMAIL}
            </Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  body: { padding: 16, gap: 16 },
  infoLine: { fontSize: 13, lineHeight: 19 },
  form: { gap: 16 },
  textarea: { minHeight: 160, textAlignVertical: 'top' },
  hint: { fontSize: 12, lineHeight: 18 },
  link: { textDecorationLine: 'underline' },
  divider: { marginTop: 6 }, // spacing-ok: 문의 보내기 아래 안쪽 2 + 본문 gap 16 + 6 = 보이는 24
  emailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    minHeight: MIN_TOUCH,
    borderRadius: 0,
  },
  emailLabel: { fontSize: 13, lineHeight: 18 },
  emailAddr: { fontSize: 13, lineHeight: 18, textDecorationLine: 'underline' },
});
