import { GoogleSignin, isErrorWithCode } from '@react-native-google-signin/google-signin';
import { isAxiosError } from 'axios';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Alert } from 'react-native';
import {
  fetchMe,
  loginWithGoogleIdToken,
  loginWithRestoreConfirm,
  logout,
  type MeResponse,
} from '../api/auth';
import { api } from '../api/client';
import { AppError, GoogleSignInError } from '../api/errors';
import { bypassReauth, installSilentReauth } from '../api/reauth';
import { clearDraft, pruneExpiredDrafts } from '../brainDump/draft';
import { clearPendingDump, pruneExpiredPendingDumps } from '../brainDump/pending';
import { clearResultDraft, pruneExpiredResultDrafts } from '../brainDump/resultDraft';
import { registerPushDevice, unregisterPushDevice } from '../push/fcm';
import { clearWidgetMirrors } from '../widget/mirror';

/** 웹 클라이언트 ID는 공개 식별자 — .env 없이 빌드되는 EAS preview/production에서도 로그인이 되도록 프로드 값을 폴백으로 둔다(api/client.ts의 PROD_API_URL과 같은 패턴) */
const PROD_GOOGLE_WEB_CLIENT_ID =
  '372628852315-pnrv63va69uf2daq101t7utjh93h1abo.apps.googleusercontent.com';

GoogleSignin.configure({
  webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? PROD_GOOGLE_WEB_CLIENT_ID,
});

/** 세션 만료 시(24h) 저장된 구글 계정으로 조용히 재로그인 — 성공하면 원요청이 재시도된다 */
async function silentReauth(): Promise<boolean> {
  try {
    const result = await GoogleSignin.signInSilently();
    const idToken = result.type === 'success' ? result.data?.idToken : null;
    if (!idToken) return false;
    // 이용자가 누른 로그인이 아니므로 탈퇴 철회는 금지(allowRestore=false).
    // 내부 /auth/me가 다시 401이어도 인터셉터의 pending(자기 자신)을 기다리지 않도록 우회.
    await loginWithGoogleIdToken(idToken, { allowRestore: false, meConfig: bypassReauth() });
    return true;
  } catch {
    return false;
  }
}

// 모듈 로드 시 1회 설치 (Provider 리렌더와 무관)
installSilentReauth(api, silentReauth);

