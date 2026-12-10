-- V16: 브레인덤프 v2(통합 쏟아내기) — 신규(빈) DB에서는 테이블이 없으므로 V3~V15와 같이 존재 가드로 감싼다.
-- tasks.description: 운영은 varchar(255)인데 API·AI는 1,000자까지 허용하므로 text로 넓힌다.
DO $$
BEGIN
  IF to_regclass('public.brain_dumps') IS NOT NULL THEN
    ALTER TABLE brain_dumps ADD COLUMN IF NOT EXISTS stage VARCHAR(20);
    ALTER TABLE brain_dumps ADD COLUMN IF NOT EXISTS segments jsonb;
    ALTER TABLE brain_dumps ADD COLUMN IF NOT EXISTS items jsonb;
    ALTER TABLE brain_dumps ADD COLUMN IF NOT EXISTS extract_attempts INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE brain_dumps ADD COLUMN IF NOT EXISTS extract_started_at TIMESTAMP;
    ALTER TABLE brain_dumps ADD COLUMN IF NOT EXISTS client_request_id UUID;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uk_brain_dumps_user_request') THEN
      ALTER TABLE brain_dumps ADD CONSTRAINT uk_brain_dumps_user_request UNIQUE (user_id, client_request_id);
    END IF;
  END IF;
  IF to_regclass('public.tasks') IS NOT NULL THEN
    ALTER TABLE tasks ALTER COLUMN description TYPE text;
  END IF;
END $$;
