-- V15: 루틴 카테고리 — 사용자가 고른 카테고리. NULL = 도입 전 미분류 루틴(생성 태스크는 ROUTINE 유지)
-- 신규(빈) DB에서는 테이블이 아직 없으므로 V3~V14와 동일하게 존재 가드로 감싼다.
DO $$
BEGIN
  IF to_regclass('public.routines') IS NOT NULL THEN
    ALTER TABLE routines ADD COLUMN IF NOT EXISTS category VARCHAR(20);
  END IF;
END $$;
