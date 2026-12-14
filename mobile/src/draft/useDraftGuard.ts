import { useCallback, useEffect, useRef, useState } from 'react';
import { useOptionalAccountKey } from '../auth/accountKey';
import { useConfirm } from '../components/common/ConfirmDialogProvider';
import { clearFormDraft, readFormDraft, writeFormDraft } from './formDraft';

export const DRAFT_CLOSE_CONFIRM = {
  title: '저장하지 않은 내용',
  body: '닫아도 임시저장돼요. 앱을 완전히 끄면 사라져요.',
  cancelLabel: '계속 쓰기',
  confirmLabel: '닫기',
  primaryFirst: true,
} as const;

type Options<T> = {
  /** 창별 고유 키(예: 'task:new', `task:edit:${taskId}`). null이면 비활성 */
  formKey: string | null;
  /** 계정 키 — 생략하면 현재 로그인 계정(AuthContext)을 사용 */
  accountKey?: string | null;
  /** 열려 있는 동안만 자동 임시저장·지우기 동작 */
  enabled: boolean;
  /** 새 창은 글 칸이 비어 있지 않을 때, 수정 창은 초기값과 달라졌을 때 true */
  isDirty: boolean;
  /** 메모리에 보관할 현재 폼 상태 스냅샷 */
  snapshot: T;
};

/**
 * 쓰던 창 닫기 경고 + 세션 임시저장 훅(설계 §5 · §9.1 · draft_guard_v1 기준).
 * - 쓰는 동안 자동 임시저장
 * - 다시 열면 readDraft()로 복원하고 DraftRestoredStrip 표시 상태 관리
 * - 내용이 있는 채로 닫을 때 [계속 쓰기](채움) / [닫기](테두리) 도트 확인창 표시
 */
export function useDraftGuard<T>({
  formKey,
  accountKey: accountKeyProp,
  enabled,
  isDirty,
  snapshot,
}: Options<T>) {
  const authAccountKey = useOptionalAccountKey();
  const accountKey = accountKeyProp !== undefined ? accountKeyProp : authAccountKey;
  const confirm = useConfirm();
  const [restored, setRestored] = useState(false);
  const closingPromptRef = useRef(false);
  const latestRef = useRef({ accountKey, formKey, isDirty, snapshot });

  useEffect(() => {
    latestRef.current = { accountKey, formKey, isDirty, snapshot };
  }, [accountKey, formKey, isDirty, snapshot]);

  // 열려 있는 동안 편집 변화에 맞춰 즉시 세션 메모리에 동기화
  useEffect(() => {
    if (!enabled || !accountKey || !formKey) return;
    if (isDirty) {
      writeFormDraft(accountKey, formKey, snapshot);
    } else {
      clearFormDraft(accountKey, formKey);
    }
  }, [enabled, accountKey, formKey, isDirty, snapshot]);

  const loadDraft = useCallback((overrideFormKey?: string | null): T | null => {
    const key = overrideFormKey !== undefined ? overrideFormKey : latestRef.current.formKey;
    const acc = latestRef.current.accountKey;
    if (!acc || !key) {
      setRestored(false);
      return null;
    }
    const saved = readFormDraft<T>(acc, key);
    setRestored(saved != null);
    return saved;
  }, []);

  const clearDraft = useCallback((overrideFormKey?: string | null) => {
    const key = overrideFormKey !== undefined ? overrideFormKey : latestRef.current.formKey;
    const acc = latestRef.current.accountKey;
    if (acc && key) clearFormDraft(acc, key);
    setRestored(false);
  }, []);

  const dismissRestoredBanner = useCallback(() => {
    setRestored(false);
  }, []);

  const requestClose = useCallback(async (onConfirmClose: () => void): Promise<boolean> => {
    const { isDirty: dirty, accountKey: acc, formKey: key, snapshot: current } = latestRef.current;
    if (!dirty) {
      onConfirmClose();
      return true;
    }
    if (closingPromptRef.current) return false;
    closingPromptRef.current = true;
    try {
      if (acc && key) writeFormDraft(acc, key, current);
      const shouldClose = await confirm(DRAFT_CLOSE_CONFIRM);
      if (shouldClose) {
        onConfirmClose();
      }
      return shouldClose;
    } finally {
      closingPromptRef.current = false;
    }
  }, [confirm]);

  return {
    restored,
    loadDraft,
    clearDraft,
    dismissRestoredBanner,
    requestClose,
  };
}
