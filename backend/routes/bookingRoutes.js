// Member 1 routes: accounts, room availability, booking requests, My Bookings.
import { Router } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { query } from '../db.js';
import { authenticate, requireRole } from '../middleware/auth.js';

const router = Router();
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function makeToken(user) {
  return jwt.sign(
    { user_id: user.user_id, role: user.role, building_id: user.building_id },
    process.env.JWT_SECRET,
    { expiresIn: '8h' }
  );
}

// P0001 is what our SQL procedures and triggers raise when a business rule
// is broken, so its message is safe and useful to show to the user.
function sendError(res, err) {
  if (err.code === 'P0001') return res.status(400).json({ error: err.message });
  console.error(err);
  return res.status(500).json({ error: 'Something went wrong on the server.' });
}

// ---------------------------------------------------------------------
// POST /api/auth/register
// Role comes from the email: @khi.iba.edu.pk = student, @iba.edu.pk = faculty.
// SQL: INSERT INTO user_account (CREATE)
// ---------------------------------------------------------------------
router.post('/auth/register', async (req, res) => {
  try {
    const { erp, full_name, email, password, phone } = req.body;
    if (!erp || !full_name || !email || !password) {
      return res.status(400).json({ error: 'ERP, name, email and password are required.' });
    }
    if (String(password).length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }

    const lower = String(email).trim().toLowerCase();
    let role;
    if (lower.endsWith('@khi.iba.edu.pk')) role = 'student';
    else if (lower.endsWith('@iba.edu.pk')) role = 'faculty';
    else {
      return res.status(400).json({
        error: 'Please use your IBA email (@khi.iba.edu.pk for students, @iba.edu.pk for faculty).',
      });
    }

    const hash = await bcrypt.hash(String(password), 10);
    const r = await query(
      `INSERT INTO user_account (erp_or_staff_id, full_name, email, password_hash, phone, role)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING user_id, erp_or_staff_id, full_name, email, role, building_id`,
      [String(erp).trim(), String(full_name).trim(), lower, hash, phone || null, role]
    );
    const user = r.rows[0];
    res.status(201).json({ token: makeToken(user), user });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'An account with this email or ERP already exists.' });
    }
    if (err.code === '23514') {
      return res.status(400).json({ error: 'Please use a valid IBA email address.' });
    }
    sendError(res, err);
  }
});

// ---------------------------------------------------------------------
// POST /api/auth/login
// SQL: SELECT from user_account (READ)
// ---------------------------------------------------------------------
router.post('/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }
    const r = await query(
      `SELECT user_id, erp_or_staff_id, full_name, email, role, building_id, password_hash
         FROM user_account
        WHERE LOWER(email) = $1`, // LOWER: stored emails may contain capitals
      [String(email).trim().toLowerCase()]
    );
    const row = r.rows[0];
    const ok = row && (await bcrypt.compare(String(password), row.password_hash));
    if (!ok) return res.status(401).json({ error: 'Wrong email or password.' });

    delete row.password_hash;
    res.json({ token: makeToken(row), user: row });
  } catch (err) {
    sendError(res, err);
  }
});

// ---------------------------------------------------------------------
// GET /api/auth/me : who am I? (READ)
// ---------------------------------------------------------------------
router.get('/auth/me', authenticate, async (req, res) => {
  try {
    const r = await query(
      `SELECT user_id, erp_or_staff_id, full_name, email, role, building_id
         FROM user_account WHERE user_id = $1`,
      [req.user.user_id]
    );
    if (!r.rows[0]) return res.status(404).json({ error: 'User not found.' });
    res.json(r.rows[0]);
  } catch (err) {
    sendError(res, err);
  }
});

// ---------------------------------------------------------------------
// GET /api/buildings : for the building filter (READ)
// ---------------------------------------------------------------------
router.get('/buildings', authenticate, async (req, res) => {
  try {
    const r = await query(
      `SELECT building_id, name, requires_approval, min_group_size, grace_period_minutes
         FROM building ORDER BY name`
    );
    res.json(r.rows);
  } catch (err) {
    sendError(res, err);
  }
});

// ---------------------------------------------------------------------
// GET /api/rooms/availability?date=YYYY-MM-DD&building_id=1&has_lcd=true
// All filters are optional. Faculty do not see Library rooms (students only).
// SQL: SELECT from view v_room_availability (READ)
// ---------------------------------------------------------------------
router.get('/rooms/availability', authenticate, async (req, res) => {
  try {
    const { date, building_id, has_lcd } = req.query;
    if (date && !DATE_RE.test(date)) {
      return res.status(400).json({ error: 'Date must look like 2026-12-10.' });
    }
    const buildingId = building_id ? parseInt(building_id, 10) : null;
    if (building_id && Number.isNaN(buildingId)) {
      return res.status(400).json({ error: 'building_id must be a number.' });
    }

    const r = await query(
      `SELECT *
         FROM v_room_availability
        WHERE slot_date = COALESCE($1::date, CURRENT_DATE)
          AND ($2::int IS NULL OR building_id = $2)
          AND ($3::boolean IS NULL OR has_lcd = $3)
          AND NOT ($4 = 'faculty' AND building_name = 'Library')
        ORDER BY building_name, room_label, start_time`,
      [date || null, buildingId, has_lcd === 'true' ? true : null, req.user.role]
    );
    res.json(r.rows);
  } catch (err) {
    sendError(res, err);
  }
});

