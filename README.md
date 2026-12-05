# Breakout Room Management System (BRMS)

An Online Transaction Processing (OLTP) web application built to digitize and automate breakout room scheduling across **IBA Main Campus** (Adamjee Building, Tabba Building, and the Library). It replaces manual Google Sheets and email workflows with a single PostgreSQL database that prevents double bookings, enforces building-specific rules, and automates check-ins and waitlists.

## Tech Stack

* **Database:** PostgreSQL (3NF normalized schema, constraints, views, triggers, and stored procedures)
* **Backend:** Node.js & Express (REST API executing parameterized SQL queries + background scheduler)
* **Frontend:** React (Role-based interfaces for Students, Faculty, and Admins)

## How the System Works (Architecture)

* **Frontend (React — User Interface):** The screens students, faculty, and admins interact with to search rooms, submit bookings, scan QR codes, and manage requests.
* **Backend (Node.js/Express — API & Automation):** Receives requests from the frontend, enforces authentication, runs a 1-minute background timer for no-shows/slot completions, sends email alerts, and communicates with PostgreSQL.
* **Database (PostgreSQL — Storage & Business Logic):**
  * **Tables (8 Entities):** Stores structured data (`building`, `room`, `time_slot`, `user_account`, `booking`, `booking_participant`, `room_block`, `incident`).
  * **Views:** Pre-built read queries powering live room availability grids and monthly usage reports.
  * **Stored Procedures:** Reusable database transactions for creating bookings, joining waitlists, processing QR check-ins, and promoting waitlisted groups.
  * **Triggers:** Automated database rules that block double bookings, validate group sizes, auto-approve Library rooms, and expire waitlists when a group checks in.


## Key Features

* **Role-Based Access:** Separate workflows for **Students**, **Faculty** (Adamjee/Tabba access & request endorsement), and **Admins / Library Staff**.
* **Building-Specific Policies:** Auto-approval with shorter grace periods for Library collaborative rooms; manual admin approval with custom decision notes for Adamjee and Tabba rooms.
* **Zero Double Bookings:** Enforced directly at the database level using partial unique indexes and triggers.
* **QR Code Check-In & Automated Waitlist:** Scanning the room QR code checks the group in and expires competing waitlist entries; if a group misses the grace period, a scheduled procedure marks a `NO_SHOW` and automatically promotes the next group in line.
* **Admin Controls & Analytics:** Room blocking (classes, maintenance, Ramadan hours), incident logging, and monthly usage vs. actual attendance reports.


## Project Structure

```text
CS341-BRMS-Project/
├── sql/
│   ├── 00_schema_and_seed.sql      # 8 base tables, constraints & sample IBA data
│   ├── 01_member1_booking.sql      # Availability view, booking triggers & procedures
│   ├── 02_member2_checkin.sql      # QR check-in, waitlist expiration & no-show automation
│   └── 03_member3_admin.sql        # Admin queue/report views & management procedures
├── backend/
│   ├── routes/
│   │   ├── bookingRoutes.js        # Room search, booking & waitlist endpoints
│   │   ├── checkinRoutes.js        # My bookings & QR check-in endpoints
│   │   └── adminRoutes.js          # Approvals, blocks, incidents & reports endpoints
│   ├── server.js                   # Express server & 1-minute cron scheduler
│   └── .env.example                # Environment variable template
├── frontend/
│   └── src/pages/
│       ├── booking/                # Login, Room Availability & Booking screens
│       ├── checkin/                # My Bookings & QR Check-In screens
│       └── admin/                  # Admin Requests, Blocks, Incidents & Reports screens
└── docs/                           # Wireframes, user flow diagram & project report
```


## Local Setup & Running the App

### 1. Database Setup (PostgreSQL)
1. Create a new PostgreSQL database named `brms_db`.
2. Run the SQL scripts in order inside `psql` or pgAdmin:
   ```bash
   psql -U postgres -d brms_db -f sql/00_schema_and_seed.sql
   psql -U postgres -d brms_db -f sql/01_member1_booking.sql
   psql -U postgres -d brms_db -f sql/02_member2_checkin.sql
   psql -U postgres -d brms_db -f sql/03_member3_admin.sql
   ```

### 2. Backend Setup
```bash
cd backend
npm install
cp .env.example .env   # Add your PostgreSQL credentials and email settings
npm start
```

### 3. Frontend Setup
```bash
cd frontend
npm install
npm run dev
```

---

## Team Members (CS 341 — Database Systems, IBA)

* **Emaan Tariq** (31610)
* **Aleena Aqeel** (31635)
* **Waniya Jabeen** (31624)
