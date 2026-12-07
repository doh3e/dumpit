DO $$
BEGIN
  IF to_regclass('public.user_purchases') IS NOT NULL AND to_regclass('public.users') IS NOT NULL THEN
    UPDATE users u SET coin_balance = u.coin_balance + r.total
    FROM (SELECT user_id, SUM(price) AS total FROM user_purchases
          WHERE item_code LIKE 'station.%' GROUP BY user_id) r
    WHERE u.user_id = r.user_id;
    DELETE FROM user_purchases WHERE item_code LIKE 'station.%';
  END IF;
  IF to_regclass('public.user_equipments') IS NOT NULL THEN
    DELETE FROM user_equipments WHERE slot = 'STATION';
  END IF;
END $$;
