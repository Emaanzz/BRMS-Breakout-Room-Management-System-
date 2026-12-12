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
