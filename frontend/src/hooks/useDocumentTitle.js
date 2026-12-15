import { useEffect } from 'react'

const DEFAULT = '덤핏(Dumpit!)'
const ROUTE_NAMES = {
  '/dashboard': '대시보드', '/brain-dump': '브레인덤프', '/ideas': '아이디어',
  '/routines': '루틴', '/shop': '상점', '/mypage': '마이페이지', '/mypage/stats': '통계',
  '/mypage/achievements': '업적',
  '/notices': '공지사항', '/help': '도움말', '/settings': '설정', '/admin': '관리자',
  '/privacy': '개인정보 처리방침', '/terms': '서비스 이용약관', '/account-deletion': '계정 삭제',
}

export function titleFor(pathname) {
  const name = ROUTE_NAMES[pathname]
  return name ? `${name} | 덤핏` : DEFAULT
}

export default function useDocumentTitle(title) {
  useEffect(() => { document.title = title }, [title])
}
