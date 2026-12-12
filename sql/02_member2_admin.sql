-- =====================================================================
-- BRMS: 02_member2_admin.sql   (Member 2: Admin work)
-- Run AFTER schema.sql and seed.sql:
--   psql -U postgres -d brms_db -f sql/02_member2_admin.sql
-- Safe to re-run (uses CREATE OR REPLACE / DROP IF EXISTS).
-- Contains:
--   1. Trigger  : room and time slot must belong to the same building
--   2. Procedure: sp_move_up_waitlist      (after a rejection, first waitlisted
--                                           group goes to the admin as PENDING)
--      Procedure: sp_decide_booking        (approve / reject)
--   3. Procedure: sp_admin_create_booking  (departments and societies)
--   4. View     : v_pending_requests       (flags requests moved up from the waitlist)
--   5. View     : v_incident_list
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. TRIGGER: a booking's room and slot must be in the same building
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_check_room_slot_same_building()
RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
    v_room_building INTEGER;
    v_slot_building INTEGER;
BEGIN
    SELECT building_id INTO v_room_building FROM room      WHERE room_id = NEW.room_id;
    SELECT building_id INTO v_slot_building FROM time_slot WHERE slot_id = NEW.slot_id;

    IF v_room_building IS DISTINCT FROM v_slot_building THEN
        RAISE EXCEPTION 'Room % and time slot % belong to different buildings',
            NEW.room_id, NEW.slot_id;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_booking_same_building ON booking;
CREATE TRIGGER trg_booking_same_building
    BEFORE INSERT OR UPDATE OF room_id, slot_id ON booking
    FOR EACH ROW
    EXECUTE FUNCTION fn_check_room_slot_same_building();

-- ---------------------------------------------------------------------
-- 2a. PROCEDURE: move the first waitlisted group up to PENDING
--    Called when an admin rejects a request. The slot is free again, so the
--    first group in the waitlist (oldest created_at) becomes PENDING and
--    appears in the admin's pending queue with Approve / Reject buttons.
--    Nothing is approved automatically. If that group is rejected too, this
--    runs again and the next group moves up.
--    A group is skipped (and EXPIRED) if a member already has another
--    active booking that day, or if its size no longer fits the room.
--    (The automatic no-show promotion in 03_member3 is separate and still
--    approves directly, because by then the slot has already started.)
--    Usage: CALL sp_move_up_waitlist(room_id, slot_id, booking_date);
-- ---------------------------------------------------------------------
CREATE OR REPLACE PROCEDURE sp_move_up_waitlist(
    p_room_id      INTEGER,
    p_slot_id      INTEGER,
    p_booking_date DATE
)
LANGUAGE plpgsql AS $$
DECLARE
    v_candidate   RECORD;
    v_min_group   INTEGER;
    v_capacity    INTEGER;
    v_slot_start  TIMESTAMP;
    v_slot_end    TIMESTAMP;
    v_size        INTEGER;
