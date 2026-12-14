import type { QueryClient } from '@tanstack/react-query';
import { fetchNotices } from '../api/notices';
import type { NoticePage, NoticeResponse } from '../api/types';
import { parseDate } from '../tasks/dates';

const memoryNotices = new Map<string, NoticeResponse>();

export function formatNoticeDate(iso: string | null | undefined): string {
  const d = parseDate(iso);
  if (!d) return '';
  const yy = String(d.getFullYear()).slice(-2);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yy}.${mm}.${dd}`;
}

export function rememberNotice(notice: NoticeResponse): void {
  memoryNotices.set(notice.noticeId, notice);
}

export function rememberNotices(notices: readonly NoticeResponse[]): void {
  for (const n of notices) {
    memoryNotices.set(n.noticeId, n);
  }
}

export function getCachedNotice(noticeId: string, queryClient?: QueryClient): NoticeResponse | null {
  const direct = memoryNotices.get(noticeId);
  if (direct) return direct;
  if (!queryClient) return null;
  const cachedPages = queryClient.getQueriesData<NoticePage>({ queryKey: ['notices'] });
  for (const [, page] of cachedPages) {
    if (!page) continue;
    const found =
      page.pinned.find((n) => n.noticeId === noticeId)
      ?? page.notices.find((n) => n.noticeId === noticeId);
    if (found) {
      rememberNotice(found);
      return found;
    }
  }
  return null;
}

/**
 * 공지 단건 API가 없으므로 캐시 미스 시 페이지 목록을 순차 조회해 해당 공지를 찾는다.
 */
export async function fetchNoticeById(noticeId: string, queryClient?: QueryClient): Promise<NoticeResponse | null> {
  const cached = getCachedNotice(noticeId, queryClient);
  if (cached) return cached;

  const first = await fetchNotices(0);
  rememberNotices(first.pinned);
  rememberNotices(first.notices);
  const fromFirst =
    first.pinned.find((n) => n.noticeId === noticeId)
    ?? first.notices.find((n) => n.noticeId === noticeId);
  if (fromFirst) return fromFirst;

  const maxPages = Math.min(first.totalPages, 20);
  for (let p = 1; p < maxPages; p += 1) {
    const next = await fetchNotices(p);
    rememberNotices(next.pinned);
    rememberNotices(next.notices);
    const hit = next.notices.find((n) => n.noticeId === noticeId);
    if (hit) return hit;
  }
  return null;
}

export function clearNoticeCacheForTest(): void {
  memoryNotices.clear();
}
