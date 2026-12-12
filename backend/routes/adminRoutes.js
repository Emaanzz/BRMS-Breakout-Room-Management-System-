import { Router } from 'express';
import { query } from '../db.js';
import { authenticate, requireRole } from '../middleware/auth.js';

const router = Router();

// Every /api/admin/... route needs a logged-in admin.
router.use('/admin', authenticate, requireRole('admin'), async (req, res, next) => {
  try {
    // re-read the admin from the database so we always have their building
    const r = await query(
      'SELECT user_id, full_name, role, building_id FROM user_account WHERE user_id = $1',
      [req.user.user_id]
    );
    if (!r.rows[0]) return res.status(401).json({ error: 'User not found' });
    req.admin = r.rows[0];
    next();
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------
function sendError(res, err) {
  // P0001 = RAISE EXCEPTION from our procedures/triggers: message is user-friendly
  if (err.code === 'P0001') return res.status(400).json({ error: err.message });
  if (err.code === '23505') return res.status(409).json({ error: 'That already exists (duplicate)' });
  if (err.code === '23503') return res.status(409).json({ error: 'That record is in use or does not exist' });
  if (err.code === '23514') return res.status(400).json({ error: 'A value is not allowed (check the fields)' });
  if (err.code === '22P02' || err.code === '22007' || err.code === '22008') {
    return res.status(400).json({ error: 'A value has the wrong format' });
  }
  console.error(err);
  return res.status(500).json({ error: 'Server error' });
}

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    sendError(res, err);
  }
};

// ---------------------------------------------------------------------
// DASHBOARD  GET /api/admin/dashboard
// ---------------------------------------------------------------------
router.get('/admin/dashboard', handle(async (req, res) => {
  const b = req.admin.building_id;
  const r = await query(
    `SELECT
       (SELECT COUNT(*) FROM v_pending_requests WHERE building_id = $1)::int AS pending_requests,
       (SELECT COUNT(*) FROM booking bk JOIN room r ON r.room_id = bk.room_id
         WHERE r.building_id = $1 AND bk.booking_date = CURRENT_DATE
           AND bk.status IN ('APPROVED','CHECKED_IN'))::int AS todays_bookings,
       (SELECT COUNT(*) FROM room WHERE building_id = $1 AND status = 'active')::int AS active_rooms,
       (SELECT COUNT(*) FROM v_incident_list WHERE building_id = $1
         AND created_at >= date_trunc('month', now()))::int AS incidents_this_month`,
    [b]
  );
  res.json(r.rows[0]);
}));

// ---------------------------------------------------------------------
// PENDING REQUESTS + APPROVE / REJECT
// ---------------------------------------------------------------------
router.get('/admin/pending', handle(async (req, res) => {
  const r = await query(
    'SELECT * FROM v_pending_requests WHERE building_id = $1',
    [req.admin.building_id]
  );
  res.json(r.rows);
}));

async function decide(req, res, decision) {
  const note = req.body?.note ?? null;
  await query('CALL sp_decide_booking($1::int, $2::int, $3::varchar, $4::varchar)',
    [Number(req.params.id), req.admin.user_id, decision, note]);
  res.json({ message: `Booking ${decision.toLowerCase()}` });
}

router.post('/admin/bookings/:id/approve', handle((req, res) => decide(req, res, 'APPROVED')));
router.post('/admin/bookings/:id/reject',  handle((req, res) => decide(req, res, 'REJECTED')));

// ---------------------------------------------------------------------
// ADMIN CREATES A BOOKING (departments / societies)
// body: { room_id, slot_id, booking_date, requested_by?, purpose, participant_ids? }
// ---------------------------------------------------------------------
router.post('/admin/bookings', handle(async (req, res) => {
  const { room_id, slot_id, booking_date, requested_by, purpose, participant_ids } = req.body;
  const r = await query(
    `CALL sp_admin_create_booking($1::int, $2::int, $3::int, $4::date, $5::int,
                                  $6::varchar, $7::int[], NULL::int)`,
    [req.admin.user_id, room_id, slot_id, booking_date,
     requested_by || req.admin.user_id, purpose || null, participant_ids || []]
  );
  res.status(201).json({ message: 'Booking created', booking_id: r.rows[0].p_booking_id });
}));

// ---------------------------------------------------------------------
// BOOKINGS FOR A DATE (check-in / no-show screen)   GET /api/admin/bookings?date=2026-12-09
// ---------------------------------------------------------------------
router.get('/admin/bookings', handle(async (req, res) => {
  const date = req.query.date || null;
  const r = await query(
    `SELECT b.booking_id, b.status, b.booking_date, r.room_label,
            ts.slot_label, ts.start_time, ts.end_time,
            u.full_name AS requested_by_name, b.purpose,
            (SELECT COUNT(*) FROM booking_participant bp
              WHERE bp.booking_id = b.booking_id)::int AS group_size,
            (SELECT COUNT(*) FROM booking_participant bp
              WHERE bp.booking_id = b.booking_id AND bp.checked_in_at IS NOT NULL)::int AS checked_in_count
     FROM booking b
     JOIN room r         ON r.room_id  = b.room_id
     JOIN time_slot ts   ON ts.slot_id = b.slot_id
     JOIN user_account u ON u.user_id  = b.requested_by
     WHERE r.building_id = $1
       AND b.booking_date = COALESCE($2::date, CURRENT_DATE)
     ORDER BY ts.start_time, r.room_label`,
    [req.admin.building_id, date]
  );
  res.json(r.rows);
}));

router.get('/admin/bookings/:id/participants', handle(async (req, res) => {
  const r = await query(
    `SELECT u.user_id, u.full_name, u.erp_or_staff_id, bp.checked_in_at
     FROM booking_participant bp
     JOIN user_account u ON u.user_id = bp.user_id
     JOIN booking b      ON b.booking_id = bp.booking_id
     JOIN room r         ON r.room_id = b.room_id
     WHERE bp.booking_id = $1 AND r.building_id = $2
     ORDER BY u.full_name`,
    [Number(req.params.id), req.admin.building_id]
  );
  res.json(r.rows);
}));

// ---------------------------------------------------------------------
// MANUAL CHECK-IN   POST /api/admin/bookings/:id/checkin   body: { user_ids?: [..] }
// No user_ids = check in the whole group. One statement, so it is all-or-nothing.
// ---------------------------------------------------------------------
router.post('/admin/bookings/:id/checkin', handle(async (req, res) => {
  const userIds = req.body?.user_ids?.length ? req.body.user_ids : null;
  const r = await query(
    `WITH b AS (
        SELECT bk.booking_id
        FROM booking bk JOIN room r ON r.room_id = bk.room_id
        WHERE bk.booking_id = $1 AND r.building_id = $2
          AND bk.status IN ('APPROVED','CHECKED_IN')
     ),
     p AS (
        UPDATE booking_participant
        SET checked_in_at = COALESCE(checked_in_at, now())
        WHERE booking_id IN (SELECT booking_id FROM b)
          AND ($3::int[] IS NULL OR user_id = ANY($3::int[]))
        RETURNING user_id
     ),
     s AS (
        UPDATE booking SET status = 'CHECKED_IN'
        WHERE booking_id IN (SELECT booking_id FROM b) AND status = 'APPROVED'
        RETURNING booking_id
     )
     SELECT (SELECT COUNT(*) FROM b)::int AS found,
            (SELECT COUNT(*) FROM p)::int AS checked_in`,
    [Number(req.params.id), req.admin.building_id, userIds]
  );
  if (r.rows[0].found === 0) {
    return res.status(400).json({ error: 'Only APPROVED bookings in your building can be checked in' });
  }
  res.json({ message: 'Checked in', participants_checked_in: r.rows[0].checked_in });
}));

// ---------------------------------------------------------------------
// MARK NO-SHOW   POST /api/admin/bookings/:id/no-show
// ---------------------------------------------------------------------
router.post('/admin/bookings/:id/no-show', handle(async (req, res) => {
  const r = await query(
    `UPDATE booking SET status = 'NO_SHOW'
     WHERE booking_id = $1 AND status = 'APPROVED'
       AND room_id IN (SELECT room_id FROM room WHERE building_id = $2)
     RETURNING booking_id`,
    [Number(req.params.id), req.admin.building_id]
  );
  if (r.rowCount === 0) {
    return res.status(400).json({ error: 'Only APPROVED bookings in your building can be marked no-show' });
  }
  res.json({ message: 'Marked as no-show' });
}));

// ---------------------------------------------------------------------
// ROOM BLOCKS
// ---------------------------------------------------------------------
router.get('/admin/blocks', handle(async (req, res) => {
  const r = await query(
    `SELECT rb.block_id, rb.room_id, r.room_label, rb.start_time, rb.end_time,
            rb.block_type, rb.reason
     FROM room_block rb JOIN room r ON r.room_id = rb.room_id
     WHERE r.building_id = $1
     ORDER BY rb.start_time DESC`,
    [req.admin.building_id]
  );
  res.json(r.rows);
}));

// body: { room_id, start_time, end_time, block_type, reason }
router.post('/admin/blocks', handle(async (req, res) => {
  const { room_id, start_time, end_time, block_type, reason } = req.body;
  const r = await query(
    `INSERT INTO room_block (room_id, start_time, end_time, block_type, reason, created_by)
     SELECT r.room_id, $2::timestamptz, $3::timestamptz, $4::varchar, $5::varchar, $6::int
     FROM room r
     WHERE r.room_id = $1::int AND r.building_id = $7::int
     RETURNING *`,
    [room_id, start_time, end_time, block_type, reason || null,
     req.admin.user_id, req.admin.building_id]
  );
  if (r.rowCount === 0) return res.status(400).json({ error: 'Room not found in your building' });

  // tell the admin about bookings that now overlap the block
  const clash = await query(
    `SELECT b.booking_id, b.booking_date, ts.slot_label, b.status
     FROM booking b JOIN time_slot ts ON ts.slot_id = b.slot_id
     WHERE b.room_id = $1::int
       AND b.status IN ('PENDING','APPROVED','CHECKED_IN')
       AND (b.booking_date + ts.start_time) < $3::timestamptz
       AND (b.booking_date + ts.end_time)   > $2::timestamptz`,
    [room_id, start_time, end_time]
  );
  res.status(201).json({ block: r.rows[0], conflicting_bookings: clash.rows });
}));

router.delete('/admin/blocks/:id', handle(async (req, res) => {
  const r = await query(
    `DELETE FROM room_block
     WHERE block_id = $1
       AND room_id IN (SELECT room_id FROM room WHERE building_id = $2)
     RETURNING block_id`,
    [Number(req.params.id), req.admin.building_id]
  );
  if (r.rowCount === 0) return res.status(404).json({ error: 'Block not found' });
  res.json({ message: 'Block removed' });
}));

// ---------------------------------------------------------------------
// INCIDENTS
// ---------------------------------------------------------------------
router.get('/admin/incidents', handle(async (req, res) => {
  const r = await query('SELECT * FROM v_incident_list WHERE building_id = $1',
    [req.admin.building_id]);
  res.json(r.rows);
}));

// body: { booking_id, incident_type, description, action_taken }
router.post('/admin/incidents', handle(async (req, res) => {
  const { booking_id, incident_type, description, action_taken } = req.body;
  const r = await query(
    `INSERT INTO incident (booking_id, reported_by, incident_type, description, action_taken)
     SELECT b.booking_id, $2::int, $3::varchar, $4::varchar, $5::varchar
     FROM booking b JOIN room r ON r.room_id = b.room_id
     WHERE b.booking_id = $1::int AND r.building_id = $6::int
     RETURNING *`,
    [booking_id, req.admin.user_id, incident_type, description || null,
     action_taken || null, req.admin.building_id]
  );
  if (r.rowCount === 0) return res.status(400).json({ error: 'Booking not found in your building' });
  res.status(201).json(r.rows[0]);
}));

// body: { description?, action_taken? }  (staff decide the action; fines are never automatic)
router.put('/admin/incidents/:id', handle(async (req, res) => {
  const { description, action_taken } = req.body;
  const r = await query(
    `UPDATE incident i
     SET description  = COALESCE($2::varchar, i.description),
         action_taken = COALESCE($3::varchar, i.action_taken)
     FROM booking b JOIN room r ON r.room_id = b.room_id
     WHERE i.incident_id = $1 AND b.booking_id = i.booking_id AND r.building_id = $4
     RETURNING i.*`,
    [Number(req.params.id), description ?? null, action_taken ?? null, req.admin.building_id]
  );
  if (r.rowCount === 0) return res.status(404).json({ error: 'Incident not found' });
  res.json(r.rows[0]);
}));

// ---------------------------------------------------------------------
// MANAGE ROOMS
// ---------------------------------------------------------------------
router.get('/admin/rooms', handle(async (req, res) => {
  const r = await query(
    `SELECT room_id, room_label, capacity, has_lcd, status, qr_token
     FROM room WHERE building_id = $1 ORDER BY room_id`,
    [req.admin.building_id]
  );
  res.json(r.rows);
}));

// body: { room_label, capacity, has_lcd }
router.post('/admin/rooms', handle(async (req, res) => {
  const { room_label, capacity, has_lcd } = req.body;
  const r = await query(
    `INSERT INTO room (building_id, room_label, capacity, has_lcd)
     VALUES ($1, $2, $3, COALESCE($4::boolean, FALSE))
     RETURNING room_id, room_label, capacity, has_lcd, status`,
    [req.admin.building_id, room_label, capacity, has_lcd ?? null]
  );
  res.status(201).json(r.rows[0]);
}));

// body: any of { room_label, capacity, has_lcd, status }
router.put('/admin/rooms/:id', handle(async (req, res) => {
  const { room_label, capacity, has_lcd, status } = req.body;
  const r = await query(
    `UPDATE room
     SET room_label = COALESCE($2::varchar, room_label),
         capacity   = COALESCE($3::int, capacity),
         has_lcd    = COALESCE($4::boolean, has_lcd),
         status     = COALESCE($5::varchar, status)
     WHERE room_id = $1 AND building_id = $6
     RETURNING room_id, room_label, capacity, has_lcd, status`,
    [Number(req.params.id), room_label ?? null, capacity ?? null,
     has_lcd ?? null, status ?? null, req.admin.building_id]
  );
  if (r.rowCount === 0) return res.status(404).json({ error: 'Room not found' });
  res.json(r.rows[0]);
}));

// Only works if the room was never booked; otherwise mark it out_of_service instead.
router.delete('/admin/rooms/:id', handle(async (req, res) => {
  const r = await query(
    'DELETE FROM room WHERE room_id = $1 AND building_id = $2 RETURNING room_id',
    [Number(req.params.id), req.admin.building_id]
  );
  if (r.rowCount === 0) return res.status(404).json({ error: 'Room not found' });
  res.json({ message: 'Room deleted' });
}));

// ---------------------------------------------------------------------
// LOOKUPS for the forms
// ---------------------------------------------------------------------
router.get('/admin/slots', handle(async (req, res) => {
  const r = await query(
    `SELECT slot_id, slot_label, start_time, end_time
     FROM time_slot WHERE building_id = $1 ORDER BY start_time`,
    [req.admin.building_id]
  );
  res.json(r.rows);
}));

// GET /api/admin/users?search=ayesha   (find a requester or participants)
router.get('/admin/users', handle(async (req, res) => {
  const search = `%${req.query.search || ''}%`;
  const r = await query(
    `SELECT user_id, full_name, erp_or_staff_id, role
     FROM user_account
     WHERE role IN ('student','faculty')
       AND (full_name ILIKE $1 OR erp_or_staff_id ILIKE $1)
     ORDER BY full_name LIMIT 20`,
    [search]
  );
  res.json(r.rows);
}));


// WHO AM I   GET /api/admin/me   (name + building shown in the header)

router.get('/admin/me', handle(async (req, res) => {
  const r = await query(
    `SELECT u.user_id, u.full_name, b.building_id, b.name AS building_name
     FROM user_account u JOIN building b ON b.building_id = u.building_id
     WHERE u.user_id = $1`,
    [req.admin.user_id]
  );
  res.json(r.rows[0]);
}));

export default router;
