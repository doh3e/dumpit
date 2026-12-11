import { useLocation } from 'react-router-dom'
import PrivacyPolicyContent from '../components/PrivacyPolicyContent'
import useDocumentTitle, { titleFor } from '../hooks/useDocumentTitle'

export default function PrivacyPage() {
  useDocumentTitle(titleFor(useLocation().pathname))
  return <PrivacyPolicyContent />
}
