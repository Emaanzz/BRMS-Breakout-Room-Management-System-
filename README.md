# Breakout Room Management System (BRMS)

An OLTP web application that digitises breakout room booking at the **IBA Main Campus** (Adamjee Building, Tabba Building and the Library). It replaces Google Sheets, email and paper with one PostgreSQL database that itself prevents double booking, enforces each building's rules, and automates QR check-in, no-shows and the waitlist.

CS 341 Database Systems, Fall 2026. Team: **Emaan Tariq** (31610), **Aleena Aqeel** (31635), **Waniya Jabeen** (31624).

## Tech stack

| Layer | Technology |
|---|---|
| Database | PostgreSQL 13 or newer (tested on 16 and 18): tables, constraints, a partial unique index, triggers, stored procedures, views |
| Backend | Node.js 20+ and Express, the `pg` driver with plain parameterised SQL (no ORM), JWT login with bcrypt, `node-cron` every minute, `nodemailer`, `qrcode` |
| Frontend | React with Vite and React Router, one shared design system (`frontend/src/theme.css`, Midnight and teal) |

## Project structure

```text
sql/
  schema.sql                     8 tables, keys, CHECK/UNIQUE constraints, partial unique index
  seed.sql                       sample data (3 buildings, 13 rooms, 18 slots, 17 users, 7 bookings)
  01_member1_booking.sql         Member 1: submit_booking, cancel_booking, 2 triggers, 2 views
  02_member2_admin.sql           Member 2: decide / admin-create procedures, same-building trigger, 2 views
  03_member3_waitlist_checkin.sql Member 3: waitlist, check-in, no-show, finish, report, email queue
  brms_full.sql                  all five files above joined in order (the submission script)
backend/
  server.js                      Express app, mounts the three route files, starts the scheduler
  db.js                          the one PostgreSQL connection pool
  middleware/auth.js             JWT check and role check
  routes/bookingRoutes.js        Member 1: auth, buildings, availability, bookings, cancel
  routes/adminRoutes.js          Member 2: approvals, check-in/no-show, blocks, incidents, rooms
  routes/checkinRoutes.js        Member 3: waitlist, QR check-in, QR images, monthly report
  services/automation.js         Member 3: runs sp_run_automation every minute
  services/notifications.js      Member 3: sends queued emails (prints them in test mode)
frontend/src/
  App.jsx, AuthContext.jsx, api.js, theme.css, index.css
  pages/booking/                 Member 1: Login, Register, Rooms (campus carousel), BuildingRooms, BookingForm, MyBookings
  pages/admin/                   Member 2: Dashboard (+ book for a department/society), Blocks, Incidents, Rooms
  pages/checkin/                 Member 3: Waitlist, JoinWaitlist, CheckIn, UsageReports, RoomQRCodes
tests/
  api_tests.mjs                  37 automated test cases against the running backend
  demo_live_slot.sql             testing/demo helper: a slot happening right now
  reset_db.ps1                   rebuilds the database on Windows
TESTING.md                       how to run the tests and the manual test checklist
```

## How to run

You need PostgreSQL, Node.js 20+ and two terminals.

**1. Database.** Create the database once, then run the five SQL files in order:

```bash
psql -U postgres -c "CREATE DATABASE brms_db;"
psql -U postgres -d brms_db -f sql/schema.sql
psql -U postgres -d brms_db -f sql/seed.sql
psql -U postgres -d brms_db -f sql/01_member1_booking.sql
psql -U postgres -d brms_db -f sql/02_member2_admin.sql
psql -U postgres -d brms_db -f sql/03_member3_waitlist_checkin.sql
```

(`sql/brms_full.sql` is the same five files in one; on Windows, `tests\reset_db.ps1` does all of it.) Running the files again resets every table to the sample data.

**2. Backend.**

```bash
cd backend
npm install
copy .env.example .env      # macOS/Linux: cp .env.example .env
```

Open `.env` and set `DB_PASSWORD` to your PostgreSQL password. Leave `DEV_USER_ID` empty and `EMAIL_MODE=test` (emails are printed in this terminal instead of being sent). Then `npm run dev`. You should see `BRMS backend running on port 5000` and `Scheduler started`.

**3. Frontend** (second terminal).

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173.

## Test accounts

Every account's password is **Test@1234**.

| Role | Email |
|---|---|
| Student (Emaan Tariq, 31610) | ET.31610@khi.iba.edu.pk |
| Student (Bareera Rehan, 30696) | BR.30696@khi.iba.edu.pk |
| Other students (31635, 31624, 31005 to 31012) | see `sql/seed.sql` (for example AI.31635@khi.iba.edu.pk) |
| Faculty | tas.fat@iba.edu.pk, abeeratariq@iba.edu.pk |
| Admin, Adamjee | rao.is@iba.edu.pk |
| Admin, Tabba | sm.ali@iba.edu.pk |
| Staff, Library | ramisha.nah@iba.edu.pk |

## Notes on the schema

The ERD has 8 entities. Member 3's script adds two supporting items: a `promoted_at` column on `booking` (when a waitlisted group was promoted, so it gets its own check-in window) and an `email_notification` table (a queue of outgoing status emails filled by a trigger). The minimum group size is checked inside `submit_booking` rather than a trigger, because the participants are inserted after the booking row.
