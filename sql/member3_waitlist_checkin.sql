
-- ============================================================
-- BRMS: Member 3 - Waniya Jabeen
-- Waitlist, Check-in, Automation and Reports
-- ============================================================

-- 1. JOIN WAITLIST PROCEDURE
CREATE OR REPLACE PROCEDURE sp_join_waitlist(
    p_room_id INTEGER,
    p_slot_id INTEGER,
    p_booking_date DATE,
    p_requested_by INTEGER,
    p_purpose VARCHAR,
    p_participant_ids INTEGER[]
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_room RECORD;
    v_slot RECORD;
    v_booking_id INTEGER;
    v_group_size INTEGER;
    v_user_id INTEGER;
BEGIN
    -- Validate room and retrieve building policies.
    SELECT r.*, b.min_group_size
    INTO v_room
    FROM room r
    JOIN building b
        ON b.building_id = r.building_id
    WHERE r.room_id = p_room_id
    FOR UPDATE OF r;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Room does not exist';
    END IF;

    IF v_room.status <> 'active' THEN
        RAISE EXCEPTION 'Room is out of service';
    END IF;

    -- Validate the selected time slot.
    SELECT *
    INTO v_slot
    FROM time_slot
    WHERE slot_id = p_slot_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Time slot does not exist';
    END IF;

    IF v_slot.building_id <> v_room.building_id THEN
        RAISE EXCEPTION
            'Room and time slot must belong to the same building';
    END IF;

    -- Prevent joining a past or already started slot.
    IF (p_booking_date + v_slot.start_time)
        <= (now() AT TIME ZONE 'Asia/Karachi') THEN
        RAISE EXCEPTION 'Cannot join a past or started slot';
    END IF;

    -- Validate the requester.
    IF NOT EXISTS (
        SELECT 1 FROM user_account
        WHERE user_id = p_requested_by
          AND role = 'student'
    ) THEN
        RAISE EXCEPTION 'Requester must be a valid student';
    END IF;

    -- Validate group membership.
    IF p_participant_ids IS NULL
       OR cardinality(p_participant_ids) = 0 THEN
        RAISE EXCEPTION 'Participants are required';
    END IF;

    IF array_position(p_participant_ids, NULL) IS NOT NULL THEN
        RAISE EXCEPTION 'Invalid participant ID';
    END IF;

    SELECT COUNT(DISTINCT x)
    INTO v_group_size
    FROM unnest(p_participant_ids) AS x;

    IF v_group_size <> cardinality(p_participant_ids) THEN
        RAISE EXCEPTION 'Duplicate participants are not allowed';
    END IF;

    IF NOT (p_requested_by = ANY(p_participant_ids)) THEN
        RAISE EXCEPTION 'Requester must be a participant';
    END IF;

    IF v_group_size < v_room.min_group_size THEN
        RAISE EXCEPTION 'Minimum group size is %',
            v_room.min_group_size;
    END IF;

    IF v_group_size > v_room.capacity THEN
        RAISE EXCEPTION 'Group exceeds room capacity';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM unnest(p_participant_ids) AS x(user_id)
        WHERE NOT EXISTS (
            SELECT 1
            FROM user_account u
            WHERE u.user_id = x.user_id
              AND u.role = 'student'
        )
    ) THEN
        RAISE EXCEPTION 'All participants must be valid students';
    END IF;

    -- Check whether the room is blocked.
    IF EXISTS (
        SELECT 1
        FROM room_block rb
        WHERE rb.room_id = p_room_id
          AND rb.start_time <
              ((p_booking_date + v_slot.end_time)
                AT TIME ZONE 'Asia/Karachi')
          AND rb.end_time >
              ((p_booking_date + v_slot.start_time)
                AT TIME ZONE 'Asia/Karachi')
    ) THEN
        RAISE EXCEPTION 'Room is blocked for this time slot';
    END IF;

    -- Waitlisting is only allowed for occupied slots.
    IF NOT EXISTS (
        SELECT 1
        FROM booking b
        WHERE b.room_id = p_room_id
          AND b.slot_id = p_slot_id
          AND b.booking_date = p_booking_date
          AND b.status IN (
              'PENDING', 'APPROVED', 'CHECKED_IN'
          )
    ) THEN
        RAISE EXCEPTION
            'Room is available. Submit a regular booking instead';
    END IF;

    -- Prevent participants from joining the same queue twice.
    IF EXISTS (
        SELECT 1
        FROM booking b
        JOIN booking_participant bp
            ON bp.booking_id = b.booking_id
        WHERE b.room_id = p_room_id
          AND b.slot_id = p_slot_id
          AND b.booking_date = p_booking_date
          AND bp.user_id = ANY(p_participant_ids)
          AND b.status IN (
              'WAITLISTED', 'PENDING',
              'APPROVED', 'CHECKED_IN'
          )
    ) THEN
        RAISE EXCEPTION
            'A participant already has a booking or waitlist entry for this slot';
    END IF;

    -- Create the waitlist entry.
    INSERT INTO booking (
        room_id,
        slot_id,
        booking_date,
        requested_by,
        purpose,
        status
    )
    VALUES (
        p_room_id,
        p_slot_id,
        p_booking_date,
        p_requested_by,
        p_purpose,
        'WAITLISTED'
    )
    RETURNING booking_id INTO v_booking_id;

    -- Insert all group members.
    FOREACH v_user_id IN ARRAY p_participant_ids
    LOOP
        INSERT INTO booking_participant (
            booking_id, user_id
        )
        VALUES (v_booking_id, v_user_id);
    END LOOP;

    RAISE NOTICE
        'Successfully joined waitlist. Booking ID: %',
        v_booking_id;
