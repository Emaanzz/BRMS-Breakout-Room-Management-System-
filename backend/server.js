import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
dotenv.config();

import { query } from './db.js';
import bookingRoutes from './routes/bookingRoutes.js';
import checkinRoutes from './routes/checkinRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import { startAutomation } from './services/automation.js';

const app = express();
app.use(cors());
app.use(express.json());

app.get('/api/health', async (req, res) => {
  const r = await query('SELECT COUNT(*)::int AS rooms FROM room');
  res.json({ ok: true, rooms: r.rows[0].rooms });
});

// Each member registers their own routes on one line
app.use('/api', bookingRoutes);   // Member 1
app.use('/api', adminRoutes);     // Member 2
app.use('/api', checkinRoutes);   // Member 3

app.listen(process.env.PORT || 5000, () => {

    console.log(
        'BRMS backend running on port ' +
        (process.env.PORT || 5000)
    );

    startAutomation();

});