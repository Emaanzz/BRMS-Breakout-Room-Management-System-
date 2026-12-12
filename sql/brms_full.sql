-- =====================================================================
-- BRMS: Breakout Room Management System
-- CS 341 Database Systems, Fall 2026
-- schema.sql : creates all 8 tables, constraints and indexes
-- Requires PostgreSQL 13 or newer (uses gen_random_uuid()).
-- Safe to re-run: it drops and recreates everything.
--
-- Run:  psql -U postgres -d brms -f schema.sql
-- =====================================================================

DROP TABLE IF EXISTS email_notification  CASCADE;   -- created by 03_member3 (supporting table)
DROP TABLE IF EXISTS incident            CASCADE;
DROP TABLE IF EXISTS room_block          CASCADE;
DROP TABLE IF EXISTS booking_participant CASCADE;
DROP TABLE IF EXISTS booking             CASCADE;
DROP TABLE IF EXISTS time_slot           CASCADE;
DROP TABLE IF EXISTS room                CASCADE;
DROP TABLE IF EXISTS user_account        CASCADE;
DROP TABLE IF EXISTS building            CASCADE;

-- ---------------------------------------------------------------------
-- 1. BUILDING : Adamjee, Tabba, Library. Holds each building's policies.
-- ---------------------------------------------------------------------
CREATE TABLE building (
    building_id           INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name                  VARCHAR(100) NOT NULL UNIQUE,
    campus                VARCHAR(50)  NOT NULL DEFAULT 'Main',
    requires_approval     BOOLEAN      NOT NULL,
    grace_period_minutes  INTEGER      NOT NULL CHECK (grace_period_minutes > 0),
    min_group_size        INTEGER      NOT NULL CHECK (min_group_size >= 1)
);

-- ---------------------------------------------------------------------
-- 2. USER_ACCOUNT : anyone who signs in (student, faculty, admin).
--    password_hash was added (approved) so that real login is possible.
--    building_id is only for admins (check below).
-- ---------------------------------------------------------------------
CREATE TABLE user_account (
    user_id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    erp_or_staff_id  VARCHAR(20)  NOT NULL UNIQUE,
    full_name        VARCHAR(100) NOT NULL,
    email            VARCHAR(150) NOT NULL UNIQUE,
    password_hash    TEXT         NOT NULL,
    phone            VARCHAR(20),
    role             VARCHAR(10)  NOT NULL,
    building_id      INTEGER REFERENCES building(building_id),

    CONSTRAINT chk_user_email_iba
        CHECK (email ~* '^[A-Za-z0-9._%+-]+@(khi\.)?iba\.edu\.pk$'),
    CONSTRAINT chk_user_role
        CHECK (role IN ('student', 'faculty', 'admin')),
    CONSTRAINT chk_user_building_only_admin
        CHECK (role = 'admin' OR building_id IS NULL)
);

-- ---------------------------------------------------------------------
-- 3. ROOM : a breakout room.
--    status is the long-term state only. Short blocks live in ROOM_BLOCK.
-- ---------------------------------------------------------------------
CREATE TABLE room (
    room_id      INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    building_id  INTEGER     NOT NULL REFERENCES building(building_id),
    room_label   VARCHAR(50) NOT NULL,
    capacity     INTEGER     NOT NULL CHECK (capacity > 0),
    has_lcd      BOOLEAN     NOT NULL DEFAULT FALSE,
    status       VARCHAR(20) NOT NULL DEFAULT 'active',
    qr_token     VARCHAR(64) NOT NULL UNIQUE DEFAULT gen_random_uuid()::text,

    CONSTRAINT chk_room_status
        CHECK (status IN ('active', 'out_of_service')),
    CONSTRAINT uq_room_building_label
        UNIQUE (building_id, room_label)
);