END;
$$;

-- ============================================================
-- MEMBER 3: QR CHECK-IN
-- ============================================================

CREATE OR REPLACE PROCEDURE sp_check_in(
    p_booking_id INTEGER,
    p_user_id INTEGER,
    p_qr_token TEXT
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_booking RECORD;
    v_now TIMESTAMP;
    v_start TIMESTAMP;
    v_end TIMESTAMP;
    v_deadline TIMESTAMP;
BEGIN
    v_now := clock_timestamp() AT TIME ZONE 'Asia/Karachi';

    SELECT b.*,
           r.qr_token,
           r.status AS room_status,
           s.start_time,
           s.end_time,
           bu.grace_period_minutes
    INTO v_booking
    FROM booking b
    JOIN room r ON r.room_id = b.room_id
    JOIN time_slot s ON s.slot_id = b.slot_id
    JOIN building bu ON bu.building_id = r.building_id
    WHERE b.booking_id = p_booking_id
    FOR UPDATE OF b;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Booking does not exist';
    END IF;

    IF v_booking.status NOT IN ('APPROVED', 'CHECKED_IN') THEN
        RAISE EXCEPTION
            'Booking is not eligible for check-in';
    END IF;

    IF v_booking.room_status <> 'active' THEN
        RAISE EXCEPTION 'Room is out of service';
    END IF;

    IF p_qr_token IS NULL
       OR v_booking.qr_token IS DISTINCT FROM p_qr_token THEN
        RAISE EXCEPTION 'Invalid room QR code';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM booking_participant
        WHERE booking_id = p_booking_id
          AND user_id = p_user_id
    ) THEN
        RAISE EXCEPTION
            'Only listed participants can check in';
    END IF;

    v_start := v_booking.booking_date
               + v_booking.start_time;

    v_end := v_booking.booking_date
             + v_booking.end_time;

    v_deadline := LEAST(
        v_end,
        GREATEST(
    v_start,
    COALESCE(
        v_booking.promoted_at AT TIME ZONE 'Asia/Karachi',
        v_start
    )
) + make_interval(
            mins => v_booking.grace_period_minutes
        )
    );

    IF v_now < v_start OR v_now >= v_end THEN
        RAISE EXCEPTION
            'Check-in is outside the booking slot';
    END IF;

    IF v_booking.status = 'APPROVED'
       AND v_now >= v_deadline THEN
        RAISE EXCEPTION 'Check-in grace period has expired';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM booking_participant
        WHERE booking_id = p_booking_id
          AND user_id = p_user_id
          AND checked_in_at IS NOT NULL
    ) THEN
        RAISE EXCEPTION
            'Participant has already checked in';
    END IF;

    UPDATE booking_participant
    SET checked_in_at = clock_timestamp()
    WHERE booking_id = p_booking_id
      AND user_id = p_user_id;

    UPDATE booking
    SET status = 'CHECKED_IN'
    WHERE booking_id = p_booking_id
      AND status = 'APPROVED';

    RAISE NOTICE 'Check-in successful';
END;
$$;

-- ============================================================
-- MEMBER 3: AUTOMATIC WAITLIST EXPIRY
-- ============================================================

CREATE OR REPLACE FUNCTION fn_expire_waitlist()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.status = 'CHECKED_IN'
       AND OLD.status IS DISTINCT FROM NEW.status THEN

        UPDATE booking
        SET status = 'EXPIRED',
            decision_note =
                'Another group checked in for this slot'
        WHERE room_id = NEW.room_id
          AND slot_id = NEW.slot_id
          AND booking_date = NEW.booking_date
          AND status = 'WAITLISTED'
          AND booking_id <> NEW.booking_id;

    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_expire_waitlist ON booking;

