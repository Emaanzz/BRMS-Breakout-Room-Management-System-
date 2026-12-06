-- =====================================================================
-- BRMS: 01_member1_booking.sql   (Member 1: booking requests)
-- Run AFTER schema.sql and seed.sql:
--   psql -U postgres -d brms_db -f sql/01_member1_booking.sql
-- Safe to re-run: it drops and recreates only the objects in this file.
--
-- Contents
--   1. Trigger  trg_booking_block_overlap          (BR8)
--   2. Trigger  trg_participant_one_active_per_day (BR6)
--   3. Procedure submit_booking                    (BR1 to BR5, BR7 to BR11, BR9)
--   4. View      v_room_availability               (room x slot grid, next 7 days)
--   5. View      v_booking_details                 (booking with names, used by My Bookings)
--   6. Procedure cancel_booking                    (student cancels own booking)
-- =====================================================================

DROP TRIGGER   IF EXISTS trg_booking_block_overlap          ON booking;
DROP TRIGGER   IF EXISTS trg_participant_one_active_per_day ON booking_participant;
DROP FUNCTION  IF EXISTS fn_booking_block_overlap();
DROP FUNCTION  IF EXISTS fn_participant_one_active_per_day();
DROP PROCEDURE IF EXISTS submit_booking;
DROP PROCEDURE IF EXISTS cancel_booking;
DROP VIEW      IF EXISTS v_room_availability;
DROP VIEW      IF EXISTS v_booking_details;

-- ---------------------------------------------------------------------
-- 1. TRIGGER: a booking cannot overlap a room block (BR8).
--    Fires when a booking is created, or when its room, slot or date
--    changes. It deliberately does NOT fire on status changes, so the
--    other members' check-in and no-show code is never blocked by it.
-- ---------------------------------------------------------------------
CREATE FUNCTION fn_booking_block_overlap() RETURNS TRIGGER AS $$
DECLARE
    v_start  TIMESTAMP;
    v_end    TIMESTAMP;
    v_type   VARCHAR;
BEGIN
    SELECT NEW.booking_date + ts.start_time, NEW.booking_date + ts.end_time
      INTO v_start, v_end
      FROM time_slot ts
     WHERE ts.slot_id = NEW.slot_id;

    SELECT rb.block_type INTO v_type
      FROM room_block rb
     WHERE rb.room_id = NEW.room_id
       AND rb.start_time < v_end
       AND rb.end_time   > v_start
     LIMIT 1;

    IF FOUND THEN
        RAISE EXCEPTION 'This room is blocked (%) during the chosen slot.', v_type;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_booking_block_overlap
    BEFORE INSERT OR UPDATE OF room_id, slot_id, booking_date ON booking
    FOR EACH ROW EXECUTE FUNCTION fn_booking_block_overlap();

-- ---------------------------------------------------------------------
-- 2. TRIGGER: a student can be in only one active booking per day (BR6).
--    Checked when a participant is added to a booking. Waitlisted
--    bookings are skipped, because they are not active yet.
--    Faculty are not limited by this rule.
-- ---------------------------------------------------------------------
CREATE FUNCTION fn_participant_one_active_per_day() RETURNS TRIGGER AS $$
DECLARE
    v_date    DATE;
    v_status  VARCHAR;
    v_role    VARCHAR;
    v_other   INTEGER;
    v_name    VARCHAR;
BEGIN
    SELECT b.booking_date, b.status INTO v_date, v_status
      FROM booking b WHERE b.booking_id = NEW.booking_id;

    IF v_status NOT IN ('PENDING', 'APPROVED', 'CHECKED_IN') THEN
        RETURN NEW;
    END IF;

    SELECT u.role, u.full_name INTO v_role, v_name
      FROM user_account u WHERE u.user_id = NEW.user_id;

    IF v_role <> 'student' THEN
        RETURN NEW;
    END IF;

    SELECT b.booking_id INTO v_other
      FROM booking_participant bp
      JOIN booking b ON b.booking_id = bp.booking_id
     WHERE bp.user_id    = NEW.user_id
       AND b.booking_date = v_date
       AND b.booking_id  <> NEW.booking_id
       AND b.status IN ('PENDING', 'APPROVED', 'CHECKED_IN')
     LIMIT 1;

    IF FOUND THEN
        RAISE EXCEPTION '% already has an active booking on this date (booking %).',
            v_name, v_other;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_participant_one_active_per_day
    BEFORE INSERT ON booking_participant
    FOR EACH ROW EXECUTE FUNCTION fn_participant_one_active_per_day();

