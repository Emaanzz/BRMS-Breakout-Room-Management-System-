// ============================================================
// Member 3 - Automatic Booking Status Management
// Waniya Jabeen
// ============================================================

import cron from 'node-cron';
import { query } from '../db.js';
import { processNotifications } from './notifications.js';

let isRunning = false;

export async function runAutomation() {

    // Prevent overlapping executions.
    if (isRunning) {
        return;
    }

    isRunning = true;

    try {

        await query('CALL sp_run_automation()');
        await processNotifications();

        console.log(
            '[Automation] Booking status check completed:',
            new Date().toLocaleString('en-PK', {
                timeZone: 'Asia/Karachi'
            })
        );

    } catch (error) {

        console.error(
            '[Automation] Failed:',
            error.message
        );

    } finally {

        isRunning = false;

    }
}

export function startAutomation() {

    cron.schedule(
        '* * * * *',
        runAutomation,
        {
            timezone: 'Asia/Karachi'
        }
    );

    console.log(
        '[Automation] Scheduler started - runs every minute.'
    );
}