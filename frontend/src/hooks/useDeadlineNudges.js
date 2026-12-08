import { useCallback, useEffect, useState } from 'react'
import api from '../services/api'
import { getNotificationPermission, showBrowserNotification } from '../utils/notifications'
import { getUserSettings } from '../services/userSettings'
import { parseDate } from '../utils/dates'

const NOTIFIED_KEY = 'dumpit.deadlineNudges.notified'
const THRESHOLD_WINDOW_MIN = 5

const THRESHOLD_LABELS = {
  720: '12시간 전',
  360: '6시간 전',
  180: '3시간 전',
  60:  '1시간 전',
  30:  '30분 전',
  10:  '10분 전',
}

export function formatRemaining(deadline) {
  const date = parseDate(deadline)
  if (!date || Number.isNaN(date.getTime())) return ''

  const diffMs = date.getTime() - Date.now()
  const absMinutes = Math.max(1, Math.floor(Math.abs(diffMs) / 60000))
  const hours = Math.floor(absMinutes / 60)
  const minutes = absMinutes % 60

  if (diffMs < 0) {
    if (hours >= 24) return `${Math.floor(hours / 24)}일 지남`
    if (hours > 0) return `${hours}시간 지남`
    return `${minutes}분 지남`
  }

  if (hours >= 1) return `${hours}시간 ${minutes}분 남음`
  return `${minutes}분 남음`
}

// 늘 켜진 곳(Header)에서 한 번만 부른다. 폴링·브라우저 알림의 유일한 주인이고 메뉴는 이 상태를 보여주기만 한다.
export default function useDeadlineNudges() {
  const [permission, setPermission] = useState(getNotificationPermission)
  const [nudges, setNudges] = useState([])

  const fetchNudges = useCallback(() => {
    api.get('/notifications/deadline-nudges')
      .then((res) => setNudges(res.data))
      .catch(() => setNudges([]))
  }, [])

  useEffect(() => {
    setPermission(getNotificationPermission())
    fetchNudges()

    const interval = window.setInterval(fetchNudges, 60000)
    window.addEventListener('focus', fetchNudges)

    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', fetchNudges)
    }
  }, [fetchNudges])

  useEffect(() => {
    if (permission !== 'granted' || nudges.length === 0) return
    const { notificationsEnabled, notificationThresholds } = getUserSettings()
    if (!notificationsEnabled) return

    const selectedThresholds = notificationThresholds

    let notified = []
    try {
      notified = JSON.parse(window.localStorage.getItem(NOTIFIED_KEY) || '[]')
    } catch {
      notified = []
    }

    const notifiedSet = new Set(notified)

    const fire = (body, tag) => {
      void showBrowserNotification('Dumpit! 마감 알림', {
        body,
        icon: '/favicon-48x48.png',
        tag,
      }, '/dashboard')
    }

    let count = 0
    for (const task of nudges) {
      if (count >= 5) break

      // 처음 감지 시 (항상)
      const firstKey = `${task.taskId}:${task.deadline}:first`
      if (!notifiedSet.has(firstKey)) {
        fire(`${task.title} · ${formatRemaining(task.deadline)}`, firstKey)
        notifiedSet.add(firstKey)
        count++
      }

      // 유저가 선택한 시점별 알림
      const deadline = parseDate(task.deadline)
      if (!deadline) continue
      const minutesLeft = (deadline.getTime() - Date.now()) / 60000

      for (const thresholdMin of selectedThresholds) {
        if (count >= 5) break
        const key = `${task.taskId}:${task.deadline}:${thresholdMin}`
        if (!notifiedSet.has(key)) {
          const diff = minutesLeft - thresholdMin
          if (diff >= -THRESHOLD_WINDOW_MIN && diff <= THRESHOLD_WINDOW_MIN && minutesLeft > 0) {
            fire(`${task.title} · ${THRESHOLD_LABELS[thresholdMin]} 마감 예정`, key)
            notifiedSet.add(key)
            count++
          }
        }
      }
    }

    window.localStorage.setItem(NOTIFIED_KEY, JSON.stringify([...notifiedSet].slice(-200)))
  }, [nudges, permission])

  return { nudges, urgentCount: nudges.length }
}
