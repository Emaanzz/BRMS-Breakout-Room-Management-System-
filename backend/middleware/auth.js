import jwt from 'jsonwebtoken';
import { query } from '../db.js';

export async function authenticate(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;

    if (token) {
      const p = jwt.verify(token, process.env.JWT_SECRET);
      req.user = { user_id: p.user_id, role: p.role, building_id: p.building_id };
      return next();
    }
    if (process.env.DEV_USER_ID) {
      const r = await query(
        'SELECT user_id, full_name, role, building_id FROM user_account WHERE user_id = $1',
        [process.env.DEV_USER_ID]
      );
      if (!r.rows[0]) return res.status(401).json({ error: 'DEV_USER_ID not found' });
      req.user = r.rows[0];
      return next();
    }
    res.status(401).json({ error: 'Not logged in' });
  } catch (e) {
    res.status(401).json({ error: 'Invalid token' });
  }
}

export const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user.role) ? next() : res.status(403).json({ error: 'Not allowed' });