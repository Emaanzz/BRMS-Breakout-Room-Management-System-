import { useState } from 'react'
import { api, useFetch } from './adminApi.js'
import { Dialog, Title } from './ui.jsx'

const empty = { room_label: '', capacity: 6, has_lcd: false }

export default function Rooms() {
  const rooms = useFetch('/admin/rooms')
  const [f, setF] = useState(empty)
  const [msg, setMsg] = useState('')
  const [dlg, setDlg] = useState(null) // { type: 'edit' | 'delete', room, label, capacity }

  async function call(fn, ok) {
    try { await fn(); setMsg(ok) } catch (e) { setMsg('Error: ' + e.message) }
    rooms.reload()
  }
  const add = (e) => {
    e.preventDefault()
    call(async () => { await api('/admin/rooms', 'POST', { ...f, capacity: Number(f.capacity) }); setF(empty) }, 'Room added.')
  }
  const toggle = (r) => call(() => api('/admin/rooms/' + r.room_id, 'PUT',
    { status: r.status === 'active' ? 'out_of_service' : 'active' }), 'Room status updated.')
  const saveEdit = () => {
    const { room, label, capacity } = dlg
    setDlg(null)
    call(() => api('/admin/rooms/' + room.room_id, 'PUT', { room_label: label.trim(), capacity: Number(capacity) }), 'Room updated.')
  }
  const doDelete = () => {
    const { room } = dlg
    setDlg(null)
    call(() => api('/admin/rooms/' + room.room_id, 'DELETE'), 'Room deleted.')
  }

  return (
    <>
      <Title>Manage rooms</Title>
      {msg && <p className={msg.startsWith('Error') ? 'err' : 'ok'}>{msg}</p>}
      <form className="form" onSubmit={add}>
        <input required placeholder="Room name" value={f.room_label} onChange={(e) => setF({ ...f, room_label: e.target.value })} />
        <label>Capacity <input required type="number" min="1" value={f.capacity} onChange={(e) => setF({ ...f, capacity: e.target.value })} /></label>
        <label><input type="checkbox" checked={f.has_lcd} onChange={(e) => setF({ ...f, has_lcd: e.target.checked })} /> Has LCD</label>
        <button>Add room</button>
      </form>
      <table>
        <thead><tr><th>Room</th><th>Capacity</th><th>LCD</th><th>Status</th><th></th></tr></thead>
        <tbody>
          {rooms.data?.map((r) => (
            <tr key={r.room_id}>
              <td>{r.room_label}</td><td>{r.capacity}</td><td>{r.has_lcd ? 'Yes' : 'No'}</td>
              <td><span className={'tag ' + r.status}>{r.status === 'active' ? 'Active' : 'Out of service'}</span></td>
              <td className="acts">
                <button onClick={() => setDlg({ type: 'edit', room: r, label: r.room_label, capacity: r.capacity })}>Edit</button>
                <button onClick={() => toggle(r)}>{r.status === 'active' ? 'Take out of service' : 'Put back in service'}</button>
                <button className="danger" onClick={() => setDlg({ type: 'delete', room: r })}>Delete</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {dlg?.type === 'edit' && (
        <Dialog title="Edit room" confirmLabel="Save room" disabled={!dlg.label.trim() || Number(dlg.capacity) < 1}
          onConfirm={saveEdit} onCancel={() => setDlg(null)}>
          <label className="dlg-label" htmlFor="rl">Room name</label>
          <input id="rl" autoFocus value={dlg.label} onChange={(e) => setDlg({ ...dlg, label: e.target.value })} />
          <label className="dlg-label" htmlFor="rc">Capacity</label>
          <input id="rc" type="number" min="1" value={dlg.capacity} onChange={(e) => setDlg({ ...dlg, capacity: e.target.value })} />
        </Dialog>
      )}
      {dlg?.type === 'delete' && (
        <Dialog title={`Delete ${dlg.room.room_label}?`} confirmLabel="Delete room" danger onConfirm={doDelete} onCancel={() => setDlg(null)}>
          <p>Rooms that already have bookings cannot be deleted. Use "Take out of service" for those.</p>
        </Dialog>
      )}
    </>
  )
}