-- ---------------------------------------------------------------------
-- 4. TIME_SLOT : a fixed 90-minute slot that belongs to a building.
-- ---------------------------------------------------------------------
CREATE TABLE time_slot (
    slot_id      INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    building_id  INTEGER     NOT NULL REFERENCES building(building_id),
    slot_label   VARCHAR(30) NOT NULL,
    start_time   TIME        NOT NULL,
    end_time     TIME        NOT NULL,

    CONSTRAINT chk_slot_times CHECK (end_time > start_time),
    CONSTRAINT uq_slot_building_label UNIQUE (building_id, slot_label)
);

-- ---------------------------------------------------------------------
-- 5. BOOKING : one reservation (or waitlist request) for a room, date, slot.
--    created_at doubles as the waitlist queue order.
-- ---------------------------------------------------------------------
CREATE TABLE booking (
    booking_id                INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    room_id                   INTEGER      NOT NULL REFERENCES room(room_id),
    slot_id                   INTEGER      NOT NULL REFERENCES time_slot(slot_id),
    booking_date              DATE         NOT NULL,
    requested_by              INTEGER      NOT NULL REFERENCES user_account(user_id),
    purpose                   VARCHAR(255),
    supporting_faculty_email  VARCHAR(150),
    status                    VARCHAR(15)  NOT NULL DEFAULT 'PENDING',
    created_at                TIMESTAMPTZ  NOT NULL DEFAULT now(),
    decided_by                INTEGER      REFERENCES user_account(user_id),
    decision_note             VARCHAR(500),

    CONSTRAINT chk_booking_status CHECK (status IN (
        'PENDING', 'APPROVED', 'REJECTED', 'WAITLISTED', 'CHECKED_IN',
        'COMPLETED', 'NO_SHOW', 'CANCELLED', 'EXPIRED'))
);

-- The double-booking guard (BR7). PostgreSQL itself refuses a second
-- active booking for the same room, date and slot. WAITLISTED rows are
-- not covered, so many groups can wait for one slot.
CREATE UNIQUE INDEX uq_booking_active_slot
    ON booking (room_id, booking_date, slot_id)
    WHERE status IN ('PENDING', 'APPROVED', 'CHECKED_IN');

-- Speed-up indexes for the queries the app will run most often.
CREATE INDEX idx_booking_requested_by ON booking (requested_by, booking_date);
CREATE INDEX idx_booking_status       ON booking (status);
CREATE INDEX idx_booking_date         ON booking (booking_date);

-- ---------------------------------------------------------------------
-- 6. BOOKING_PARTICIPANT : the students in a group (many to many).
--    Group size is never stored; it is counted from this table.
-- ---------------------------------------------------------------------
CREATE TABLE booking_participant (
    booking_id     INTEGER     NOT NULL REFERENCES booking(booking_id) ON DELETE CASCADE,
    user_id        INTEGER     NOT NULL REFERENCES user_account(user_id),
    checked_in_at  TIMESTAMPTZ,

    PRIMARY KEY (booking_id, user_id)
);

CREATE INDEX idx_participant_user ON booking_participant (user_id);

-- ---------------------------------------------------------------------
-- 7. ROOM_BLOCK : a period when a room cannot be booked.
-- ---------------------------------------------------------------------
CREATE TABLE room_block (
    block_id    INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    room_id     INTEGER      NOT NULL REFERENCES room(room_id),
    start_time  TIMESTAMPTZ  NOT NULL,
    end_time    TIMESTAMPTZ  NOT NULL,
    block_type  VARCHAR(20)  NOT NULL,
    reason      VARCHAR(255),
    created_by  INTEGER      NOT NULL REFERENCES user_account(user_id),

    CONSTRAINT chk_block_times CHECK (end_time > start_time),
    CONSTRAINT chk_block_type  CHECK (block_type IN
        ('class', 'maintenance', 'event', 'ramadan_hours'))
);

CREATE INDEX idx_block_room_time ON room_block (room_id, start_time, end_time);

