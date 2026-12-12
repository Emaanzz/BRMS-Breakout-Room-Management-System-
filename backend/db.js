import pg from 'pg';
import dotenv from 'dotenv';
dotenv.config();

// Return DATE columns as plain 'YYYY-MM-DD' text, so JavaScript does not
// shift them by the time zone (a Karachi date would otherwise show as the
// previous day in JSON).
pg.types.setTypeParser(1082, (value) => value);

export const pool = new pg.Pool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
});

export const query = (text, params) => pool.query(text, params);