BEGIN
    SELECT b.min_group_size, r.capacity INTO v_min_group, v_capacity
      FROM room r JOIN building b ON b.building_id = r.building_id
     WHERE r.room_id = p_room_id;

    SELECT p_booking_date + start_time, p_booking_date + end_time
      INTO v_slot_start, v_slot_end
      FROM time_slot WHERE slot_id = p_slot_id;

    -- nothing to do if the slot is over or someone else already holds it
    IF v_slot_end IS NULL OR v_slot_end <= LOCALTIMESTAMP THEN
        RETURN;
    END IF;
    IF EXISTS (SELECT 1 FROM booking
                WHERE room_id = p_room_id AND slot_id = p_slot_id
                  AND booking_date = p_booking_date
                  AND status IN ('PENDING', 'APPROVED', 'CHECKED_IN')) THEN
        RETURN;
    END IF;
    -- a room block now covering the slot means nobody can have it
    IF EXISTS (SELECT 1 FROM room_block
                WHERE room_id = p_room_id
                  AND start_time < v_slot_end AND end_time > v_slot_start) THEN
        RETURN;
    END IF;

    FOR v_candidate IN
        SELECT b.booking_id
          FROM booking b
         WHERE b.room_id = p_room_id AND b.slot_id = p_slot_id
           AND b.booking_date = p_booking_date AND b.status = 'WAITLISTED'
         ORDER BY b.created_at, b.booking_id
           FOR UPDATE OF b
    LOOP
        -- a student in this group already has another active booking that day
        IF EXISTS (SELECT 1
                     FROM booking_participant bp
                     JOIN user_account u        ON u.user_id = bp.user_id
                     JOIN booking_participant o ON o.user_id = bp.user_id
                     JOIN booking ob            ON ob.booking_id = o.booking_id
                    WHERE bp.booking_id = v_candidate.booking_id
                      AND u.role = 'student'
                      AND ob.booking_id <> v_candidate.booking_id
                      AND ob.booking_date = p_booking_date
                      AND ob.status IN ('PENDING', 'APPROVED', 'CHECKED_IN')) THEN
            UPDATE booking
               SET status = 'EXPIRED',
                   decision_note = 'Participant has another active booking'
             WHERE booking_id = v_candidate.booking_id;
            CONTINUE;
        END IF;

        SELECT count(*) INTO v_size
          FROM booking_participant WHERE booking_id = v_candidate.booking_id;
        IF v_size NOT BETWEEN v_min_group AND v_capacity THEN
            UPDATE booking
               SET status = 'EXPIRED', decision_note = 'Invalid group size'
             WHERE booking_id = v_candidate.booking_id;
            CONTINUE;
        END IF;

        -- first eligible group: hand it to the admin to decide
        UPDATE booking
           SET status = 'PENDING',
               decision_note = 'Moved up from the waitlist'
         WHERE booking_id = v_candidate.booking_id;
        RETURN;
    END LOOP;
END;
$$;

-- ---------------------------------------------------------------------
-- 2b. PROCEDURE: approve or reject a PENDING booking
--    Rules: only an admin of the same building, booking must be PENDING,
--           a rejection must have a reason.
--    Usage: CALL sp_decide_booking(2, 1, 'APPROVED', NULL);
--           CALL sp_decide_booking(2, 1, 'REJECTED', 'Room needed for event');
-- ---------------------------------------------------------------------
CREATE OR REPLACE PROCEDURE sp_decide_booking(
    p_booking_id INTEGER,
    p_admin_id   INTEGER,
    p_decision   VARCHAR,
    p_note       VARCHAR DEFAULT NULL
)
LANGUAGE plpgsql AS $$
DECLARE
    v_role           VARCHAR;
    v_admin_building INTEGER;
    v_status         VARCHAR;
    v_room_building  INTEGER;
    v_room_id        INTEGER;
    v_slot_id        INTEGER;
    v_date           DATE;
BEGIN
    IF p_decision NOT IN ('APPROVED', 'REJECTED') THEN
        RAISE EXCEPTION 'Decision must be APPROVED or REJECTED';
    END IF;

    SELECT role, building_id INTO v_role, v_admin_building
    FROM user_account WHERE user_id = p_admin_id;

    IF v_role IS DISTINCT FROM 'admin' THEN
        RAISE EXCEPTION 'Only an admin can approve or reject bookings';
    END IF;

    -- lock the booking row so two admins cannot decide it at the same time
    SELECT b.status, r.building_id, b.room_id, b.slot_id, b.booking_date
      INTO v_status, v_room_building, v_room_id, v_slot_id, v_date
    FROM booking b
    JOIN room r ON r.room_id = b.room_id
    WHERE b.booking_id = p_booking_id
    FOR UPDATE OF b;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Booking % does not exist', p_booking_id;
    END IF;

    IF v_room_building IS DISTINCT FROM v_admin_building THEN
        RAISE EXCEPTION 'You can only decide bookings for your own building';
    END IF;

    IF v_status <> 'PENDING' THEN
        RAISE EXCEPTION 'Only PENDING bookings can be decided (this one is %)', v_status;
    END IF;

    IF p_decision = 'REJECTED' AND (p_note IS NULL OR btrim(p_note) = '') THEN
        RAISE EXCEPTION 'A reason is required when rejecting a booking';
    END IF;

    UPDATE booking
    SET status        = p_decision,
        decided_by    = p_admin_id,
        decision_note = NULLIF(btrim(p_note), '')
    WHERE booking_id = p_booking_id;

    -- the slot is free again: the first waitlisted group moves up to
    -- PENDING and the admin approves or rejects it like any other request
    IF p_decision = 'REJECTED' THEN
        CALL sp_move_up_waitlist(v_room_id, v_slot_id, v_date);
    END IF;