CREATE TRIGGER trg_expire_waitlist
AFTER UPDATE OF status ON booking
FOR EACH ROW
WHEN (NEW.status = 'CHECKED_IN'
      AND OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION fn_expire_waitlist();

-- ============================================================
-- 4. AUTOMATIC FIFO WAITLIST PROMOTION
-- ============================================================

CREATE OR REPLACE PROCEDURE sp_promote_waitlist(
    p_room_id INTEGER,
    p_slot_id INTEGER,
    p_booking_date DATE
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_candidate RECORD;
    v_room RECORD;
    v_slot RECORD;
    v_now TIMESTAMP;
BEGIN
    v_now := clock_timestamp() AT TIME ZONE 'Asia/Karachi';

    SELECT r.*, b.min_group_size, b.requires_approval
    INTO v_room
    FROM room r
    JOIN building b ON b.building_id = r.building_id
    WHERE r.room_id = p_room_id
    FOR UPDATE OF r;

    IF NOT FOUND THEN
        RETURN;
    END IF;

    SELECT *
    INTO v_slot
    FROM time_slot
    WHERE slot_id = p_slot_id;

    IF NOT FOUND THEN
        RETURN;
    END IF;

    IF v_room.status <> 'active'
       OR v_slot.building_id <> v_room.building_id THEN
        RETURN;
    END IF;

    -- Do not promote after the slot ends.
    IF v_now >= p_booking_date + v_slot.end_time THEN
        RETURN;
    END IF;

    -- Do not promote if another active booking exists.
    IF EXISTS (
        SELECT 1
        FROM booking
        WHERE room_id = p_room_id
          AND slot_id = p_slot_id
          AND booking_date = p_booking_date
          AND status IN (
              'PENDING', 'APPROVED', 'CHECKED_IN'
          )
    ) THEN
        RETURN;
    END IF;

    -- Check for room blocks.
    IF EXISTS (
        SELECT 1
        FROM room_block rb
        WHERE rb.room_id = p_room_id
          AND rb.start_time <
              ((p_booking_date + v_slot.end_time)
                AT TIME ZONE 'Asia/Karachi')
          AND rb.end_time >
              ((p_booking_date + v_slot.start_time)
                AT TIME ZONE 'Asia/Karachi')
    ) THEN
        RETURN;
    END IF;

    -- Process candidates in FIFO order.
    FOR v_candidate IN
        SELECT b.booking_id
        FROM booking b
        WHERE b.room_id = p_room_id
          AND b.slot_id = p_slot_id
          AND b.booking_date = p_booking_date
          AND b.status = 'WAITLISTED'
        ORDER BY b.created_at, b.booking_id
        FOR UPDATE OF b
    LOOP

        -- Skip students who already have another
        -- active booking on the same date.
        IF EXISTS (
            SELECT 1
            FROM booking_participant bp
            JOIN user_account u
                ON u.user_id = bp.user_id
            JOIN booking_participant other_bp
                ON other_bp.user_id = bp.user_id
            JOIN booking other_b
                ON other_b.booking_id =
                   other_bp.booking_id
            WHERE bp.booking_id = v_candidate.booking_id
              AND u.role = 'student'
              AND other_b.booking_id <>
                  v_candidate.booking_id
              AND other_b.booking_date = p_booking_date
              AND other_b.status IN (
                  'PENDING', 'APPROVED', 'CHECKED_IN'
              )
        ) THEN

            UPDATE booking
            SET status = 'EXPIRED',
                decision_note =
                    'Participant has another active booking'
            WHERE booking_id = v_candidate.booking_id;

            CONTINUE;
        END IF;

        -- Revalidate group size.
        IF (
            SELECT COUNT(*)
            FROM booking_participant
            WHERE booking_id = v_candidate.booking_id
        ) NOT BETWEEN v_room.min_group_size
                  AND v_room.capacity THEN

            UPDATE booking
            SET status = 'EXPIRED',
                decision_note = 'Invalid group size'
            WHERE booking_id = v_candidate.booking_id;

            CONTINUE;
        END IF;

        -- Promote the first eligible group.
        UPDATE booking
        SET status = 'APPROVED',
    promoted_at = clock_timestamp(),
    decision_note = 'Automatically promoted from waitlist'
        WHERE booking_id = v_candidate.booking_id;

        RAISE NOTICE 'Waitlist booking % promoted',
            v_candidate.booking_id;

        RETURN;

    END LOOP;
END;
$$;

-- ============================================================
-- 5. AUTOMATIC NO-SHOW DETECTION
-- ============================================================

CREATE OR REPLACE PROCEDURE sp_process_no_shows()
LANGUAGE plpgsql
AS $$
DECLARE
    v_booking RECORD;
    v_now TIMESTAMP;
BEGIN
    v_now := clock_timestamp() AT TIME ZONE 'Asia/Karachi';

    FOR v_booking IN
        SELECT b.booking_id,
               b.room_id,
               b.slot_id,
               b.booking_date
        FROM booking b
        JOIN room r
            ON r.room_id = b.room_id
        JOIN building bu
            ON bu.building_id = r.building_id
        JOIN time_slot s
            ON s.slot_id = b.slot_id
        WHERE b.status = 'APPROVED'

          AND v_now >= LEAST(
              b.booking_date + s.end_time,

              CASE
                  WHEN b.decision_note =
                       'Automatically promoted from waitlist'
                  THEN GREATEST(
                      b.booking_date + s.start_time,
                      b.promoted_at AT TIME ZONE 'Asia/Karachi'
                  ) + make_interval(
                      mins => bu.grace_period_minutes
                  )

                  ELSE b.booking_date + s.start_time
                       + make_interval(
                           mins => bu.grace_period_minutes
                       )
              END
          )

          AND NOT EXISTS (
              SELECT 1
              FROM booking_participant bp
              WHERE bp.booking_id = b.booking_id
                AND bp.checked_in_at IS NOT NULL
          )

        FOR UPDATE OF b SKIP LOCKED
    LOOP

        UPDATE booking
        SET status = 'NO_SHOW',
            decision_note = 'No participant arrived within grace period'
        WHERE booking_id = v_booking.booking_id
          AND status = 'APPROVED';

        IF FOUND THEN

            RAISE NOTICE 'Booking % marked NO_SHOW',
                v_booking.booking_id;

            CALL sp_promote_waitlist(
                v_booking.room_id,
                v_booking.slot_id,
                v_booking.booking_date
            );

        END IF;

    END LOOP;
END;
$$;

-- Record the time at which a waitlist entry was promoted.

ALTER TABLE booking
ADD COLUMN IF NOT EXISTS promoted_at TIMESTAMPTZ;

-- ============================================================
-- 6. AUTOMATIC SLOT COMPLETION
-- ============================================================

CREATE OR REPLACE PROCEDURE sp_finish_slots()
LANGUAGE plpgsql
AS $$
DECLARE
    v_now TIMESTAMP;
BEGIN
    v_now := clock_timestamp() AT TIME ZONE 'Asia/Karachi';

    -- Complete checked-in bookings after the slot ends.
    UPDATE booking b
    SET status = 'COMPLETED'
    FROM time_slot s
    WHERE b.slot_id = s.slot_id
      AND b.status = 'CHECKED_IN'
      AND b.booking_date + s.end_time <= v_now;

    -- Expire remaining waitlist entries.
    UPDATE booking b
    SET status = 'EXPIRED',
        decision_note = 'Booking slot has ended'
    FROM time_slot s
    WHERE b.slot_id = s.slot_id
      AND b.status = 'WAITLISTED'
      AND b.booking_date + s.end_time <= v_now;

    -- Expire requests that were never approved.
    UPDATE booking b
    SET status = 'EXPIRED',
        decision_note = 'Slot ended before approval'
    FROM time_slot s
    WHERE b.slot_id = s.slot_id
      AND b.status = 'PENDING'
      AND b.booking_date + s.end_time <= v_now;
END;
$$;


-- ============================================================
-- MASTER AUTOMATION PROCEDURE
-- Called every minute by the backend scheduler.
-- ============================================================

CREATE OR REPLACE PROCEDURE sp_run_automation()
LANGUAGE plpgsql
AS $$
BEGIN
    -- Prevent overlapping scheduler executions.
    IF NOT pg_try_advisory_xact_lock(341003) THEN
        RETURN;
    END IF;

    CALL sp_process_no_shows();
    CALL sp_finish_slots();
END;
$$;

-- ============================================================
-- 7. MONTHLY USAGE AND ATTENDANCE REPORT
-- ============================================================

CREATE OR REPLACE VIEW v_monthly_usage_report AS

WITH booking_attendance AS (
    SELECT
        b.booking_id,
        b.room_id,
        b.booking_date,
        b.status,
        COUNT(bp.user_id) AS expected_attendance,
        COUNT(bp.checked_in_at) AS actual_attendance
    FROM booking b
    LEFT JOIN booking_participant bp
        ON bp.booking_id = b.booking_id
    GROUP BY
        b.booking_id,
        b.room_id,
        b.booking_date,
        b.status
)

SELECT
    DATE_TRUNC(
        'month', ba.booking_date
    )::DATE AS report_month,

    bu.building_id,
    bu.name AS building_name,

    r.room_id,
    r.room_label,

    COUNT(*) AS total_requests,

    COUNT(*) FILTER (
        WHERE ba.status = 'COMPLETED'
    ) AS completed_bookings,

    COUNT(*) FILTER (
        WHERE ba.status = 'CHECKED_IN'
    ) AS checked_in_bookings,

    COUNT(*) FILTER (
        WHERE ba.status = 'NO_SHOW'
    ) AS no_show_bookings,

    COUNT(*) FILTER (
        WHERE ba.status = 'CANCELLED'
    ) AS cancelled_bookings,

    COUNT(*) FILTER (
        WHERE ba.status = 'WAITLISTED'
    ) AS waitlisted_bookings,

    COUNT(*) FILTER (
        WHERE ba.status = 'EXPIRED'
    ) AS expired_bookings,

    COALESCE(SUM(ba.expected_attendance) FILTER (
        WHERE ba.status IN (
            'CHECKED_IN', 'COMPLETED', 'NO_SHOW'
        )
    ), 0) AS expected_attendance,

    COALESCE(SUM(ba.actual_attendance) FILTER (
        WHERE ba.status IN (
            'CHECKED_IN', 'COMPLETED', 'NO_SHOW'
        )
    ), 0) AS actual_attendance,

    COALESCE(
        ROUND(
            100.0 *
            SUM(ba.actual_attendance) FILTER (
                WHERE ba.status IN (
                    'CHECKED_IN', 'COMPLETED', 'NO_SHOW'
                )
            )
            /
            NULLIF(
                SUM(ba.expected_attendance) FILTER (
                    WHERE ba.status IN (
                        'CHECKED_IN', 'COMPLETED', 'NO_SHOW'
                    )
                ), 0
            ),
            2
        ),
        0
    ) AS attendance_rate

FROM booking_attendance ba

JOIN room r
    ON r.room_id = ba.room_id

JOIN building bu
    ON bu.building_id = r.building_id

GROUP BY
    DATE_TRUNC('month', ba.booking_date)::DATE,
    bu.building_id,
    bu.name,
    r.room_id,
    r.room_label;

    CREATE OR REPLACE FUNCTION fn_monthly_usage_report(
    p_year INTEGER,
    p_month INTEGER
)
RETURNS SETOF v_monthly_usage_report
LANGUAGE sql
STABLE
AS $$
    SELECT *
    FROM v_monthly_usage_report
    WHERE report_month = make_date(p_year, p_month, 1)
    ORDER BY building_name, room_label;
$$;

-- ============================================================
-- 8. EMAIL NOTIFICATION QUEUE
-- ============================================================

CREATE TABLE IF NOT EXISTS email_notification (
    notification_id BIGINT GENERATED ALWAYS AS IDENTITY
        PRIMARY KEY,
    booking_id INTEGER NOT NULL
        REFERENCES booking(booking_id) ON DELETE CASCADE,
    recipient_email VARCHAR(255) NOT NULL,
    subject TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    sent_at TIMESTAMPTZ
);

CREATE OR REPLACE FUNCTION fn_queue_booking_notification()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN

    IF OLD.status IS DISTINCT FROM NEW.status
       AND NEW.status IN (
           'APPROVED',
           'REJECTED',
           'CHECKED_IN',
           'NO_SHOW',
           'COMPLETED',
           'CANCELLED',
           'EXPIRED'
       )
    THEN

        INSERT INTO email_notification (
            booking_id,
            recipient_email,
            subject,
            message
        )
        SELECT
            NEW.booking_id,
            u.email,
            'BRMS Booking Update: ' || NEW.status,
            'Dear ' || u.full_name || E',\n\n' ||
            'Your booking #' || NEW.booking_id ||
            ' has been updated from ' || OLD.status ||
            ' to ' || NEW.status || '.' ||
            E'\n\n' ||
            COALESCE(NEW.decision_note, '') ||
            E'\n\nRegards,\nBRMS Team'
        FROM booking_participant bp
        JOIN user_account u
            ON u.user_id = bp.user_id
        WHERE bp.booking_id = NEW.booking_id;

    END IF;

    RETURN NEW;

END;
$$;

DROP TRIGGER IF EXISTS trg_booking_notification
ON booking;

CREATE TRIGGER trg_booking_notification
AFTER UPDATE OF status ON booking
FOR EACH ROW
EXECUTE FUNCTION fn_queue_booking_notification();