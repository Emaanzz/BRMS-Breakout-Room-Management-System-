import { useState } from 'react'
import { api, useFetch, fmt } from './adminApi.js'
import { Dialog, Title } from './ui.jsx'

const empty = { room_id: '', start_time: '', end_time: '', block_type: 'maintenance', reason: '' }

export default function Blocks() {
  const blocks = useFetch('/admin/blocks')
  const rooms = useFetch('/admin/rooms')
  const [f, setF] = useState(empty)
  const [msg, setMsg] = useState('')
  const [removing, setRemoving] = useState(null)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const outOfService = rooms.data?.filter((r) => r.status !== 'active') || []
  async function putBack(r) {
    try { await api('/admin/rooms/' + r.room_id, 'PUT', { status: 'active' }); setMsg(`${r.room_label} is back in service.`) } catch (er) { setMsg('Error: ' + er.message) }
    rooms.reload()
  }

  async function add(e) {
    e.preventDefault()
    try {
      const r = await api('/admin/blocks', 'POST', {
        ...f,
        room_id: Number(f.room_id),
        start_time: new Date(f.start_time).toISOString(),
        end_time: new Date(f.end_time).toISOString(),
      })
      const n = r.conflicting_bookings.length
      setMsg(n ? `Block created. Warning: ${n} existing booking(s) overlap it (IDs ${r.conflicting_bookings.map((b) => b.booking_id).join(', ')}).` : 'Block created.')
      setF(empty)
      blocks.reload()
    } catch (er) { setMsg('Error: ' + er.message) }
  }
  async function remove() {
    const id = removing.block_id
    setRemoving(null)
    try { await api('/admin/blocks/' + id, 'DELETE'); setMsg('Block removed.') } catch (er) { setMsg('Error: ' + er.message) }
    blocks.reload()
  }

  return (
    <>
      <Title>Room blocks</Title>
      {msg && <p className={msg.startsWith('Error') ? 'err' : 'ok'}>{msg}</p>}
      <form className="form" onSubmit={add}>
        <select required value={f.room_id} onChange={set('room_id')}>
          <option value="">Choose room</option>
          {rooms.data?.map((r) => <option key={r.room_id} value={r.room_id} disabled={r.status !== 'active'}>{r.room_label}{r.status !== 'active' ? ' (out of service)' : ''}</option>)}
        </select>
        <label>From <input required type="datetime-local" value={f.start_time} onChange={set('start_time')} /></label>
        <label>To <input required type="datetime-local" value={f.end_time} onChange={set('end_time')} /></label>
        <select value={f.block_type} onChange={set('block_type')}>
          <option value="maintenance">Maintenance</option><option value="class">Class</option>
          <option value="event">Event</option><option value="ramadan_hours">Ramadan hours</option>
        </select>
        <input placeholder="Reason" value={f.reason} onChange={set('reason')} />
        <button>Block room</button>
      </form>
      <h2>Rooms out of service</h2>
      <table>
        <thead><tr><th>Room</th><th>Capacity</th><th>LCD</th><th></th></tr></thead>
        <tbody>
          {outOfService.map((r) => (
            <tr key={r.room_id}>
              <td>{r.room_label} <span className="tag out_of_service">Out of service</span></td>
              <td>{r.capacity}</td><td>{r.has_lcd ? 'Yes' : 'No'}</td>
              <td className="acts"><button onClick={() => putBack(r)}>Put back in service</button></td>
            </tr>
          ))}
          {outOfService.length === 0 && <tr><td colSpan="4" className="empty">All rooms are in service.</td></tr>}
        </tbody>
      </table>

      <h2>Scheduled blocks</h2>
      <table>
        <thead><tr><th>Room</th><th>From</th><th>To</th><th>Type</th><th>Reason</th><th></th></tr></thead>
        <tbody>
          {blocks.data?.map((b) => (
            <tr key={b.block_id}>
              <td>{b.room_label}</td><td>{fmt(b.start_time)}</td><td>{fmt(b.end_time)}</td>
              <td>{b.block_type}</td><td>{b.reason}</td>
              <td className="acts"><button className="danger" onClick={() => setRemoving(b)}>Remove</button></td>
            </tr>
          ))}
          {blocks.data?.length === 0 && <tr><td colSpan="6" className="empty">No blocks yet. Use the form above to block a room.</td></tr>}
        </tbody>
      </table>
      {removing && (
        <Dialog title="Remove this block?" confirmLabel="Remove block" danger onConfirm={remove} onCancel={() => setRemoving(null)}>
          <p>{removing.room_label}, {fmt(removing.start_time)} to {fmt(removing.end_time)}. The room becomes bookable again for this period.</p>
        </Dialog>
      )}
    </>
  )
}