END;
$$;

-- ---------------------------------------------------------------------
-- 3. PROCEDURE: admin creates an already-approved booking
--    (for departments, societies, events). Group size rule is skipped.
--    Usage: CALL sp_admin_create_booking(1, 1, 3, CURRENT_DATE + 3, 4,
--                 'CS Dept meeting', ARRAY[6,7], NULL);
--    The last argument is the INOUT result: the new booking_id comes back.
-- ---------------------------------------------------------------------
CREATE OR REPLACE PROCEDURE sp_admin_create_booking(
    p_admin_id        INTEGER,
    p_room_id         INTEGER,
    p_slot_id         INTEGER,
    p_date            DATE,
    p_requested_by    INTEGER,
    p_purpose         VARCHAR,
    p_participant_ids INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    INOUT p_booking_id INTEGER DEFAULT NULL
)
LANGUAGE plpgsql AS $$
DECLARE
    v_role           VARCHAR;
    v_admin_building INTEGER;
    v_room_building  INTEGER;
    v_room_status    VARCHAR;
    v_slot_start     TIMESTAMPTZ;
    v_slot_end       TIMESTAMPTZ;
BEGIN
    SELECT role, building_id INTO v_role, v_admin_building
    FROM user_account WHERE user_id = p_admin_id;

    IF v_role IS DISTINCT FROM 'admin' THEN
        RAISE EXCEPTION 'Only an admin can create bookings for departments or societies';
    END IF;

    SELECT building_id, status INTO v_room_building, v_room_status
    FROM room WHERE room_id = p_room_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Room % does not exist', p_room_id;
    END IF;
    IF v_room_building IS DISTINCT FROM v_admin_building THEN
        RAISE EXCEPTION 'You can only create bookings for your own building';
    END IF;
    IF v_room_status <> 'active' THEN
        RAISE EXCEPTION 'This room is out of service';
    END IF;

    IF p_date < CURRENT_DATE THEN
        RAISE EXCEPTION 'Cannot create a booking in the past';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM user_account WHERE user_id = p_requested_by) THEN
        RAISE EXCEPTION 'Requester % does not exist', p_requested_by;
    END IF;

    -- slot times for that date (also proves the slot exists)
    SELECT p_date + start_time, p_date + end_time INTO v_slot_start, v_slot_end
    FROM time_slot WHERE slot_id = p_slot_id;

    IF v_slot_start IS NULL THEN
        RAISE EXCEPTION 'Time slot % does not exist', p_slot_id;
    END IF;
    -- a slot earlier today that has already finished cannot be booked either
    IF v_slot_end <= LOCALTIMESTAMP THEN
        RAISE EXCEPTION 'That slot has already ended';
    END IF;

    IF EXISTS (SELECT 1 FROM room_block
               WHERE room_id = p_room_id
                 AND start_time < v_slot_end
                 AND end_time   > v_slot_start) THEN
        RAISE EXCEPTION 'The room is blocked during this slot';
    END IF;

    BEGIN
        INSERT INTO booking (room_id, slot_id, booking_date, requested_by, purpose,
                             status, decided_by, decision_note)
        VALUES (p_room_id, p_slot_id, p_date, p_requested_by, p_purpose,
                'APPROVED', p_admin_id, 'Created by admin')
        RETURNING booking_id INTO p_booking_id;
    EXCEPTION WHEN unique_violation THEN
        RAISE EXCEPTION 'That room is already booked for this date and slot';
    END;

    -- requester is always a participant, plus any extra ids given
    INSERT INTO booking_participant (booking_id, user_id)
    SELECT p_booking_id, uid
    FROM unnest(array_append(COALESCE(p_participant_ids, ARRAY[]::INTEGER[]),
                             p_requested_by)) AS uid
    GROUP BY uid
    ON CONFLICT DO NOTHING;
