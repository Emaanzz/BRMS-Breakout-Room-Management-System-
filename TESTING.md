# Testing BRMS

Do the tests in this order: reset the database, run the automated tests, reset again, then go through the manual checklist in the browser. Every password is **Test@1234**.

## 1. Reset the database with the demo slot

All real slots end at 17:30, so check-in can only be tried while a slot is running. `tests/demo_live_slot.sql` adds an Adamjee "Demo slot" that started 5 minutes ago, with:

- an APPROVED booking in **Breakout Room 6** for Abdul Rehman (31008), Javeria (31009) and Kamran (31010)
- a WAITLISTED group behind it: Aliza (31011), Mustafa (31012) and Hira (31007)

On Windows, from the main project folder:

```powershell
powershell -ExecutionPolicy Bypass -File tests\reset_db.ps1 -Demo
```

Or by hand: run the five SQL files in order (see README), then `psql -U postgres -d brms_db -f tests/demo_live_slot.sql`.

## 2. Automated tests (37 cases)

With the backend running (`npm run dev` in `backend`), in another terminal from the main folder:

```bash
node tests/api_tests.mjs
```

Expected last line: `37 passed, 0 failed.` The script changes data, so reset the database (step 1) before running it again or before the manual checks.

| ID | What is checked | Rule |
|---|---|---|
| T01–T04 | Login, wrong password, non-IBA email refused, register a student | BR5 |
| T05 | Availability view | Use case |
| T06–T07 | Adamjee request is PENDING, Library request is APPROVED | BR10, BR11 |
| T08 | Group below the minimum refused | BR4 |
| T09 | Same room, date and slot refused (partial unique index) | BR7 |
| T10 | Second active booking on one day refused (trigger) | BR6 |
| T11 | More than 7 days ahead refused | Team rule |
| T12 | Blocked room refused (trigger) | BR8 |
| T13 | Out-of-service room refused | BR9 |
| T14 | Faculty cannot book the Library | BR3 |
| T15–T16 | My Bookings; cannot cancel someone else's booking | Use case |
| T17–T18 | Students blocked from admin pages; admin pending queue | Roles |
| T19–T21 | Reject needs a reason; approve; reject | BR10, BR12 |
| T22–T24 | Create a room block, booking it is refused, remove the block | BR8 |
| T25 | Admin books for a society (approved at once) | Use case |
| T26–T27 | Log an incident; add a room | BR19 |
| T28–T30 | Join the waitlist, queue position 1, leave | BR13 |
| T31 | QR image links to the check-in page | BR14 |
| T32–T34 | Wrong room code refused, non-member refused, member checks in | BR14 |
| T35 | Check-in expires the waiting group | BR15 |
| T36–T37 | Monthly usage report; students cannot open it | Reports |

## 3. Manual checklist in the browser

Reset with the demo slot first (step 1), keep both servers running, and open http://localhost:5173. Use a private/incognito window when you need to be logged in as two people at once.

**Student booking (Member 1)**

1. Log in as `ET.31610@khi.iba.edu.pk`. You see "Good evening, Emaan" and the campus carousel with no scrolling. The front building is sharp and the two behind are blurred.
2. Press the right arrow key twice and the left arrow once. The buildings rotate; wait 2 seconds and students walk past.
3. Click **View rooms** on Adamjee. The header shows room count, Admin approval, grace period and how many rooms are free.
4. Pick a day 3 days ahead, click a green room, click **Continue to booking**. Add ERPs `31635` and `31624`, submit. You see "Waiting for approval".
5. Open **My Bookings**: the request is PENDING with a Cancel button.
6. Go back to Rooms, open the Library and try to book with only one extra member. You see "Group is too small".
7. Log out, click **Register**, create `test.31777@khi.iba.edu.pk`. You land on the Rooms page as a student.

**Admin (Member 2)**

8. Log in as `rao.is@iba.edu.pk`. You land on the Adamjee dashboard with four numbers and the pending queue.
9. Click **Reject** on any request and try to confirm without a reason: the button stays disabled. Type a reason and reject.
10. **Approve** Emaan's request from step 4. Log back in as Emaan: My Bookings shows APPROVED with the admin note.
11. On the Dashboard, under "Book for a department or society", book a room for "CDC: interviews". It appears approved in "Bookings by date".
12. **Room blocks**: block Breakout Room 7 for tomorrow 08:00–12:00. As a student, that room shows amber (Blocked) for slots 1–3 tomorrow.
13. **Incidents**: log a noise incident on a booking, then add an action taken.
14. **Manage rooms**: add a room, edit it, mark it out of service. It turns grey on the student grid.

**Waitlist, check-in and reports (Member 3)**

15. As Emaan, open Rooms → Adamjee → tomorrow. Click a red (booked) room. The bottom bar says **Join the waitlist**. Join with two ERPs that have no booking tomorrow. **Waitlist** shows "1st in line"; try **Leave waitlist**.
16. As the Adamjee admin, open **QR codes**. Each room has a code. Copy Breakout Room 6's room code.
17. Log in as `arlodhi.31008@khi.iba.edu.pk` and open **Check in**. The Demo slot booking shows "Check-in window ... ". Paste the room code and press **Check in**. You see "Check-in successful", and the admin dashboard shows the booking as CHECKED IN.
   You can also open `http://localhost:5173/checkin/<room code>` directly; this is exactly what the printed QR opens.
18. Log in as `AA.31011@khi.iba.edu.pk` and open **Waitlist**: the Demo slot entry is now EXPIRED.
19. In the backend terminal, `[Email TEST]` lines appear within a minute for every status change.
20. As the admin, open **Usage reports**: totals, bars and the room table for this month. Try **Print**.

**No-show and promotion (Member 3, needs a fresh reset)**

21. Reset with the demo slot again (step 1). Do NOT check in.
22. Adamjee's grace period is 45 minutes, so instead of waiting, run the no-show check once with a 1-minute grace period, then put it back (one command, all three parts):
    ```bash
    psql -U postgres -d brms_db -c "UPDATE building SET grace_period_minutes = 1 WHERE building_id = 1;" -c "CALL sp_run_automation();" -c "UPDATE building SET grace_period_minutes = 45 WHERE building_id = 1;"
    ```
    It prints `Booking ... marked NO_SHOW` and `Waitlist booking ... promoted`. (Restoring 45 minutes matters: a promoted group gets its own grace period counted from the moment it was promoted.)
23. As the admin, today's Demo slot shows the first booking as **NO SHOW** and the waiting group's booking as **APPROVED**. The backend terminal prints `[Email TEST]` lines for both groups within a minute.
24. Log in as Aliza (`AA.31011@khi.iba.edu.pk`): **Waitlist** says "Promoted from the waitlist", and **Check in** lets her check in with Room 6's code.

Reset the database after testing so the demo video starts from clean sample data.
