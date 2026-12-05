-- =====================================================================
-- BRMS: seed.sql : fake test data for development and the demo
-- Run AFTER schema.sql:  psql -U postgres -d brms -f seed.sql
-- Safe to re-run: it empties all tables and restarts the id counters,
-- so the ids below are always the same (the comments rely on that).
--
-- Every test user has the password:  Test@1234
-- (stored as a bcrypt hash, so Node's bcrypt.compare() works on it)
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

TRUNCATE incident, room_block, booking_participant, booking,
         time_slot, room, user_account, building
RESTART IDENTITY CASCADE;

-- ---------------------------------------------------------------------
-- 1. BUILDINGS   (ids: 1 Adamjee, 2 Tabba, 3 Library)
--    Library: no approval, short grace period, min group 3 (from interview).
--    Adamjee / Tabba: admin approval, longer grace period (30 to 60 min).
--    min_group_size 3 for Adamjee and Tabba is an assumption; change if needed.
-- ---------------------------------------------------------------------
INSERT INTO building (name, campus, requires_approval, grace_period_minutes, min_group_size) VALUES
    ('Adamjee Building', 'Main', TRUE,  45, 3),
    ('Tabba Building',   'Main', TRUE,  45, 3),
    ('Library',          'Main', FALSE, 20, 3);

-- ---------------------------------------------------------------------
-- 2. USERS   password for all = Test@1234
--    ids 1 to 3   admins   (1 Adamjee, 2 Tabba, 3 Library)
--    ids 4 to 5   faculty
--    ids 6 to 17  students (student number k has user_id k + 5)
-- ---------------------------------------------------------------------
INSERT INTO user_account (erp_or_staff_id, full_name, email, password_hash, phone, role, building_id)
SELECT v.erp, v.full_name, v.email, crypt('Test@1234', gen_salt('bf', 10)), v.phone, v.role, v.building_id
FROM (VALUES
    -- admins
    ('S1001', 'Adeel Raza (Adamjee Admin)',  'adeel.raza@iba.edu.pk',        '0300-1000001', 'admin',   1),
    ('S1002', 'Tahira Noor (Tabba Admin)',   'tahira.noor@iba.edu.pk',       '0300-1000002', 'admin',   2),
    ('S1003', 'Rabia Anwar (Library Staff)', 'rabia.anwar@iba.edu.pk',       '0300-1000003', 'admin',   3),
    -- faculty
    ('F2001', 'Dr. Saad Mirza',              'saad.mirza@iba.edu.pk',        '0300-2000001', 'faculty', NULL),
    ('F2002', 'Ms. Hina Farooq',             'hina.farooq@iba.edu.pk',       '0300-2000002', 'faculty', NULL),
    -- students
    ('31001', 'Ayesha Khan',                 'akhan.31001@khi.iba.edu.pk',   '0301-3000001', 'student', NULL),
    ('31002', 'Bilal Ahmed',                 'bahmed.31002@khi.iba.edu.pk',  '0301-3000002', 'student', NULL),
    ('31003', 'Zara Siddiqui',                'zsiddiqui.31003@khi.iba.edu.pk','0301-3000003','student', NULL),
    ('31004', 'Daniyal Shah',                'dshah.31004@khi.iba.edu.pk',   '0301-3000004', 'student', NULL),
    ('31005', 'Esha Malik',                  'emalik.31005@khi.iba.edu.pk',  '0301-3000005', 'student', NULL),
    ('31006', 'Faizan Qureshi',              'fqureshi.31006@khi.iba.edu.pk','0301-3000006', 'student', NULL),
    ('31007', 'Hira Baig',                   'hbaig.31007@khi.iba.edu.pk',   '0301-3000007', 'student', NULL),
    ('31008', 'Ibrahim Lodhi',               'ilodhi.31008@khi.iba.edu.pk',  '0301-3000008', 'student', NULL),
    ('31009', 'Javeria Hussain',             'jhussain.31009@khi.iba.edu.pk','0301-3000009', 'student', NULL),
    ('31010', 'Kamran Ali',                  'kali.31010@khi.iba.edu.pk',    '0301-3000010', 'student', NULL),
    ('31011', 'Laiba Rehman',                'lrehman.31011@khi.iba.edu.pk', '0301-3000011', 'student', NULL),
    ('31012', 'Mustafa Iqbal',               'miqbal.31012@khi.iba.edu.pk',  '0301-3000012', 'student', NULL)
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
--    has fresh "tomorrow" data). Run this file BEFORE you add triggers
--    and procedures, or re-run it only on an empty database.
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
    (1,  2,  CURRENT_DATE + 1, 9,  'Database project meeting', 'saad.mirza@iba.edu.pk',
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
    (5, 3, 'late_release', 'Group stayed 10 minutes after the slot ended.', 'Verbal warning given');
