import {
  parseDate, isSameLocalDate, isToday, formatTime, formatDeadline,
  toLocalDateTimeString, toLocalDateString, formatDueLabel,
} from '../dates';

describe('formatDueLabel', () => {
  const now = new Date(2026, 8, 13, 10, 0);

  it('마감이 없거나 읽을 수 없으면 언젠가다', () => {
    expect(formatDueLabel(null, now)).toBe('언젠가');
    expect(formatDueLabel(undefined, now)).toBe('언젠가');
    expect(formatDueLabel('날짜 아님', now)).toBe('언젠가');
  });

  it('같은 날은 오늘 HH:MM이다', () => {
    expect(formatDueLabel('2026-09-13T18:00:00', now)).toBe('오늘 18:00');
    expect(formatDueLabel('2026-09-13T08:05:00', now)).toBe('오늘 08:05');
  });

  it('다음 날은 내일 HH:MM이다', () => {
    expect(formatDueLabel('2026-09-14T09:30:00', now)).toBe('내일 09:30');
  });

  it('월말·연말을 넘겨도 다음 날이면 내일이다', () => {
    const newYearsEve = new Date(2026, 11, 31, 22, 0);
    expect(formatDueLabel('2027-01-01T00:30:00', newYearsEve)).toBe('내일 00:30');
    expect(formatDueLabel('2026-10-01T12:00:00', new Date(2026, 8, 30, 9, 0))).toBe('내일 12:00');
  });

  it('그 밖의 날은 M/D(요일) HH:MM이다', () => {
    expect(formatDueLabel('2026-09-16T12:00:00', now)).toBe('9/16(수) 12:00');
    expect(formatDueLabel('2026-09-12T09:00:00', now)).toBe('9/12(토) 09:00');
    expect(formatDueLabel('2027-01-01T07:00:00', now)).toBe('1/1(금) 07:00');
  });

  it('백엔드 배열 날짜도 읽는다', () => {
    expect(formatDueLabel([2026, 9, 13, 21, 0], now)).toBe('오늘 21:00');
    expect(formatDueLabel([2026, 9, 20, 7, 5, 0], now)).toBe('9/20(일) 07:05');
  });
});

describe('dates', () => {
  it('parseDate: null/빈값/깨진 값은 null, ISO는 Date', () => {
    expect(parseDate(null)).toBeNull();
    expect(parseDate('')).toBeNull();
    expect(parseDate('nope')).toBeNull();
    expect(parseDate('2026-07-24T18:00:00')?.getHours()).toBe(18);
  });

  it('parseDate: Jackson 배열 폴백(1-based month)', () => {
    const d = parseDate([2026, 7, 24, 18, 30, 0]);
    expect(d?.getMonth()).toBe(6);
    expect(d?.getDate()).toBe(24);
    expect(d?.getMinutes()).toBe(30);
  });

  it('isSameLocalDate: 같은 날 다른 시각 true, 다른 날 false', () => {
    expect(isSameLocalDate(new Date(2026, 6, 23, 1), new Date(2026, 6, 23, 23))).toBe(true);
    expect(isSameLocalDate(new Date(2026, 6, 23), new Date(2026, 6, 24))).toBe(false);
  });

  it('isToday: 오늘 문자열 true, 내일 false, null false', () => {
    const now = new Date();
    expect(isToday(toLocalDateTimeString(now))).toBe(true);
    const tmr = new Date(now);
    tmr.setDate(tmr.getDate() + 1);
    expect(isToday(toLocalDateTimeString(tmr))).toBe(false);
    expect(isToday(null)).toBe(false);
  });

  it('formatTime: "18:05" 0패딩, 잘못된 값은 null', () => {
    expect(formatTime('2026-07-24T18:05:00')).toBe('18:05');
    expect(formatTime(null)).toBeNull();
  });

  it('formatDeadline: 웹 ko-KR 표기 재현 (오전/오후, 12시간제 0패딩)', () => {
    expect(formatDeadline('2026-07-24T18:00:00')).toBe('7월 24일 오후 06:00');
    expect(formatDeadline('2026-01-03T00:05:00')).toBe('1월 3일 오전 12:05');
    expect(formatDeadline('2026-12-31T12:00:00')).toBe('12월 31일 오후 12:00');
    expect(formatDeadline(null)).toBeNull();
  });

  it('toLocalDateTimeString: 분 단위 "YYYY-MM-DDTHH:mm"', () => {
    expect(toLocalDateTimeString(new Date(2026, 6, 3, 9, 5))).toBe('2026-07-03T09:05');
  });

  it('toLocalDateString: "YYYY-MM-DD"', () => {
    expect(toLocalDateString(new Date(2026, 6, 3))).toBe('2026-07-03');
  });
});
