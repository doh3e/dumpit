package com.dumpit.service.dump;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

/**
 * 브레인덤프 문장 분할기. 실험 splitter_v2.py의 이식이며 과분할보다 과소분할을 택한다.
 * 규칙을 바꾸면 research/2026-12-unified-dump의 함정 문장 20개·평가 글 12개 기대값과 어긋난다.
 */
public final class DumpSplitter {

    public static final int MAX_SEGMENTS = 100;

    private static final Pattern HEADING =
            Pattern.compile("^(<[^<>]+>|\\[[^\\[\\]]+\\]|#.*|.{1,30}:)$", Pattern.DOTALL);
    private static final Pattern PUNCT_END = Pattern.compile("(?<!\\d)[.?!…]+$");
    private static final Pattern HAM_DOEM = Pattern.compile("(야[함됨]|필요함)$");
    private static final Pattern JAMO_ONLY = Pattern.compile("^[ㄱ-ㅎㅏ-ㅣ]+[.!?…~]*$");
    private static final String DA_PREV = "없싶같좋";
    private static final String YO_PREV = "어아여해워와봐세네데에예까죠지군래대게걸든";
    private static final int JONG_N = 4;
    private static final int JONG_SS = 20;

    private DumpSplitter() {
    }

    public static boolean isHeadingLine(String trimmedLine) {
        return HEADING.matcher(trimmedLine).matches();
    }

    /** text는 저장 원문(앞뒤를 이미 JS trim 규칙으로 정리함)이다. 문장 글은 원문 부분 문자열이며 낱말을 다시 잇지 않는다. */
    public static List<DumpSegment> split(String text) {
        List<int[]> segs = new ArrayList<>(); // {start, end, heading}
        int lineStart = 0;
        while (lineStart <= text.length()) {
            int nl = text.indexOf('\n', lineStart);
            int lineEnd = nl < 0 ? text.length() : nl;
            splitLine(text, lineStart, lineEnd, segs);
            if (nl < 0) {
                break;
            }
            lineStart = nl + 1;
        }
        capSegments(segs);
        List<DumpSegment> out = new ArrayList<>(segs.size());
        for (int i = 0; i < segs.size(); i++) {
            int[] s = segs.get(i);
            out.add(new DumpSegment(i + 1, s[0], s[1], s[2] == 1));
        }
        return out;
    }

    private static void splitLine(String text, int from, int to, List<int[]> segs) {
        while (from < to && isSpace(text.charAt(from))) {
            from++;
        }
        while (to > from && isSpace(text.charAt(to - 1))) {
            to--;
        }
        if (from >= to) {
            return;
        }
        if (isHeadingLine(text.substring(from, to))) {
            segs.add(new int[]{from, to, 1});
            return;
        }
        List<int[]> words = new ArrayList<>();
        int i = from;
        while (i < to) {
            if (isSpace(text.charAt(i))) {
                i++;
                continue;
            }
            int s = i;
            while (i < to && !isSpace(text.charAt(i))) {
                i++;
            }
            words.add(new int[]{s, i});
        }
        int curStart = -1;
        int curEnd = -1;
        int curCount = 0;
        int prevWordStart = -1;
        int prevWordEnd = -1;
        int idx = 0;
        while (idx < words.size()) {
            int[] w = words.get(idx);
            String word = text.substring(w[0], w[1]);
            if (curCount == 0) {
                curStart = w[0];
            }
            boolean pairEnds = curCount >= 1 && (word.equals("함") || word.equals("됨"))
                    && text.substring(prevWordStart, prevWordEnd).endsWith("야");
            curEnd = w[1];
            curCount++;
            prevWordStart = w[0];
            prevWordEnd = w[1];
            idx++;
            if (idx < words.size() && (endsSentence(word) || pairEnds)) {
                while (idx < words.size() && JAMO_ONLY.matcher(text.substring(words.get(idx)[0], words.get(idx)[1])).matches()) {
                    curEnd = words.get(idx)[1];
                    idx++;
                }
                if (idx < words.size()) {
                    segs.add(new int[]{curStart, curEnd, 0});
                    curCount = 0;
                }
            }
        }
        if (curCount > 0) {
            segs.add(new int[]{curStart, curEnd, 0});
        }
    }

    private static boolean endsSentence(String word) {
        if (PUNCT_END.matcher(word).find()) {
            return true;
        }
        int len = word.length();
        if (len >= 2) {
            char last = word.charAt(len - 1);
            char prev = word.charAt(len - 2);
            if (last == '다' && (final_(prev) == JONG_N || final_(prev) == JONG_SS
                    || DA_PREV.indexOf(prev) >= 0 || prev == '니')) {
                return true;
            }
            if (last == '음' && (final_(prev) == JONG_SS || prev == '없')) {
                return true;
            }
            if (last == '요' && YO_PREV.indexOf(prev) >= 0) {
                return true;
            }
            return HAM_DOEM.matcher(word).find();
        }
        return false;
    }

    private static int final_(char c) {
        int code = c - 0xAC00;
        return code >= 0 && code < 11172 ? code % 28 : 0;
    }

    private static boolean isSpace(char c) {
        return Character.isWhitespace(c) || Character.isSpaceChar(c);
    }

    private static void capSegments(List<int[]> segs) {
        while (segs.size() > MAX_SEGMENTS) {
            int best = 0;
            int bestLen = Integer.MAX_VALUE;
            for (int i = 0; i + 1 < segs.size(); i++) {
                int len = (segs.get(i)[1] - segs.get(i)[0]) + (segs.get(i + 1)[1] - segs.get(i + 1)[0]);
                if (len < bestLen) {
                    bestLen = len;
                    best = i;
                }
            }
            int[] a = segs.get(best);
            int[] b = segs.remove(best + 1);
            a[1] = b[1];
            a[2] = 0;
        }
    }
}