-- ---------------------------------------------------------------------
-- 3. PROCEDURE: submit_booking
--    Creates one booking and all its participants in a single
--    transaction. If any check fails, nothing is saved.
--
--    p_member_ids : the OTHER group members (the requester is added
--                   automatically). Duplicates are ignored.
--    Returns      : p_booking_id and p_status through the INOUT params.
--                   Status is PENDING if the building needs approval
--                   (Adamjee, Tabba) and APPROVED if not (Library).
--
--    Call example:
--      CALL submit_booking(9, 5, 1, CURRENT_DATE + 3, 'DB project',
--                          NULL, ARRAY[10, 11], NULL, NULL);
-- ---------------------------------------------------------------------
CREATE PROCEDURE submit_booking(
    p_requested_by             INTEGER,
    p_room_id                  INTEGER,
    p_slot_id                  INTEGER,
    p_booking_date             DATE,
    p_purpose                  VARCHAR,
    p_supporting_faculty_email VARCHAR,
    p_member_ids               INTEGER[],
    INOUT p_booking_id         INTEGER DEFAULT NULL,
    INOUT p_status             VARCHAR DEFAULT NULL
)
LANGUAGE plpgsql AS $$
DECLARE
    v_role          VARCHAR;
    v_room          room%ROWTYPE;
    v_building      building%ROWTYPE;
    v_slot          time_slot%ROWTYPE;
    v_members       INTEGER[];
    v_group_size    INTEGER;
    v_registered    INTEGER;
    v_admins        INTEGER;
    v_non_students  INTEGER;
