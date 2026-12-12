// ============================================================
// BRMS - Member 3: Waniya Jabeen
// Waitlist, QR Check-in and Monthly Usage Reports
// ============================================================

import { Router } from 'express';
import QRCode from 'qrcode';
import { query } from '../db.js';
import {
    authenticate,
    requireRole
} from '../middleware/auth.js';

const router = Router();

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function sendError(res, err) {
    if (err.code === 'P0001') {
        return res.status(400).json({
            error: err.message
        });
    }

    if (['22007', '22008', '22P02'].includes(err.code)) {
        return res.status(400).json({
            error: 'Invalid input.'
        });
    }

    console.error(err);

    return res.status(500).json({
        error: 'Something went wrong on the server.'
    });
}

function validId(value) {
    return Number.isSafeInteger(Number(value))
        && Number(value) > 0;
}


// ============================================================
// 1. JOIN WAITLIST
// POST /api/waitlist
// ============================================================

router.post(
    '/waitlist',
    authenticate,
    requireRole('student'),
    async (req, res) => {
        try {
            const {
                room_id,
                slot_id,
                booking_date,
                purpose,
                member_erps
            } = req.body;

            if (
                !validId(room_id) ||
                !validId(slot_id) ||
                !DATE_RE.test(String(booking_date))
            ) {
                return res.status(400).json({
                    error: 'Valid room, slot and date are required.'
                });
            }

            if (
                purpose != null &&
                (typeof purpose !== 'string' ||
                 purpose.length > 255)
            ) {
                return res.status(400).json({
                    error: 'Purpose must be at most 255 characters.'
                });
            }

            const erps = Array.isArray(member_erps)
                ? [...new Set(
                    member_erps
                        .map(e => String(e).trim())
                        .filter(Boolean)
                )]
                : [];

            let memberIds = [];

            if (erps.length > 0) {
                const members = await query(
                    `SELECT user_id, erp_or_staff_id
                     FROM user_account
                     WHERE erp_or_staff_id = ANY($1::varchar[])
                       AND role = 'student'`,
                    [erps]
                );

                const found = new Set(
                    members.rows.map(
                        m => m.erp_or_staff_id
                    )
                );

                const missing = erps.filter(
                    e => !found.has(e)
                );

                if (missing.length > 0) {
                    return res.status(400).json({
                        error:
                            'Invalid student ERP: ' +
                            missing.join(', ')
                    });
                }

                memberIds = members.rows.map(
                    m => m.user_id
                );
            }

            // Automatically include the requester.
            const participants = [
                ...new Set([
                    Number(req.user.user_id),
                    ...memberIds
                ])
            ];

            await query(
                `CALL sp_join_waitlist(
                    $1, $2, $3, $4, $5, $6
                )`,
                [
                    Number(room_id),
                    Number(slot_id),
                    booking_date,
                    req.user.user_id,
                    purpose || null,
                    participants
                ]
            );

            return res.status(201).json({
                ok: true,
                status: 'WAITLISTED',
                message: 'Successfully joined the waitlist.'
            });

        } catch (err) {
            return sendError(res, err);
        }
    }
);


// ============================================================
// 2. VIEW MY WAITLIST ENTRIES
// GET /api/waitlist/mine
// ============================================================

router.get(
    '/waitlist/mine',
    authenticate,
    async (req, res) => {
        try {
            const result = await query(
                `WITH queue AS (
                    SELECT
                        b.booking_id,
                        ROW_NUMBER() OVER (
                            PARTITION BY
                                b.room_id,
                                b.slot_id,
                                b.booking_date
                            ORDER BY
                                b.created_at,
                                b.booking_id
                        )::int AS queue_position
                    FROM booking b
                    WHERE b.status = 'WAITLISTED'
                )

                SELECT
                    b.booking_id,
                    b.booking_date::text AS booking_date,
                    b.status,
                    b.purpose,
                    b.decision_note,
                    b.promoted_at,
                    r.room_id,
                    r.room_label,
                    bu.name AS building_name,
                    s.slot_id,
                    s.slot_label,
                    s.start_time,
                    s.end_time,
                    q.queue_position,
                    b.requested_by

                FROM booking b

                JOIN booking_participant bp
                    ON bp.booking_id = b.booking_id

                JOIN room r
                    ON r.room_id = b.room_id

                JOIN building bu
                    ON bu.building_id = r.building_id

                JOIN time_slot s
                    ON s.slot_id = b.slot_id

                LEFT JOIN queue q
                    ON q.booking_id = b.booking_id

                WHERE bp.user_id = $1
                  AND (
                      b.status = 'WAITLISTED'
                      OR b.promoted_at IS NOT NULL
                      OR b.status = 'EXPIRED'
                  )

                ORDER BY
                    b.booking_date DESC,
                    s.start_time`,
                [req.user.user_id]
            );

            return res.json(result.rows);

        } catch (err) {
            return sendError(res, err);
        }
    }
);


// ============================================================
// 3. LEAVE WAITLIST
// POST /api/waitlist/:id/leave
// ============================================================

