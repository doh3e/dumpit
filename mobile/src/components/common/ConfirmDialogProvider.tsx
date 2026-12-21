import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { announce } from '../../a11y/announce';
import { useTheme } from '../../theme/useTheme';
import PixelButton from './PixelButton';
import PixelFrame from './PixelFrame';

export type ConfirmOptions = {
  title: string;
  body: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** 파괴 동작 확인: 확인 버튼을 위험색 계단 테두리 + dangerText로 표시 */
  danger?: boolean;
  /** 닫기 경고(§5): 왼쪽 [계속 쓰기](cancel)를 대표 채움, 오른쪽 [닫기](confirm)를 보조 테두리로 배치 */
  primaryFirst?: boolean;
  /** 안내 전용(예: 계정 복구 완료): [확인] 버튼 하나만 표시 */
  singleButton?: boolean;
};

type QueueEntry = {
  options: ConfirmOptions;
  resolve: (confirmed: boolean) => void;
};

type ConfirmApi = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmDialogContext = createContext<ConfirmApi | null>(null);

/**
 * 공용 도트 확인창 공급자(설계 §4·§5·§7).
 * RN <Modal transparent>로 바텀시트 포털 위에도 항상 최상단에 뜬다.
 * BottomSheetModalProvider 바깥(ToastProvider와 같은 층)에 마운트해야 시트 안팎 어디서나 안전하다.
 */
export function ConfirmDialogProvider({ children }: { children: ReactNode }) {
  const { colors, fonts } = useTheme();
  const [active, setActive] = useState<QueueEntry | null>(null);
  const activeRef = useRef<QueueEntry | null>(null);
  const queueRef = useRef<QueueEntry[]>([]);

  useEffect(() => () => {
    const current = activeRef.current;
    activeRef.current = null;
    if (current) current.resolve(false);
    const pending = queueRef.current.splice(0);
    for (const entry of pending) entry.resolve(false);
  }, []);

  const confirm = useCallback<ConfirmApi>((options) => {
    return new Promise<boolean>((resolve) => {
      const entry: QueueEntry = { options, resolve };
      if (activeRef.current) {
        queueRef.current.push(entry);
        return;
      }
      activeRef.current = entry;
      setActive(entry);
      announce(`${options.title}. ${options.body}`);
    });
  }, []);

  const finish = useCallback((result: boolean) => {
    const current = activeRef.current;
    if (!current) return;
    const next = queueRef.current.shift() ?? null;
    activeRef.current = next;
    setActive(next);
    current.resolve(result);
    if (next) announce(`${next.options.title}. ${next.options.body}`);
  }, []);

  const value = useMemo(() => confirm, [confirm]);

  const opts = active?.options;
  const confirmLabel = opts?.confirmLabel ?? '확인';
  const cancelLabel = opts?.cancelLabel ?? '취소';
  const dismissResult = opts?.singleButton ? true : false;

  return (
    <ConfirmDialogContext.Provider value={value}>
      {children}
      <Modal
        visible={active != null}
        transparent
        animationType="none"
        statusBarTranslucent
        onRequestClose={() => finish(dismissResult)}
      >
        {opts ? (
          <View style={styles.root} accessibilityViewIsModal>
            <Pressable
              testID="confirm-backdrop"
              accessibilityRole="button"
              accessibilityLabel="닫기"
              onPress={() => finish(dismissResult)}
              style={[StyleSheet.absoluteFill, { backgroundColor: colors.edge, opacity: 0.55 }]}
            />
            <View style={styles.center} pointerEvents="box-none">
              <PixelFrame
                testID="confirm-dialog"
                color={colors.pxLine}
                thickness={2}
                drop={{ color: colors.pxLine, height: 6, opacity: 0.25 }}
                style={[styles.card, { backgroundColor: colors.card }]}
              >
                <Text
                  accessibilityRole="header"
                  style={[styles.title, { color: colors.fg, fontFamily: fonts.displayBold }]}
                >
                  {opts.title}
                </Text>
                <Text style={[styles.body, { color: colors.fg, fontFamily: fonts.body }]}>
                  {opts.body}
                </Text>
                <View style={styles.actions}>
                  {opts.singleButton ? (
                    <PixelButton label={confirmLabel} onPress={() => finish(true)} style={styles.action} />
                  ) : opts.primaryFirst ? (
                    <>
                      <PixelButton label={cancelLabel} onPress={() => finish(false)} style={styles.action} />
                      <PixelButton label={confirmLabel} secondary onPress={() => finish(true)} style={styles.action} />
                    </>
                  ) : (
                    <>
                      <PixelButton label={cancelLabel} secondary onPress={() => finish(false)} style={styles.action} />
                      <PixelButton
                        label={confirmLabel}
                        danger={opts.danger}
                        onPress={() => finish(true)}
                        style={styles.action}
                      />
                    </>
                  )}
                </View>
              </PixelFrame>
            </View>
          </View>
        ) : null}
      </Modal>
    </ConfirmDialogContext.Provider>
  );
}

export function useConfirm(): ConfirmApi {
  const ctx = useContext(ConfirmDialogContext);
  if (!ctx) throw new Error('useConfirm은 ConfirmDialogProvider 안에서만 사용');
  return ctx;
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  center: {
    width: '100%',
    maxWidth: 312,
    zIndex: 1,
  },
  card: {
    width: '100%',
    padding: 16,
    gap: 8,
  },
  title: {
    fontSize: 16,
    lineHeight: 22,
  },
  body: {
    fontSize: 14,
    lineHeight: 21,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  // 계단 테두리 2가 버튼 상자 밖에 그려진다: 보이는 간격 = 2 + gap 8 + 2 − 2·2 = 8(웹 .px-dlg-foot), 오른쪽 끝은 안쪽 16 선
  action: { marginHorizontal: 2 }, // spacing-ok: 바깥 2px 계단 테두리 자리
});