END;
$$;

-- ---------------------------------------------------------------------
-- 4. VIEW: pending requests (admin dashboard)
--    Backend filters with:  WHERE building_id = $1
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW v_pending_requests AS
SELECT  b.booking_id,
        bl.building_id,
        bl.name              AS building_name,
        r.room_id,
        r.room_label,
        b.booking_date,
        ts.slot_label,
        ts.start_time,
        ts.end_time,
        u.full_name          AS requested_by_name,
        u.email              AS requested_by_email,
        b.purpose,
        b.supporting_faculty_email,
        (SELECT COUNT(*) FROM booking_participant bp
          WHERE bp.booking_id = b.booking_id)           AS group_size,
        (SELECT COUNT(*) FROM booking w
          WHERE w.room_id = b.room_id
            AND w.slot_id = b.slot_id
            AND w.booking_date = b.booking_date
            AND w.status = 'WAITLISTED')                AS waitlisted_groups,
        b.created_at,
        COALESCE(b.decision_note = 'Moved up from the waitlist', FALSE) AS from_waitlist
FROM booking b
JOIN room r        ON r.room_id     = b.room_id
JOIN building bl   ON bl.building_id = r.building_id
JOIN time_slot ts  ON ts.slot_id    = b.slot_id
JOIN user_account u ON u.user_id    = b.requested_by
WHERE b.status = 'PENDING'
ORDER BY b.booking_date, ts.start_time, b.created_at;

-- ---------------------------------------------------------------------
-- 5. VIEW: incident list
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW v_incident_list AS
SELECT  i.incident_id,
        i.booking_id,
        bl.building_id,
        bl.name              AS building_name,
        r.room_label,
        b.booking_date,
        ts.slot_label,
        req.full_name        AS booked_by_name,
        rep.full_name        AS reported_by_name,
        i.incident_type,
        i.description,
        i.action_taken,
        i.created_at
FROM incident i
JOIN booking b       ON b.booking_id  = i.booking_id
JOIN room r          ON r.room_id     = b.room_id
JOIN building bl     ON bl.building_id = r.building_id
JOIN time_slot ts    ON ts.slot_id    = b.slot_id
JOIN user_account req ON req.user_id  = b.requested_by
JOIN user_account rep ON rep.user_id  = i.reported_by
ORDER BY i.created_at DESC;

-- =====================================================================
-- QUICK TESTS (run these by hand in psql / pgAdmin, they are comments)
-- =====================================================================
-- SELECT * FROM v_pending_requests;                      -- shows booking 2
-- CALL sp_decide_booking(2, 1, 'REJECTED', NULL);        -- ERROR: reason needed
-- CALL sp_decide_booking(2, 2, 'APPROVED', NULL);        -- ERROR: wrong building admin
-- CALL sp_decide_booking(2, 1, 'REJECTED', 'Room needed');  -- booking 3 (waitlisted)
--                                                        -- moves up to PENDING
-- SELECT booking_id, status, decision_note FROM booking WHERE booking_id IN (2, 3);
-- CALL sp_decide_booking(3, 1, 'APPROVED', NULL);        -- admin approves the moved-up group
-- CALL sp_decide_booking(3, 1, 'APPROVED', NULL);        -- ERROR: not PENDING anymore
-- CALL sp_admin_create_booking(1, 5, 3, CURRENT_DATE + 3, 4, 'CS Dept meeting', ARRAY[6,7], NULL);
-- CALL sp_admin_create_booking(1, 5, 3, CURRENT_DATE + 3, 4, 'Again', ARRAY[]::INTEGER[], NULL); -- ERROR: already booked
-- INSERT INTO booking (room_id, slot_id, booking_date, requested_by)
--        VALUES (1, 7, CURRENT_DATE + 5, 6);             -- ERROR: different buildings
-- SELECT * FROM v_incident_list;                         -- shows incident 1