router.post(
    '/waitlist/:id/leave',
    authenticate,
    async (req, res) => {
        try {
            const id = Number(req.params.id);

            if (!validId(id)) {
                return res.status(400).json({
                    error: 'Invalid booking ID.'
                });
            }

            const result = await query(
                `UPDATE booking
                 SET status = 'CANCELLED',
                     decision_note = 'Requester left waitlist'
                 WHERE booking_id = $1
                   AND requested_by = $2
                   AND status = 'WAITLISTED'
                 RETURNING booking_id`,
                [id, req.user.user_id]
            );

            if (result.rowCount === 0) {
                return res.status(400).json({
                    error:
                        'Waitlist entry cannot be cancelled.'
                });
            }

            return res.json({
                ok: true,
                message: 'Successfully left the waitlist.'
            });

        } catch (err) {
            return sendError(res, err);
        }
    }
);


// ============================================================
// 4. VIEW MY CHECK-IN BOOKINGS
// GET /api/checkin/mine
// ============================================================

router.get(
    '/checkin/mine',
    authenticate,
    async (req, res) => {
        try {
            const result = await query(
                `SELECT
                    b.booking_id,
                    b.booking_date::text AS booking_date,
                    b.status,
                    b.purpose,
                    b.promoted_at,
                    r.room_label,
                    bu.name AS building_name,
                    bu.grace_period_minutes,
                    s.slot_label,
                    s.start_time,
                    s.end_time,
                    bp.checked_in_at

                FROM booking b

                JOIN booking_participant bp
                    ON bp.booking_id = b.booking_id

                JOIN room r
                    ON r.room_id = b.room_id

                JOIN building bu
                    ON bu.building_id = r.building_id

                JOIN time_slot s
                    ON s.slot_id = b.slot_id

                WHERE bp.user_id = $1
                  AND b.status IN (
                      'APPROVED',
                      'CHECKED_IN'
                  )

                ORDER BY
                    b.booking_date,
                    s.start_time`,
                [req.user.user_id]
            );

            return res.json(result.rows);

        } catch (err) {
            return sendError(res, err);
        }
    }
);


// ============================================================
// 5. QR CHECK-IN
// POST /api/checkin
// ============================================================

router.post(
    '/checkin',
    authenticate,
    requireRole('student', 'faculty'),
    async (req, res) => {
        try {
            const {
                booking_id,
                qr_token
            } = req.body;

            if (
                !validId(booking_id) ||
                typeof qr_token !== 'string' ||
                !qr_token.trim()
            ) {
                return res.status(400).json({
                    error:
                        'Booking ID and QR token are required.'
                });
            }

            await query(
                'CALL sp_check_in($1, $2, $3)',
                [
                    Number(booking_id),
                    req.user.user_id,
                    qr_token.trim()
                ]
            );

            return res.json({
                ok: true,
                message: 'Check-in successful.'
            });

        } catch (err) {
            return sendError(res, err);
        }
    }
);


// ============================================================
// 6. GENERATE ROOM QR CODE
// GET /api/rooms/:id/qr
// Building administrators only.
// ============================================================

router.get(
    '/rooms/:id/qr',
    authenticate,
    requireRole('admin'),
    async (req, res) => {
        try {
            const id = Number(req.params.id);

            if (!validId(id)) {
                return res.status(400).json({
                    error: 'Invalid room ID.'
                });
            }

            const result = await query(
                `SELECT
                    room_id,
                    room_label,
                    qr_token
                 FROM room
                 WHERE room_id = $1
                   AND building_id = $2`,
                [id, req.user.building_id]
            );

            if (result.rowCount === 0) {
                return res.status(404).json({
                    error:
                        'Room not found in your building.'
                });
            }

            const room = result.rows[0];

            // The QR holds a link to the check-in page, so a phone
            // camera opens it directly: <FRONTEND_URL>/checkin/<qr_token>
            const checkinUrl =
                (process.env.FRONTEND_URL || 'http://localhost:5173') +
                '/checkin/' + encodeURIComponent(room.qr_token);
            const qrImage = await QRCode.toDataURL(
                checkinUrl,
                {
                    width: 300,
                    margin: 2
                }
            );

            return res.json({
                room_id: room.room_id,
                room_label: room.room_label,
                qr_token: room.qr_token,
                checkin_url: checkinUrl,
                qr_image: qrImage
            });

        } catch (err) {
            return sendError(res, err);
        }
    }
);


// ============================================================
// 7. MONTHLY USAGE REPORT
// GET /api/reports/monthly?year=2026&month=12
// ============================================================

router.get(
    '/reports/monthly',
    authenticate,
    requireRole('admin'),
    async (req, res) => {
        try {
            const year = Number(req.query.year);
            const month = Number(req.query.month);

            if (
                !Number.isInteger(year) ||
                year < 2000 ||
                year > 2100 ||
                !Number.isInteger(month) ||
                month < 1 ||
                month > 12
            ) {
                return res.status(400).json({
                    error: 'Valid year and month are required.'
                });
            }

            const result = await query(
                `SELECT *
                 FROM fn_monthly_usage_report($1, $2)
                 WHERE building_id = $3`,
                [
                    year,
                    month,
                    req.user.building_id
                ]
            );

            return res.json(result.rows);

        } catch (err) {
            return sendError(res, err);
        }
    }
);

export default router;