/** 유예 중 탈퇴 계정 — 복구 의사를 묻는다. 다이얼로그 밖 터치·아니요 모두 거절로 본다. */
function confirmRestore(): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      '탈퇴처리가 진행중인 계정입니다',
      '복구하시겠습니까?\n복구하면 탈퇴 신청이 취소되고 예전 기록이 모두 그대로 돌아옵니다.',
      [
        { text: '아니요', style: 'cancel', onPress: () => resolve(false) },
        { text: '복구하기', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

type AuthState = {
  me: MeResponse | null;
  loading: boolean;
  signInWithGoogle(): Promise<void>;
  signOut(opts?: { afterWithdrawal?: boolean }): Promise<void>;
  refresh(): Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<MeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const refreshGenerationRef = useRef(0);
  const mountedRef = useRef(true);

  const invalidateRefreshes = useCallback(() => {
    refreshGenerationRef.current += 1;
  }, []);

  const canCommitRefresh = useCallback((generation: number) => (
    mountedRef.current && generation === refreshGenerationRef.current
  ), []);

  const commitRefreshSuccess = useCallback((generation: number, nextMe: MeResponse) => {
    if (!canCommitRefresh(generation)) return;
    setMe(nextMe);
    void registerPushDevice();
  }, [canCommitRefresh]);

  const commitRefreshFailure = useCallback((generation: number, error: unknown) => {
    if (!canCommitRefresh(generation)) return;
    const status = isAxiosError(error) ? error.response?.status : undefined;
    if (status === 401 || status === 403) setMe(null);
  }, [canCommitRefresh]);

  const commitRefreshComplete = useCallback((generation: number) => {
    if (canCommitRefresh(generation)) setLoading(false);
  }, [canCommitRefresh]);

  const refresh = useCallback(async () => {
    const generation = ++refreshGenerationRef.current;
    try {
      const nextMe = await fetchMe(); // 세션 쿠키가 살아있으면 자동 로그인
      commitRefreshSuccess(generation, nextMe);
    } catch (error) {
      // 인증 거부(401/403)만 로그아웃 처리 — 타임아웃·5xx 같은 일시 오류로 쫓아내지 않는다
      commitRefreshFailure(generation, error);
    } finally {
      commitRefreshComplete(generation);
    }
  }, [commitRefreshComplete, commitRefreshFailure, commitRefreshSuccess]);

  useEffect(() => {
    mountedRef.current = true;
    void pruneExpiredDrafts().catch(() => undefined);
    void pruneExpiredResultDrafts().catch(() => undefined);
    void pruneExpiredPendingDumps().catch(() => undefined);
    const generation = ++refreshGenerationRef.current;
    void fetchMe()
      .then((nextMe) => commitRefreshSuccess(generation, nextMe), (error) => commitRefreshFailure(generation, error))
      .finally(() => commitRefreshComplete(generation));
    return () => {
      mountedRef.current = false;
      invalidateRefreshes();
    };
  }, [commitRefreshComplete, commitRefreshFailure, commitRefreshSuccess, invalidateRefreshes]);

  const signInWithGoogle = useCallback(async () => {
    let result: Awaited<ReturnType<typeof GoogleSignin.signIn>>;
    try {
      await GoogleSignin.hasPlayServices();
      result = await GoogleSignin.signIn();
    } catch (e) {
      // 네이티브 에러의 code(예: '10'=앱 서명 미등록)가 화면에 GSI-<code>로 노출돼야 캡처만으로 원인을 잡는다
      if (isErrorWithCode(e)) throw new GoogleSignInError(String(e.code), e.message);
      throw e;
    }
    if (result.type === 'cancelled') return;
    const idToken = result.data?.idToken;
    if (!idToken) throw new AppError('NO_ID_TOKEN', '구글에서 ID 토큰을 받지 못했어요. 다시 시도해주세요.');
    // 로그인 버튼만으로는 복구 의사로 보지 않는다 — 유예 중 계정이면 서버 신호를 받아
    // "복구하시겠습니까?"를 묻고, 동의한 재시도에서만 탈퇴가 철회된다
    const login = await loginWithRestoreConfirm(idToken, confirmRestore);
    if (!login) return; // 복구 거절 — 로그아웃 상태 그대로
    const { restored, ...me } = login;
    if (!mountedRef.current) return;
    invalidateRefreshes();
    setMe(me);
    setLoading(false);
    void registerPushDevice();
    // 탈퇴 유예 중 복구에 동의하고 들어온 경우 — 서버가 계정과 기록을 되살렸다
    if (restored) {
      Alert.alert('다시 오셨네요!', '탈퇴 신청이 취소되었어요.\n할 일과 아이디어, 루틴까지 예전 기록이 모두 그대로 돌아왔습니다.');
    }
  }, [invalidateRefreshes]);

  /**
   * @param afterWithdrawal 탈퇴 직후 호출 — 서버가 탈퇴 처리에서 이미 기기 토큰을 지웠고 계정도
   *   비활성이라, 기기 토큰 해제 요청은 어차피 401로 막힌다. 헛되이 보내지 않는다.
   */
  const signOut = useCallback(async ({ afterWithdrawal = false } = {}) => {
    const accountKey = me?.email ?? null;
    invalidateRefreshes();
    // 세션이 살아있는 동안 서버에서 기기 토큰을 지운다
    if (!afterWithdrawal) await unregisterPushDevice();
    void clearWidgetMirrors(); // 위젯 미러도 함께 비운다 — 다음 401까지 이전 유저 목록이 남지 않도록
    try { await logout(); } catch { /* 서버 실패해도 로컬은 정리 */ }
    try { await GoogleSignin.signOut(); } catch { /* noop */ }
    invalidateRefreshes();
    if (mountedRef.current) {
      setMe(null);
      setLoading(false);
    }
    if (accountKey) {
      // v2 결과 초안·보내는 중 표식은 저장소 예외를 스스로 삼킨다.
      await Promise.all([clearResultDraft(accountKey), clearPendingDump(accountKey)]).catch(() => undefined);
      try {
        await clearDraft(accountKey);
      } catch {
        if (mountedRef.current) {
          Alert.alert('초안 삭제 실패', '로그아웃했지만 이 기기의 원문 초안을 지우지 못했어요.');
        }
      }
    }
  }, [invalidateRefreshes, me?.email]);

  const value = useMemo(
    () => ({ me, loading, signInWithGoogle, signOut, refresh }),
    [me, loading, signInWithGoogle, signOut, refresh],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth는 AuthProvider 안에서만 사용');
  return ctx;
}
