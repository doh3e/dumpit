import { useCallback } from 'react';
import { useConfirm } from '../components/common/ConfirmDialogProvider';
import { resetSession } from './store';

// 토스트는 주입받는다 — ToastProvider를 import하면 ToastProvider → 줄 가시성 → … 순환에 끼기 쉽다
export type ResetToast = { error(message: string): void };

/** 리셋 — 정산이 실패(오프라인)하면 세션을 남기고 오류 토스트를 띄운다 */
export async function resetPomodoro(toast: ResetToast): Promise<void> {
  const ok = await resetSession();
  if (!ok) toast.error('오프라인이라 완료 세트를 정산하지 못했어요. 연결 후 다시 리셋해주세요.');
}

/** ■·리셋 버튼 — 도트 확인창으로 확인을 받은 뒤 resetPomodoro */
export function useResetConfirm(toast: ResetToast): () => void {
  const confirm = useConfirm();
  return useCallback(() => {
    void confirm({
      title: '타이머 리셋',
      body: '지금까지 완료한 세트는 정산돼요.',
      cancelLabel: '취소',
      confirmLabel: '리셋',
      danger: true,
    }).then((ok) => {
      if (ok) void resetPomodoro(toast);
    });
  }, [confirm, toast]);
}
