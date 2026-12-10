import { useEffect, useState } from 'react'

const isDark = () => document.documentElement.dataset.theme === 'dark'

/** 지금 테마가 다크인지. 설정에서 테마를 바꾸면(<html data-theme>) 바로 다시 그린다. */
export default function useDarkTheme() {
  const [dark, setDark] = useState(isDark)
  useEffect(() => {
    const observer = new MutationObserver(() => setDark(isDark()))
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => observer.disconnect()
  }, [])
  return dark
}
