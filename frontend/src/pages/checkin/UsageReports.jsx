// Member 3 (Waniya Jabeen): monthly usage report for the admin's building.
// Reads fn_monthly_usage_report(year, month) through GET /api/reports/monthly.
import { useEffect, useState } from 'react';
import { api } from '../../api.js';

const n = (v) => Number(v) || 0;

export default function UsageReports() {
  const [month, setMonth] = useState(new Date().toLocaleDateString('en-CA').slice(0, 7));
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const [y, m] = month.split('-').map(Number);
    if (!y || !m) return;
    setLoading(true);
    api.get('/reports/monthly?year=' + y + '&month=' + m)
      .then((d) => { setRows(d); setError(''); })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [month]);

  const sum = (k) => rows.reduce((a, r) => a + n(r[k]), 0);
  const expected = sum('expected_attendance');
  const actual = sum('actual_attendance');
  const rate = expected ? Math.round((1000 * actual) / expected) / 10 : 0;
  const maxReq = Math.max(1, ...rows.map((r) => n(r.total_requests)));
  const label = new Date(month + '-01T00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

  return (
    <div className="stack">
      <div className="row between">
        <div><div className="eyebrow">Monthly usage</div><h1 style={{ margin: 0 }}>Usage report, {label}</h1></div>
        <div className="row noprint">
          <input type="month" className="inp" style={{ width: 'auto' }} value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Report month" />
          <button className="btn" onClick={() => window.print()}>Print</button>
        </div>
      </div>
      {error && <div className="alert alert-err">{error}</div>}
      {loading && <p className="muted">Loading...</p>}
      {!loading && !error && (
        <>
          <div className="stats">
            <div className="stat"><b>{sum('total_requests')}</b><span>Requests</span></div>
            <div className="stat"><b>{sum('completed_bookings') + sum('checked_in_bookings')}</b><span>Used (checked in)</span></div>
            <div className="stat"><b>{sum('no_show_bookings')}</b><span>No-shows</span></div>
            <div className="stat"><b>{sum('cancelled_bookings')}</b><span>Cancelled</span></div>
            <div className="stat"><b>{rate}%</b><span>Attendance ({actual} of {expected})</span></div>
          </div>

          <div className="panel">
            <h2>Requests per room</h2>
            {rows.length === 0 && <div className="empty">No bookings in this month.</div>}
            {rows.map((r) => (
              <div className="barrow" key={r.room_id}>
                <span className="barlab">{r.room_label}</span>
                <span className="bar"><i style={{ width: (100 * n(r.total_requests)) / maxReq + '%' }} /></span>
                <span className="barval">{n(r.total_requests)}</span>
              </div>
            ))}
          </div>

          <div className="panel tablewrap">
            <h2>Room by room</h2>
            {rows.length === 0 ? <div className="empty">No bookings in this month.</div> : (
              <table className="table">
                <thead><tr>
                  <th>Room</th><th className="right">Requests</th><th className="right">Completed</th><th className="right">Checked in</th>
                  <th className="right">No-show</th><th className="right">Cancelled</th><th className="right">Waitlisted</th><th className="right">Expired</th>
                  <th className="right">Expected</th><th className="right">Actual</th><th className="right">Attendance</th>
                </tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.room_id}>
                      <td className="nowrap">{r.room_label}</td><td className="right">{n(r.total_requests)}</td><td className="right">{n(r.completed_bookings)}</td>
                      <td className="right">{n(r.checked_in_bookings)}</td><td className="right">{n(r.no_show_bookings)}</td><td className="right">{n(r.cancelled_bookings)}</td>
                      <td className="right">{n(r.waitlisted_bookings)}</td><td className="right">{n(r.expired_bookings)}</td>
                      <td className="right">{n(r.expected_attendance)}</td><td className="right">{n(r.actual_attendance)}</td>
                      <td className="right">{n(r.expected_attendance) ? n(r.attendance_rate) + '%' : '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="hint">Expected counts the listed group members; actual counts members who scanned in. Both cover checked-in, completed and no-show bookings.</p>
          </div>
        </>
      )}
    </div>
  );
}
