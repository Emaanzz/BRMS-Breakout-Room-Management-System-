// ============================================================
// Member 3 - Email Notification Service
// Waniya Jabeen
// ============================================================

import nodemailer from 'nodemailer';
import { pool } from '../db.js';

const testMode = process.env.EMAIL_MODE !== 'live';

const transporter = testMode
    ? nodemailer.createTransport({
        jsonTransport: true
    })
    : nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT || 587),
        secure: Number(process.env.SMTP_PORT) === 465,
        auth: {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS
        }
    });

let isSending = false;

export async function processNotifications() {

    if (isSending) return;

    isSending = true;

    let client;

    try {

        client = await pool.connect();

        await client.query('BEGIN');

        const result = await client.query(`
            SELECT *
            FROM email_notification
            WHERE sent_at IS NULL
            ORDER BY notification_id
            LIMIT 20
            FOR UPDATE SKIP LOCKED
        `);

        for (const notification of result.rows) {

            try {

                await transporter.sendMail({
                    from: process.env.SMTP_FROM
                        || 'BRMS <brms@example.com>',
                    to: notification.recipient_email,
                    subject: notification.subject,
                    text: notification.message
                });

                await client.query(
                    `UPDATE email_notification
                     SET sent_at = NOW()
                     WHERE notification_id = $1`,
                    [notification.notification_id]
                );

                console.log(
                    testMode
                        ? '[Email TEST] Simulated notification:'
                        : '[Email] Notification sent:',
                    notification.notification_id,
                    notification.subject
                );

            } catch (error) {

                console.error(
                    '[Email] Notification failed:',
                    error.message
                );

            }
        }

        await client.query('COMMIT');

    } catch (error) {

        if (client) {
            await client.query('ROLLBACK');
        }

        console.error(
            '[Email] Processing failed:',
            error.message
        );

    } finally {

        if (client) client.release();

        isSending = false;

    }
}