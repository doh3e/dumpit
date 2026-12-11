import { Link, useLocation } from 'react-router-dom'
import LegalPage, { LegalBox } from '../components/legal/LegalPage'
import useDocumentTitle, { titleFor } from '../hooks/useDocumentTitle'

const SECTIONS = [
  {
    title: '1. 직접 삭제하기',
    body: (
      <>
        <p><strong>웹사이트</strong>: 로그인 후 마이페이지 → 회원 탈퇴</p>
        <p><strong>안드로이드 앱</strong>: MY 탭 → 설정 → 회원 탈퇴</p>
      </>
    ),
  },
  {
    title: '2. 계정을 유지하고 일부 데이터만 삭제하기',
    body: (
      <>
        <p>
          계정을 삭제하지 않아도, 등록한 할 일·아이디어·루틴은 웹사이트와 앱에서
          언제든 <strong>직접 삭제</strong>할 수 있습니다.
        </p>
        <p>
          직접 삭제하기 어려운 데이터(예: 브레인덤프 원문과 정리 결과, 활동 기록, AI 사용 기록)의 삭제를 원하시면 아래 이메일로
          요청해 주세요. 본인 확인 후 해당 데이터만 삭제해 드립니다. 제목에 “데이터 삭제 요청”을
          적어주시면 빠르게 확인할 수 있습니다.
        </p>
      </>
    ),
  },
  {
    title: '3. 앱을 이미 삭제한 경우',
    body: (
      <>
        <p>
          앱을 지웠거나 서비스에 접속하기 어려운 경우, 가입에 사용한 Google 계정 이메일 주소로
          아래 주소에 삭제를 요청해 주세요. 본인 확인 후 처리해 드립니다.
        </p>
        <LegalBox>
          <p>
            <strong>이메일</strong>:{' '}
            <a href="mailto:dumpitadmin@gmail.com">dumpitadmin@gmail.com</a>
          </p>
          <p className="legal-sub">제목에 “계정 삭제 요청”을 적어주시면 빠르게 확인할 수 있습니다.</p>
        </LegalBox>
      </>
    ),
  },
  {
    title: '4. 삭제되는 데이터와 시점',
    body: (
      <>
        <p>
          탈퇴하면 <strong>즉시</strong> 서비스 이용이 중단되고, 등록한 할 일·아이디어·루틴·브레인덤프를
          더 이상 볼 수 없게 됩니다. 푸시 알림 발송을 위한 기기 정보도 이때 바로 삭제됩니다.
        </p>
        <p>
          착오로 탈퇴한 경우를 위하여 <strong>30일</strong> 동안 계정과 데이터를 복구 목적으로 보관합니다.
          이 기간에 같은 Google 계정으로 다시 로그인하면 탈퇴가 취소되고 기록이 그대로 복구됩니다.
        </p>
        <p>
          30일이 지나면 계정 정보(이메일, 이름, 프로필 이미지, Google 계정 식별자)와 할 일·아이디어·루틴·브레인덤프·코인 및
          구매 내역이 <strong>복구할 수 없도록 완전히 삭제</strong>됩니다. 해당 이용자의 활동 로그와
          AI 사용 로그도 함께 삭제됩니다.
        </p>
        <p>
          다만 문의 처리 기록은 분쟁 대응을 위하여 계정과의 연결을 끊은 뒤 처리 완료일부터 1년간 보관한 후 파기합니다.
          자세한 내용은{' '}
          <Link to="/privacy">개인정보처리방침</Link>
          의 보유 및 이용 기간 항목을 참고해 주세요.
        </p>
      </>
    ),
  },
  {
    title: '5. Google 계정 연결 해제',
    body: (
      <p>
        탈퇴 시 서비스에 부여된 Google 권한은 자동으로 해제됩니다. 직접 확인하거나 해제하려면
        Google 계정의 보안 설정에서 “서드파티 앱 및 서비스” 항목을 확인하시면 됩니다.
      </p>
    ),
  },
]

// Google Play는 앱 내 삭제 경로와 별개로, 앱을 이미 지운 이용자도 볼 수 있는 웹 삭제 요청 경로를 요구한다(Play Console 데이터 안전 섹션에 이 주소를 제출).
export default function AccountDeletionPage() {
  useDocumentTitle(titleFor(useLocation().pathname))
  return (
    <LegalPage
      current="deletion"
      title="계정 및 데이터 삭제"
      intro={(
        <p>
          덤핏(Dumpit!) 계정과 계정에 저장된 데이터를 삭제하는 방법을 안내합니다.
          웹사이트와 안드로이드 앱 모두 동일하게 적용됩니다.
        </p>
      )}
      sections={SECTIONS}
    />
  )
}