-- ---------------------------------------------------------------------
-- 8. INCIDENT : a problem reported by staff for a booking.
--    Staff decide the action. Fines are never automatic (BR19).
-- ---------------------------------------------------------------------
CREATE TABLE incident (
    incident_id    INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    booking_id     INTEGER      NOT NULL REFERENCES booking(booking_id),
    reported_by    INTEGER      NOT NULL REFERENCES user_account(user_id),
    incident_type  VARCHAR(20)  NOT NULL,
    description    VARCHAR(500),
    action_taken   VARCHAR(500),
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),

    CONSTRAINT chk_incident_type CHECK (incident_type IN
        ('noise', 'over_capacity', 'late_release', 'misconduct'))
);

CREATE INDEX idx_incident_booking ON incident (booking_id);
-- =====================================================================
-- BRMS: seed.sql : fake test data for development and the demo
-- Run AFTER schema.sql:  psql -U postgres -d brms_db -f seed.sql
-- Safe to re-run: it empties all tables and restarts the id counters,
-- so the ids below are always the same (the comments rely on that).
--
-- Every test user has the password:  Test@1234
-- (stored as a bcrypt hash, so Node's bcrypt.compare() works on it)
-- =====================================================================


TRUNCATE incident, room_block, booking_participant, booking,
         time_slot, room, user_account, building
RESTART IDENTITY CASCADE;

-- ---------------------------------------------------------------------
-- 1. BUILDINGS   (ids: 1 Adamjee, 2 Tabba, 3 Library)
--    Library: no approval, short grace period, min group 3 (from interview).
--    Adamjee / Tabba: admin approval, longer grace period (30 to 60 min).
--    min_group_size 3 for Adamjee and Tabba is an assumption; change if needed.
--    For the demo, the no-show and waitlist promotion are shown with
--    tests/demo_queries.sql (Q7), which shortens the grace period for one
--    run and then restores 45, so normal check-in keeps working.
-- ---------------------------------------------------------------------
INSERT INTO building (name, campus, requires_approval, grace_period_minutes, min_group_size) VALUES
    ('Adamjee Building', 'Main', TRUE,  45, 3),
    ('Tabba Building',   'Main', TRUE,  45, 3),
    ('Library',          'Main', FALSE, 20, 3);

-- ---------------------------------------------------------------------
-- 2. USERS   password for all = Test@1234
--    ids 1 to 3   admins   (1 Adamjee, 2 Tabba, 3 Library)
--    ids 4 to 5   faculty
--    ids 6 to 17  students
-- ---------------------------------------------------------------------
INSERT INTO user_account (erp_or_staff_id, full_name, email, password_hash, phone, role, building_id)
SELECT v.erp, v.full_name, v.email, '$2b$10$qEOfejqTnUPAOJdBiIn5BuquejrOkzqTXVr/KuF8d5jxOIMGFfJL.', v.phone, v.role, v.building_id

FROM (VALUES
    -- admins
    ('S1001', 'Rao Israr (Adamjee Admin)',      'rao.is@iba.edu.pk',            '0300-1000001', 'admin',   1),
    ('S1002', 'Syed Ali (Tabba Admin)',         'sm.ali@iba.edu.pk',            '0300-1000002', 'admin',   2),
    ('S1003', 'Ramisha Nadeem (Library Staff)', 'ramisha.nah@iba.edu.pk',       '0300-1000003', 'admin',   3),
    -- faculty
    ('F2001', 'Ms. Tasbiha Fatima',             'tas.fat@iba.edu.pk',           '0300-2000001', 'faculty', NULL),
    ('F2002', 'Ms. Abeera Tariq',               'abeeratariq@iba.edu.pk',       '0300-2000002', 'faculty', NULL),
    -- students
    ('31610', 'Emaan Tariq',                    'ET.31610@khi.iba.edu.pk',      '0301-3000001', 'student', NULL),
    ('31635', 'Aleena Iqbal',                   'AI.31635@khi.iba.edu.pk',      '0301-3000002', 'student', NULL),
    ('31624', 'Waniya Jabeen',                  'WJ.31624@khi.iba.edu.pk',      '0301-3000003', 'student', NULL),
    ('30696', 'Bareera Rehan',                  'BR.30696@khi.iba.edu.pk',      '0301-3000004', 'student', NULL),
    ('31005', 'Eesha Fatima',                   'EF.31005@khi.iba.edu.pk',      '0301-3000005', 'student', NULL),
    ('31006', 'Uroos Fatima',                   'UF.31006@khi.iba.edu.pk',      '0301-3000006', 'student', NULL),
    ('31007', 'Fatima Ishaq',                   'FI.31007@khi.iba.edu.pk',      '0301-3000007', 'student', NULL),
    ('31008', 'Abdul Rehman Lodhi',             'arlodhi.31008@khi.iba.edu.pk', '0301-3000008', 'student', NULL),
    ('31009', 'Huzaifa Iqbal',                  'HI.31009@khi.iba.edu.pk',      '0301-3000009', 'student', NULL),
    ('31010', 'Fatima Batool',                  'FB.31010@khi.iba.edu.pk',      '0301-3000010', 'student', NULL),
    ('31011', 'Aliza Agha',                     'AA.31011@khi.iba.edu.pk',      '0301-3000011', 'student', NULL),
    ('31012', 'Taha Ali',                       'TA.31012@khi.iba.edu.pk',      '0301-3000012', 'student', NULL)
) AS v(erp, full_name, email, phone, role, building_id);

-- ---------------------------------------------------------------------
-- 3. ROOMS (13 total, matching the report)
--    Adamjee ids 1 to 9 : 4 have LCD (1 to 4), 2 are out of service (8, 9)
--    Tabba   ids 10, 11 : capacity 8, no LCD
--    Library ids 12, 13 : collaborative rooms with LCD, capacity 6
-- ---------------------------------------------------------------------
INSERT INTO room (building_id, room_label, capacity, has_lcd, status) VALUES
    (1, 'Breakout Room 1', 8, TRUE,  'active'),
    (1, 'Breakout Room 2', 8, TRUE,  'active'),
    (1, 'Breakout Room 3', 8, TRUE,  'active'),
    (1, 'Breakout Room 4', 8, TRUE,  'active'),
    (1, 'Breakout Room 5', 6, FALSE, 'active'),
    (1, 'Breakout Room 6', 6, FALSE, 'active'),
    (1, 'Breakout Room 7', 6, FALSE, 'active'),
    (1, 'Breakout Room 8', 6, FALSE, 'out_of_service'),
    (1, 'Breakout Room 9', 6, FALSE, 'out_of_service'),
    (2, 'Breakout Room 1', 8, FALSE, 'active'),
    (2, 'Breakout Room 2', 8, FALSE, 'active'),
    (3, 'Collaborative Room 1', 6, TRUE, 'active'),
    (3, 'Collaborative Room 2', 6, TRUE, 'active');

-- ---------------------------------------------------------------------
-- 4. TIME SLOTS: six 90-minute slots per building, starting 8:30 AM.
--    Adamjee ids 1 to 6, Tabba ids 7 to 12, Library ids 13 to 18.
-- ---------------------------------------------------------------------
INSERT INTO time_slot (building_id, slot_label, start_time, end_time)
SELECT b.building_id, s.label, s.st, s.en
FROM building b
CROSS JOIN (VALUES
    ('Slot 1', TIME '08:30', TIME '10:00'),
    ('Slot 2', TIME '10:00', TIME '11:30'),
    ('Slot 3', TIME '11:30', TIME '13:00'),
    ('Slot 4', TIME '13:00', TIME '14:30'),
    ('Slot 5', TIME '14:30', TIME '16:00'),
    ('Slot 6', TIME '16:00', TIME '17:30')
) AS s(label, st, en)
ORDER BY b.building_id, s.st;

-- ---------------------------------------------------------------------
-- 5. SAMPLE BOOKINGS (dates are relative to today, so the demo always
--    has fresh "tomorrow" data). Safe to re-run at any time.
--
--    id 1  Library Room 12, tomorrow, APPROVED (auto-approved, no admin)
--    id 2  Adamjee Room 1,  tomorrow slot 2, PENDING
--    id 3  Adamjee Room 1,  tomorrow slot 2, WAITLISTED behind id 2
--    id 4  Tabba Room 10,   tomorrow slot 3, APPROVED by Tabba admin
--    id 5  Library Room 13, yesterday, COMPLETED (everyone checked in)
--    id 6  Adamjee Room 2,  yesterday slot 2, NO_SHOW
--    id 7  Adamjee Room 3,  in 2 days, REJECTED with a reason
-- ---------------------------------------------------------------------
INSERT INTO booking (room_id, slot_id, booking_date, requested_by, purpose,
                     supporting_faculty_email, status, created_at, decided_by, decision_note) VALUES
    (12, 13, CURRENT_DATE + 1, 6,  'Group study for Calculus quiz',  NULL,
        'APPROVED',  now() - interval '5 hours', NULL, NULL),
    (1,  2,  CURRENT_DATE + 1, 9,  'Database project meeting', 'tas.fat@iba.edu.pk',
        'PENDING',   now() - interval '3 hours', NULL, NULL),
    (1,  2,  CURRENT_DATE + 1, 12, 'Marketing presentation practice', NULL,
        'WAITLISTED', now() - interval '2 hours', NULL, NULL),
    (10, 9,  CURRENT_DATE + 1, 15, 'Accounting revision', NULL,
        'APPROVED',  now() - interval '4 hours', 2, 'Confirmed'),
    (13, 13, CURRENT_DATE - 1, 6,  'Statistics assignment', NULL,
        'COMPLETED', now() - interval '2 days',  NULL, NULL),
    (2,  2,  CURRENT_DATE - 1, 9,  'Society planning meeting', NULL,
        'NO_SHOW',   now() - interval '2 days',  1, 'Approved'),
    (3,  4,  CURRENT_DATE + 2, 12, 'Society event planning', NULL,
        'REJECTED',  now() - interval '1 day',   1, 'Room reserved for a department event on this day');

-- ---------------------------------------------------------------------
-- 6. PARTICIPANTS (requester is always one of the group)
-- ---------------------------------------------------------------------
INSERT INTO booking_participant (booking_id, user_id, checked_in_at) VALUES
    (1, 6, NULL), (1, 7, NULL), (1, 8, NULL),
    (2, 9, NULL), (2, 10, NULL), (2, 11, NULL),
    (3, 12, NULL), (3, 13, NULL), (3, 14, NULL),
    (4, 15, NULL), (4, 16, NULL), (4, 17, NULL),
    (5, 6,  (CURRENT_DATE - 1) + TIME '08:40'),
    (5, 7,  (CURRENT_DATE - 1) + TIME '08:42'),
    (5, 8,  (CURRENT_DATE - 1) + TIME '08:50'),
    (6, 9, NULL), (6, 10, NULL), (6, 11, NULL),
    (7, 12, NULL), (7, 13, NULL), (7, 14, NULL);

-- ---------------------------------------------------------------------
-- 7. ROOM BLOCK: maintenance in Adamjee Room 4 tomorrow, 11:30 to 13:00
-- ---------------------------------------------------------------------
INSERT INTO room_block (room_id, start_time, end_time, block_type, reason, created_by) VALUES
    (4, (CURRENT_DATE + 1) + TIME '11:30', (CURRENT_DATE + 1) + TIME '13:00',
        'maintenance', 'LCD projector repair', 1);

-- ---------------------------------------------------------------------
-- 8. INCIDENT: library staff logged a late release on the completed booking
-- ---------------------------------------------------------------------
INSERT INTO incident (booking_id, reported_by, incident_type, description, action_taken) VALUES
    (5, 3, 'late_release', 'Group stayed 10 minutes after the slot ended.', 'Verbal warning given');-- =====================================================================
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