// ---------------------------------------------------------------------
// GET /api/users/lookup?erp=31002 : find a group member by ERP (READ)
// Returns only the basics, and never an admin account.
// ---------------------------------------------------------------------
router.get('/users/lookup', authenticate, async (req, res) => {
  try {
    const erp = String(req.query.erp || '').trim();
    if (!erp) return res.status(400).json({ error: 'ERP is required.' });
    const r = await query(
      `SELECT user_id, erp_or_staff_id, full_name, role
         FROM user_account
        WHERE erp_or_staff_id = $1 AND role <> 'admin'`,
      [erp]
    );
    if (!r.rows[0]) return res.status(404).json({ error: 'No registered user with that ERP.' });
    res.json(r.rows[0]);
  } catch (err) {
    sendError(res, err);
  }
});

// ---------------------------------------------------------------------
// POST /api/bookings : request a booking
// body: { room_id, slot_id, booking_date, purpose, supporting_faculty_email,
//         member_erps: ["31002", "31003"] }   (the requester is added automatically)
// SQL: CALL submit_booking(...) (CREATE)
// ---------------------------------------------------------------------
router.post('/bookings', authenticate, requireRole('student', 'faculty'), async (req, res) => {
  try {
    const { room_id, slot_id, booking_date, purpose, supporting_faculty_email, member_erps } = req.body;
    const roomId = parseInt(room_id, 10);
    const slotId = parseInt(slot_id, 10);
    if (Number.isNaN(roomId) || Number.isNaN(slotId) || !DATE_RE.test(String(booking_date))) {
      return res.status(400).json({ error: 'room_id, slot_id and booking_date (YYYY-MM-DD) are required.' });
    }

    // Turn the typed ERPs into user ids.
    let memberIds = [];
    const erps = Array.isArray(member_erps) ? member_erps.map((e) => String(e).trim()).filter(Boolean) : [];
    if (erps.length) {
      const m = await query(
        `SELECT user_id, erp_or_staff_id
           FROM user_account
          WHERE erp_or_staff_id = ANY($1::varchar[]) AND role <> 'admin'`,
        [erps]
      );
      const found = new Set(m.rows.map((x) => x.erp_or_staff_id));
      const missing = erps.filter((e) => !found.has(e));
      if (missing.length) {
        return res.status(400).json({ error: 'No registered user with ERP: ' + missing.join(', ') });
      }
      memberIds = m.rows.map((x) => x.user_id);
    }

    const r = await query(
      'CALL submit_booking($1, $2, $3, $4, $5, $6, $7, NULL, NULL)',
      [req.user.user_id, roomId, slotId, booking_date, purpose || null, supporting_faculty_email || null, memberIds]
    );
    res.status(201).json({ booking_id: r.rows[0].p_booking_id, status: r.rows[0].p_status });
  } catch (err) {
    sendError(res, err);
  }
});

// ---------------------------------------------------------------------
// GET /api/bookings/mine : bookings I am part of, newest first
// SQL: SELECT from view v_booking_details (READ)
// ---------------------------------------------------------------------
router.get('/bookings/mine', authenticate, async (req, res) => {
  try {
    const r = await query(
      `SELECT d.*,
              (SELECT json_agg(u.full_name ORDER BY u.full_name)
                 FROM booking_participant bp
                 JOIN user_account u ON u.user_id = bp.user_id
                WHERE bp.booking_id = d.booking_id) AS members
         FROM v_booking_details d
        WHERE d.booking_id IN (SELECT booking_id FROM booking_participant WHERE user_id = $1)
        ORDER BY d.booking_date DESC, d.start_time`,
      [req.user.user_id]
    );
    res.json(r.rows);
  } catch (err) {
    sendError(res, err);
  }
});

// ---------------------------------------------------------------------
// POST /api/bookings/:id/cancel : cancel my own booking
// SQL: CALL cancel_booking(...) (UPDATE)
// ---------------------------------------------------------------------
router.post('/bookings/:id/cancel', authenticate, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) return res.status(400).json({ error: 'Invalid booking id.' });
    await query('CALL cancel_booking($1, $2)', [id, req.user.user_id]);
    res.json({ ok: true });
  } catch (err) {
    sendError(res, err);
  }
});

export default router;
