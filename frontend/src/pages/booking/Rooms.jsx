import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api.js';

function localDate(offsetDays) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toLocaleDateString('en-CA'); // YYYY-MM-DD in the local time zone
}
const hhmm = (t) => t.slice(0, 5);

const LABELS = {
  AVAILABLE: 'Free',
  BOOKED: 'Booked',
  BLOCKED: 'Blocked',
  PAST: 'Past',
  OUT_OF_SERVICE: 'Out of service',
};

export default function Rooms() {
  const navigate = useNavigate();
  const [date, setDate] = useState(localDate(0));
  const [buildingId, setBuildingId] = useState('');
  const [lcdOnly, setLcdOnly] = useState(false);
  const [buildings, setBuildings] = useState([]);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/buildings').then(setBuildings).catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    const params = new URLSearchParams({ date });
    if (buildingId) params.set('building_id', buildingId);
    if (lcdOnly) params.set('has_lcd', 'true');
    api
      .get('/rooms/availability?' + params.toString())
      .then((d) => { if (!cancelled) setRows(d); })
      .catch((e) => { if (!cancelled) setError(e.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [date, buildingId, lcdOnly]);

  // Group the flat rows into building -> room -> slots.
  const grouped = useMemo(() => {
    const byBuilding = new Map();
    for (const r of rows) {
      if (!byBuilding.has(r.building_name)) byBuilding.set(r.building_name, new Map());
      const rooms = byBuilding.get(r.building_name);
      if (!rooms.has(r.room_id)) rooms.set(r.room_id, { info: r, slots: [] });
      rooms.get(r.room_id).slots.push(r);
    }
    return [...byBuilding.entries()].map(([name, rooms]) => ({ name, rooms: [...rooms.values()] }));
  }, [rows]);

  function pick(room, slot) {
    navigate('/book', {
      state: {
        room_id: room.room_id,
        slot_id: slot.slot_id,
        date,
        room_label: room.room_label,
        building_name: room.building_name,
        capacity: room.capacity,
        min_group_size: room.min_group_size,
        requires_approval: room.requires_approval,
        slot_label: slot.slot_label,
        start_time: slot.start_time,
        end_time: slot.end_time,
      },
    });
  }

  return (
    <div>
      <h1>Rooms and availability</h1>

      <div className="filters card">
        <label>
          Date
          <input
            type="date"
            value={date}
            min={localDate(0)}
            max={localDate(7)}
            onChange={(e) => e.target.value && setDate(e.target.value)}
          />
        </label>
        <label>
          Building
          <select value={buildingId} onChange={(e) => setBuildingId(e.target.value)}>
            <option value="">All buildings</option>
            {buildings.map((b) => (
              <option key={b.building_id} value={b.building_id}>{b.name}</option>
            ))}
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={lcdOnly} onChange={(e) => setLcdOnly(e.target.checked)} />
          Rooms with LCD only
        </label>
      </div>

      {error && <p className="error">{error}</p>}
      {loading && <p className="muted">Loading rooms...</p>}
      {!loading && !error && grouped.length === 0 && (
        <p className="muted">No rooms match these filters.</p>
      )}

      {grouped.map((b) => (
        <section key={b.name}>
          <h2>{b.name}</h2>
          <div className="room-grid">
            {b.rooms.map(({ info, slots }) => (
              <div className="card room" key={info.room_id}>
                <div className="room-head">
                  <strong>{info.room_label}</strong>
                  <span className="muted">Seats {info.capacity}</span>
                  {info.has_lcd && <span className="badge">LCD</span>}
                  {info.requires_approval ? (
                    <span className="badge warn">Needs approval</span>
                  ) : (
                    <span className="badge ok">Instant</span>
                  )}
                </div>
                <div className="slots">
                  {slots.map((s) =>
                    s.availability === 'AVAILABLE' ? (
                      <button
                        key={s.slot_id}
                        className="slot free"
                        aria-label={`Book ${info.room_label} ${hhmm(s.start_time)}`}
                        onClick={() => pick(info, s)}
                      >
                        {hhmm(s.start_time)} to {hhmm(s.end_time)}
                        <small>Free</small>
                      </button>
                    ) : (
                      <span key={s.slot_id} className={'slot ' + s.availability.toLowerCase()}>
                        {hhmm(s.start_time)} to {hhmm(s.end_time)}
                        <small>
                          {LABELS[s.availability]}
                          {s.availability === 'BOOKED' && s.waitlist_count > 0
                            ? ` (${s.waitlist_count} waiting)`
                            : ''}
                        </small>
                      </span>
                    )
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
