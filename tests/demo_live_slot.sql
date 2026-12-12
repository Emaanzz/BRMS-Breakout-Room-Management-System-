-- =====================================================================
-- TESTING / DEMO HELPER ONLY. Not part of the submitted database script.
-- Real slots end at 17:30, so QR check-in and no-shows can only be tried
-- during the day. This adds one extra Adamjee slot that started 5 minutes
-- ago, plus an APPROVED booking in it and a WAITLISTED group behind it.
--   Booked group : Abdul Rehman (31008), Huzaifa (31009), Fatima Batool (31010) -> Breakout Room 6
--   Waiting group: Aliza (31011), Taha (31012), Fatima Ishaq (31007)     -> Breakout Room 6
-- Undo everything by running schema.sql, seed.sql, 01, 02 and 03 again.
-- =====================================================================
DO $$
DECLARE v_slot INT; v_b1 INT; v_b2 INT;
BEGIN
    INSERT INTO time_slot (building_id, slot_label, start_time, end_time)
    VALUES (1, 'Demo slot', ((now() AT TIME ZONE 'Asia/Karachi') - INTERVAL '5 minutes')::time(0),
                            ((now() AT TIME ZONE 'Asia/Karachi') + INTERVAL '85 minutes')::time(0))
    RETURNING slot_id INTO v_slot;

    -- waitlisted group first (queue joins happen before the slot starts)
    INSERT INTO booking (room_id, slot_id, booking_date, requested_by, purpose, status, created_at)
    VALUES (6, v_slot, (now() AT TIME ZONE 'Asia/Karachi')::date, 16, 'Waiting group', 'WAITLISTED', now() - INTERVAL '2 hours')
    RETURNING booking_id INTO v_b2;
    INSERT INTO booking_participant (booking_id, user_id) VALUES (v_b2, 16), (v_b2, 17), (v_b2, 12);

    INSERT INTO booking (room_id, slot_id, booking_date, requested_by, purpose, status, created_at)
    VALUES (6, v_slot, (now() AT TIME ZONE 'Asia/Karachi')::date, 13, 'Demo: exam prep', 'APPROVED', now() - INTERVAL '3 hours')
    RETURNING booking_id INTO v_b1;
    INSERT INTO booking_participant (booking_id, user_id) VALUES (v_b1, 13), (v_b1, 14), (v_b1, 15);

    RAISE NOTICE 'Demo slot % created. Booked group = booking %, waiting group = booking %.', v_slot, v_b1, v_b2;
END $$;
