// Member 3 (Waniya Jabeen): small helpers shared by the waitlist, check-in and report screens.
export const hhmm = (t) => String(t || '').slice(0, 5);

export const fullDate = (iso) => {
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
};

// A slot's start as a local Date (booking_date + start_time).
export const slotStart = (date, time) => {
  const [y, m, d] = String(date).slice(0, 10).split('-').map(Number);
  const [h, mi] = String(time).split(':').map(Number);
  return new Date(y, m - 1, d, h, mi);
};

export const clock = (dt) => dt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
