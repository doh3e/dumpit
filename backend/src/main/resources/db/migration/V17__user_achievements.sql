-- V17: 업적 시스템 — user_achievements 테이블 신설
-- 주의: 신규(빈) DB에서는 테이블이 아직 없으므로 V3~V16과 같이 존재 가드로 감싼다.
DO $$
BEGIN
  IF to_regclass('public.users') IS NOT NULL AND to_regclass('public.user_achievements') IS NULL THEN
    CREATE TABLE user_achievements (
      user_achievement_id uuid PRIMARY KEY,
      user_id             uuid NOT NULL REFERENCES users(user_id),
      achievement_code    varchar(64) NOT NULL,
      reward_item_code    varchar(64) NOT NULL,
      achieved_at         timestamp NOT NULL,
      CONSTRAINT uk_user_achievements_user_code UNIQUE (user_id, achievement_code)
    );
    CREATE INDEX idx_user_achievements_user_id ON user_achievements(user_id);
  END IF;
END $$;