BEGIN
    -- Who is asking? Only students and faculty use this procedure.
    SELECT role INTO v_role FROM user_account WHERE user_id = p_requested_by;
    IF v_role IS NULL THEN
        RAISE EXCEPTION 'Requester does not exist.';
    END IF;
    IF v_role = 'admin' THEN
        RAISE EXCEPTION 'Admins create bookings from the admin pages, not here.';
    END IF;

    -- Room, slot and building must exist.
    SELECT * INTO v_room FROM room WHERE room_id = p_room_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Room does not exist.'; END IF;

    SELECT * INTO v_slot FROM time_slot WHERE slot_id = p_slot_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Time slot does not exist.'; END IF;

    SELECT * INTO v_building FROM building WHERE building_id = v_room.building_id;

    -- BR2: the slot must belong to the same building as the room.
    IF v_slot.building_id <> v_room.building_id THEN
        RAISE EXCEPTION 'This time slot does not belong to the same building as the room.';
    END IF;

    -- BR9: out-of-service rooms cannot be booked.
    IF v_room.status <> 'active' THEN
        RAISE EXCEPTION 'This room is out of service and cannot be booked.';
    END IF;

    -- Date checks: not in the past, and not a slot that already ended today.
    IF p_booking_date IS NULL OR p_booking_date < CURRENT_DATE THEN
        RAISE EXCEPTION 'The booking date cannot be in the past.';
    END IF;
    IF p_booking_date = CURRENT_DATE AND LOCALTIME >= v_slot.end_time THEN
        RAISE EXCEPTION 'This slot has already ended today.';
    END IF;
    IF p_booking_date > CURRENT_DATE + 7 THEN
        RAISE EXCEPTION 'Rooms can only be booked up to 7 days ahead.';
    END IF;

    -- BR3: only students can book Library rooms.
    IF v_building.name = 'Library' AND v_role <> 'student' THEN
        RAISE EXCEPTION 'Only students can book Library rooms.';
    END IF;

    -- Optional supporting faculty email must be an IBA address.
    IF p_supporting_faculty_email IS NOT NULL
       AND p_supporting_faculty_email !~* '^[A-Za-z0-9._%+-]+@(khi\.)?iba\.edu\.pk$' THEN
        RAISE EXCEPTION 'Supporting faculty email must be an IBA email address.';
    END IF;

    -- Build the full group: requester + others, no duplicates.
    v_members := ARRAY(
        SELECT DISTINCT m
          FROM unnest(array_append(COALESCE(p_member_ids, ARRAY[]::INTEGER[]), p_requested_by)) AS m
         ORDER BY m);
    v_group_size := cardinality(v_members);

    -- BR5: every member must be a registered user (and not an admin).
    SELECT count(*),
           count(*) FILTER (WHERE role = 'admin'),
           count(*) FILTER (WHERE role <> 'student')
      INTO v_registered, v_admins, v_non_students
      FROM user_account
     WHERE user_id = ANY (v_members);

    IF v_registered <> v_group_size THEN
        RAISE EXCEPTION 'One or more group members are not registered users.';
    END IF;
    IF v_admins > 0 THEN
        RAISE EXCEPTION 'Admin accounts cannot be group members.';
    END IF;
    IF v_building.name = 'Library' AND v_non_students > 0 THEN
        RAISE EXCEPTION 'Library bookings can only include students.';
    END IF;

    -- BR4: group size must fit the building minimum and the room capacity.
    IF v_group_size < v_building.min_group_size THEN
        RAISE EXCEPTION 'Group is too small: % member(s), minimum is %.',
            v_group_size, v_building.min_group_size;
    END IF;
    IF v_group_size > v_room.capacity THEN
        RAISE EXCEPTION 'Group is too large: % member(s), this room holds %.',
            v_group_size, v_room.capacity;
    END IF;

    -- BR7: friendly message if the slot is already taken.
    IF EXISTS (SELECT 1 FROM booking
                WHERE room_id = p_room_id
                  AND booking_date = p_booking_date
                  AND slot_id = p_slot_id
                  AND status IN ('PENDING', 'APPROVED', 'CHECKED_IN')) THEN
        RAISE EXCEPTION 'This room is already booked for that slot. You can join the waitlist instead.';
    END IF;

    -- BR10 / BR11: approval depends on the building.
    p_status := CASE WHEN v_building.requires_approval THEN 'PENDING' ELSE 'APPROVED' END;

    -- Save the booking. The partial unique index is the final safety net
    -- if two students submit at the very same moment.
    BEGIN
        INSERT INTO booking (room_id, slot_id, booking_date, requested_by,
                             purpose, supporting_faculty_email, status)
        VALUES (p_room_id, p_slot_id, p_booking_date, p_requested_by,
                p_purpose, p_supporting_faculty_email, p_status)
        RETURNING booking_id INTO p_booking_id;
    EXCEPTION WHEN unique_violation THEN
        RAISE EXCEPTION 'This room was just booked by someone else. You can join the waitlist instead.';
    END;

    -- Save the group. The one-active-booking-per-day trigger runs per member.
    INSERT INTO booking_participant (booking_id, user_id)
    SELECT p_booking_id, m FROM unnest(v_members) AS m;
END;
$$;

