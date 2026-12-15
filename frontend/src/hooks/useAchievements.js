import { useCallback, useEffect, useRef, useState } from 'react'
import api from '../services/api'
import { notifyToast } from '../services/notifyToast'
import { useToast } from './useToast'
import { useAuth } from './useAuth'

function objectParticle(word) {
  if (!word) return '을'
  const trimmed = word.trim()
  const ch = trimmed.charCodeAt(trimmed.length - 1)
  if (ch >= 0xac00 && ch <= 0xd7a3) {
    return (ch - 0xac00) % 28 !== 0 ? '을' : '를'
  }
  const last = trimmed[trimmed.length - 1]
  if ('013678'.includes(last)) return '을'
  return '를'
}

export default function useAchievements() {
  const { refreshCoins } = useAuth()
  const toast = useToast()
  const [achievements, setAchievements] = useState(null)
  const [achievementsLoading, setAchievementsLoading] = useState(true)
  const [achievementsFailed, setAchievementsFailed] = useState(false)
  const shownAchievedRef = useRef(new Set())
  const showToastRef = useRef(notifyToast)
  const refreshCoinsRef = useRef(refreshCoins)

  showToastRef.current = toast?.showToast ?? notifyToast
  refreshCoinsRef.current = refreshCoins

  const showToast = useCallback((message, type = 'error') => {
    showToastRef.current(message, type)
  }, [])

  const announceNewlyAchieved = useCallback((data) => {
    const newly = Array.isArray(data?.newlyAchieved) ? data.newlyAchieved : []
    if (newly.length === 0) return
    const items = Array.isArray(data?.items) ? data.items : []
    const fresh = []
    for (const entry of newly) {
      const code = typeof entry === 'string' ? entry : entry?.code
      if (!code || shownAchievedRef.current.has(code)) continue
      shownAchievedRef.current.add(code)
      const matched = items.find((it) => it.code === code)
      const title = (typeof entry === 'object' && entry?.title) || matched?.title || ''
      if (title) fresh.push({ code, title })
    }
    if (fresh.length === 0) return
    const first = fresh[0]
    const message = fresh.length === 1
      ? `‘${first.title}’${objectParticle(first.title)} 이뤘어요 · 전용 꾸미기를 받았어요`
      : `‘${first.title}’ 외 ${fresh.length - 1}개 업적을 이뤘어요 · 전용 꾸미기를 받았어요`
    showToast(message, 'success')
    window.dispatchEvent(new CustomEvent('dumpit:catalog-updated'))
    refreshCoinsRef.current?.()
  }, [showToast])

  const loadAchievements = useCallback((options = {}) => {
    const { silent = false, live = () => true } = options
    if (!silent) {
      setAchievementsLoading(true)
      setAchievementsFailed(false)
    }
    return api.get('/me/achievements', silent ? { silent: true } : undefined)
      .then((res) => {
        if (!live()) return
        setAchievements(res.data)
        setAchievementsFailed(false)
        announceNewlyAchieved(res.data)
      })
      .catch(() => {
        if (!silent) {
          setAchievements(null)
          setAchievementsFailed(true)
        }
      })
      .finally(() => {
        if (!silent) setAchievementsLoading(false)
      })
  }, [announceNewlyAchieved])

  useEffect(() => { loadAchievements() }, [loadAchievements])

  const items = Array.isArray(achievements?.items) ? achievements.items : []
  const achTotal = achievements?.totalCount ?? items.length
  const achDoneCount = achievements?.achievedCount ?? items.filter(item => item.achieved).length
  return { achievements, items, achTotal, achDoneCount, achievementsLoading, achievementsFailed, loadAchievements }
}
