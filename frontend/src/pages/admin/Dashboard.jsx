import { useState } from 'react'
import { api, useFetch, hm, day } from './adminApi.js'
import { Alert, Dialog, Title } from './ui.jsx'
import BookForGroup from './BookForGroup.jsx'

const iso = (d) => d.toLocaleDateString('en-CA')

export default function Dashboard() {
  const today = iso(new Date())
  const [date, setDate] = useState(today)
  const [msg, setMsg] = useState('')
  const [rejecting, setRejecting] = useState(null)
  const [reason, setReason] = useState('')
  const stats = useFetch('/admin/dashboard')
  const pending = useFetch('/admin/pending')
  const list = useFetch('/admin/bookings?date=' + date)

  const refresh = () => { stats.reload(); pending.reload(); list.reload() }
  async function run(path, body) {
    try { setMsg((await api(path, 'POST', body)).message) } catch (e) { setMsg('Error: ' + e.message) }
    refresh()
  }
  async function confirmReject() {
    const id = rejecting.booking_id
    setRejecting(null)
    await run(`/admin/bookings/${id}/reject`, { note: reason.trim() })
    setReason('')
  }
  const shift = (n) => {
    const d = new Date(date + 'T00:00')
    d.setDate(d.getDate() + n)
    setDate(iso(d))
  }
  const nice = new Date(date + 'T00:00').toLocaleDateString('en-GB',
    { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

  const s = stats.data
  return (
    <>
      <Title>Dashboard</Title>
      <Alert msg={stats.error || pending.error} />
      <Alert msg={msg} />

      {s && (
        <div className="stats">
          <div className="stat"><b>{s.pending_requests}</b><span>Pending requests</span></div>
          <div className="stat"><b>{s.todays_bookings}</b><span>Bookings today</span></div>
          <div className="stat"><b>{s.active_rooms}</b><span>Active rooms</span></div>
          <div className="stat"><b>{s.incidents_this_month}</b><span>Incidents this month</span></div>
        </div>
      )}

      <h2 className="adm-sec">Pending requests</h2>
      <div className="panel">
        {pending.data?.length === 0 && <div className="empty">No pending requests. New requests appear here.</div>}
        {pending.data?.length > 0 && (
          <div className="tablewrap"><table className="table">
            <thead><tr><th>Room</th><th>Date</th><th>Slot</th><th>Requested by</th><th>Group</th><th>Purpose</th><th>Waiting</th><th></th></tr></thead>
            <tbody>
              {pending.data.map((b) => (
                <tr key={b.booking_id}>
                  <td>{b.room_label}</td><td className="nowrap">{day(b.booking_date)}</td>
                  <td className="nowrap">{hm(b.start_time)}–{hm(b.end_time)}</td>
                  <td>{b.requested_by_name}</td><td>{b.group_size}</td>
                  <td>{b.purpose}</td><td>{b.waitlisted_groups}</td>
                  <td className="right nowrap">
                    <button className="btn btn-sm btn-primary" onClick={() => run(`/admin/bookings/${b.booking_id}/approve`, {})}>Approve</button>{' '}
                    <button className="btn btn-sm btn-danger" onClick={() => { setReason(''); setRejecting(b) }}>Reject</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>

      <h2 className="adm-sec">Bookings by date</h2>
      <div className="row" style={{ marginBottom: 12 }}>
        <button className="btn btn-sm" onClick={() => shift(-1)}>‹ Previous day</button>
        <input className="inp auto" type="date" aria-label="Choose a date" value={date}
          onChange={(e) => e.target.value && setDate(e.target.value)}
          onClick={(e) => e.currentTarget.showPicker?.()} />
        <button className="btn btn-sm" onClick={() => shift(1)}>Next day ›</button>
        <button className="btn btn-sm" disabled={date === today} onClick={() => setDate(today)}>Today</button>
        <span className="muted small">{nice}</span>
      </div>
      <div className="panel">
        {list.data?.length === 0 && <div className="empty">No bookings on this date.</div>}
        {list.data?.length > 0 && (
          <div className="tablewrap"><table className="table">
            <thead><tr><th>Room</th><th>Slot</th><th>Requested by</th><th>Status</th><th>Checked in</th><th></th></tr></thead>
            <tbody>
              {list.data.map((b) => (
                <tr key={b.booking_id}>
                  <td>{b.room_label}</td><td className="nowrap">{hm(b.start_time)}–{hm(b.end_time)}</td>
                  <td>{b.requested_by_name}</td>
                  <td><span className={'st st-' + b.status}>{b.status.replace('_', ' ')}</span></td>
                  <td>{b.checked_in_count}/{b.group_size}</td>
                  <td className="right nowrap">
                    {['APPROVED', 'CHECKED_IN'].includes(b.status) && (
                      <button className="btn btn-sm" onClick={() => run(`/admin/bookings/${b.booking_id}/checkin`, {})}>Check in group</button>
                    )}{' '}
                    {b.status === 'APPROVED' && (
                      <button className="btn btn-sm btn-danger" onClick={() => run(`/admin/bookings/${b.booking_id}/no-show`)}>Mark no-show</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>

      <BookForGroup onDone={refresh} />

      {rejecting && (
        <Dialog title="Reject booking" confirmLabel="Reject" danger
          disabled={!reason.trim()} onConfirm={confirmReject} onCancel={() => setRejecting(null)}>
          <div className="field">
            <label className="lbl" htmlFor="why">Reason for rejection</label>
            <textarea id="why" className="inp" rows="3" autoFocus value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
        </Dialog>
      )}
    </>
  )
}