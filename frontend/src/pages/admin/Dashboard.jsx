import { useState } from 'react'
import { api, useFetch, hm, day } from './adminApi.js'
import { Dialog, Title } from './ui.jsx'

const iso = (d) => d.toLocaleDateString('en-CA')

export default function Dashboard() {
  const today = iso(new Date())
  const [date, setDate] = useState(today)
  const [msg, setMsg] = useState('')
  const [rejecting, setRejecting] = useState(null) // booking being rejected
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
      {(stats.error || pending.error) && <p className="err">{stats.error || pending.error}</p>}
      {msg && <p className={msg.startsWith('Error') ? 'err' : 'ok'}>{msg}</p>}

      {s && (
        <div className="stats">
          <div><b>{s.pending_requests}</b>Pending requests</div>
          <div><b>{s.todays_bookings}</b>Bookings today</div>
          <div><b>{s.active_rooms}</b>Active rooms</div>
          <div><b>{s.incidents_this_month}</b>Incidents this month</div>
        </div>
      )}

      <h2>Pending requests</h2>
      <table>
        <thead><tr><th>Room</th><th>Date</th><th>Slot</th><th>Requested by</th><th>Group</th><th>Purpose</th><th>Waiting</th><th></th></tr></thead>
        <tbody>
          {pending.data?.map((b) => (
            <tr key={b.booking_id}>
              <td>{b.room_label}</td><td>{day(b.booking_date)}</td>
              <td>{hm(b.start_time)}–{hm(b.end_time)}</td>
              <td>{b.requested_by_name}</td><td>{b.group_size}</td>
              <td>{b.purpose}</td><td>{b.waitlisted_groups}</td>
              <td className="acts">
                <button onClick={() => run(`/admin/bookings/${b.booking_id}/approve`, {})}>Approve</button>
                <button className="danger" onClick={() => { setReason(''); setRejecting(b) }}>Reject</button>
              </td>
            </tr>
          ))}
          {pending.data?.length === 0 && <tr><td colSpan="8" className="empty">No pending requests. New requests appear here.</td></tr>}
        </tbody>
      </table>

      <h2>Bookings by date</h2>
      <div className="datebar">
        <button className="ghost" onClick={() => shift(-1)}>‹ Previous day</button>
        <input type="date" aria-label="Choose a date" value={date}
          onChange={(e) => e.target.value && setDate(e.target.value)}
          onClick={(e) => e.currentTarget.showPicker?.()} />
        <button className="ghost" onClick={() => shift(1)}>Next day ›</button>
        <button className="ghost" disabled={date === today} onClick={() => setDate(today)}>Today</button>
        <span className="sub">{nice}</span>
      </div>
      <table>
        <thead><tr><th>Room</th><th>Slot</th><th>Requested by</th><th>Status</th><th>Checked in</th><th></th></tr></thead>
        <tbody>
          {list.data?.map((b) => (
            <tr key={b.booking_id}>
              <td>{b.room_label}</td><td>{hm(b.start_time)}–{hm(b.end_time)}</td>
              <td>{b.requested_by_name}</td><td><span className={'tag ' + b.status}>{b.status}</span></td>
              <td>{b.checked_in_count}/{b.group_size}</td>
              <td className="acts">
                {['APPROVED', 'CHECKED_IN'].includes(b.status) && (
                  <button onClick={() => run(`/admin/bookings/${b.booking_id}/checkin`, {})}>Check in group</button>
                )}
                {b.status === 'APPROVED' && (
                  <button className="danger" onClick={() => run(`/admin/bookings/${b.booking_id}/no-show`)}>Mark no-show</button>
                )}
              </td>
            </tr>
          ))}
          {list.data?.length === 0 && <tr><td colSpan="6" className="empty">No bookings on this date.</td></tr>}
        </tbody>
      </table>

      {rejecting && (
        <Dialog title="Reject booking" confirmLabel="Reject"  danger
          disabled={!reason.trim()} onConfirm={confirmReject} onCancel={() => setRejecting(null)}>
          <label className="dlg-label" htmlFor="why">Reason for rejection</label>
          <textarea id="why" rows="3" autoFocus value={reason} onChange={(e) => setReason(e.target.value)} />
        </Dialog>
      )}
    </>
  )
}