-- ---------------------------------------------------------------------
-- 4. VIEW: v_room_availability
--    One row for every room, every slot of its building, for today and
--    the next 7 days. The app filters it, for example:
--      SELECT * FROM v_room_availability
--       WHERE slot_date = '2026-12-10' AND building_id = 1 AND has_lcd
--       ORDER BY room_label, start_time;
--    availability is one of:
--      OUT_OF_SERVICE, PAST, BLOCKED, BOOKED, AVAILABLE
--    A BOOKED slot can still be joined as a waitlist (see waitlist_count).
--    Who booked the room is never shown here.
-- ---------------------------------------------------------------------
CREATE VIEW v_room_availability AS
SELECT d.slot_date,
       b.building_id,
       b.name                AS building_name,
       b.requires_approval,
       b.min_group_size,
       r.room_id,
       r.room_label,
       r.capacity,
       r.has_lcd,
       r.status              AS room_status,
       s.slot_id,
       s.slot_label,
       s.start_time,
       s.end_time,
       CASE
           WHEN r.status <> 'active'
               THEN 'OUT_OF_SERVICE'
           WHEN d.slot_date + s.end_time <= LOCALTIMESTAMP
               THEN 'PAST'
           WHEN EXISTS (SELECT 1 FROM room_block rb
                         WHERE rb.room_id = r.room_id
                           AND rb.start_time < d.slot_date + s.end_time
                           AND rb.end_time   > d.slot_date + s.start_time)
               THEN 'BLOCKED'
           WHEN EXISTS (SELECT 1 FROM booking bk
                         WHERE bk.room_id = r.room_id
                           AND bk.slot_id = s.slot_id
                           AND bk.booking_date = d.slot_date
                           AND bk.status IN ('PENDING', 'APPROVED', 'CHECKED_IN'))
               THEN 'BOOKED'
           ELSE 'AVAILABLE'
       END                   AS availability,
       (SELECT count(*) FROM booking bk
         WHERE bk.room_id = r.room_id
           AND bk.slot_id = s.slot_id
           AND bk.booking_date = d.slot_date
           AND bk.status = 'WAITLISTED')::int AS waitlist_count
  FROM (SELECT CURRENT_DATE + n AS slot_date FROM generate_series(0, 7) AS n) d
 CROSS JOIN room r
  JOIN building b   ON b.building_id = r.building_id
  JOIN time_slot s  ON s.building_id = r.building_id;

-- ---------------------------------------------------------------------
-- 5. VIEW: v_booking_details
--    A booking with the room, building, slot and requester spelled out,
--    plus the group size counted from booking_participant (never stored).
--    My Bookings uses it:
--      SELECT * FROM v_booking_details
--       WHERE booking_id IN (SELECT booking_id FROM booking_participant
--                             WHERE user_id = $1)
--       ORDER BY booking_date DESC, start_time;
-- ---------------------------------------------------------------------
CREATE VIEW v_booking_details AS
SELECT bk.booking_id,
       bk.status,
       bk.booking_date,
       bk.purpose,
       bk.supporting_faculty_email,
       bk.created_at,
       bk.decision_note,
       bk.requested_by,
       u.full_name          AS requester_name,
       b.building_id,
       b.name               AS building_name,
       r.room_id,
       r.room_label,
       r.has_lcd,
       s.slot_id,
       s.slot_label,
       s.start_time,
       s.end_time,
       (SELECT count(*) FROM booking_participant bp
         WHERE bp.booking_id = bk.booking_id)::int AS group_size
  FROM booking bk
  JOIN user_account u ON u.user_id     = bk.requested_by
  JOIN room r         ON r.room_id     = bk.room_id
  JOIN building b     ON b.building_id = r.building_id
  JOIN time_slot s    ON s.slot_id     = bk.slot_id;

-- ---------------------------------------------------------------------
-- 6. PROCEDURE: cancel_booking
--    Only the person who made the request can cancel it, and only while
--    it is PENDING, APPROVED or WAITLISTED and the slot has not started.
--      CALL cancel_booking(booking_id, user_id);
-- ---------------------------------------------------------------------
CREATE PROCEDURE cancel_booking(p_booking_id INTEGER, p_user_id INTEGER)
LANGUAGE plpgsql AS $$
DECLARE
    v_requested_by  INTEGER;
    v_status        VARCHAR;
    v_start         TIMESTAMP;
BEGIN
    SELECT bk.requested_by, bk.status, bk.booking_date + s.start_time
      INTO v_requested_by, v_status, v_start
      FROM booking bk
      JOIN time_slot s ON s.slot_id = bk.slot_id
     WHERE bk.booking_id = p_booking_id
       FOR UPDATE OF bk;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Booking does not exist.';
    END IF;
    IF v_requested_by <> p_user_id THEN
        RAISE EXCEPTION 'Only the person who made the request can cancel it.';
    END IF;
    IF v_status NOT IN ('PENDING', 'APPROVED', 'WAITLISTED') THEN
        RAISE EXCEPTION 'A booking with status % cannot be cancelled.', v_status;
    END IF;
    IF v_start <= LOCALTIMESTAMP THEN
        RAISE EXCEPTION 'This slot has already started, so the booking cannot be cancelled.';
    END IF;

    UPDATE booking SET status = 'CANCELLED' WHERE booking_id = p_booking_id;
END;
$$;
