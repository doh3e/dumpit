import { createContext, useContext } from 'react';

/**
 * 현재 로그인된 계정 식별자(email)만 분리해 전달하는 경량 컨텍스트.
 * AuthContext의 네이티브 GoogleSignin 의존을 폼·시트 모듈로 끌어들이지 않기 위해 분리한다.
 */
export const AccountKeyContext = createContext<string | null>(null);

/** AuthProvider 바깥(고립된 컴포넌트 테스트 등)에서도 안전하게 계정 키를 읽는다 */
export function useOptionalAccountKey(): string | null {
  return useContext(AccountKeyContext);
}
