// =====================================================================
// BRMS automated API test cases.
// Run on a FRESH database (schema, seed, 01, 02, 03, then tests/demo_live_slot.sql)
// with the backend running:   node tests/api_tests.mjs
// Each line prints PASS or FAIL. Running it twice needs a fresh database again.
// =====================================================================
const BASE = process.env.API || 'http://localhost:5000/api';
const PW = 'Test@1234';
let pass = 0, fail = 0;

async function call(method, path, body, token) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  return { status: res.status, data };
}
const login = async (email) => (await call('POST', '/auth/login', { email, password: PW })).data.token;
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };

async function t(id, name, fn) {
  try {
    const why = await fn();
    if (why === true) { pass++; console.log('PASS  ' + id + '  ' + name); }
    else { fail++; console.log('FAIL  ' + id + '  ' + name + '  -> ' + JSON.stringify(why)); }
  } catch (e) { fail++; console.log('FAIL  ' + id + '  ' + name + '  -> ' + e.message); }
}
const ok = (r) => (r.status >= 200 && r.status < 300 ? true : r);
const err = (r, text) => (r.status >= 400 && String(r.data && r.data.error).toLowerCase().includes(text.toLowerCase()) ? true : r);

// ---------------------------------------------------------------------
const health = await call('GET', '/health');
if (health.status !== 200) { console.log('Backend is not running at ' + BASE); process.exit(1); }

console.log('\n--- Member 1: accounts and booking requests ---');
await t('T01', 'Login with the right password', async () => ok(await call('POST', '/auth/login', { email: 'ET.31610@khi.iba.edu.pk', password: PW })));
await t('T02', 'Login with a wrong password is refused', async () => (await call('POST', '/auth/login', { email: 'ET.31610@khi.iba.edu.pk', password: 'nope' })).status === 401 || 'not 401');
await t('T03', 'Register with a non-IBA email is refused', async () => {
  const r = await call('POST', '/auth/register', { erp: '39999', full_name: 'Test', email: 'test@gmail.com', password: 'Abc@12345' });
  return r.status >= 400 || r;
});
await t('T04', 'Register a new student with an IBA email', async () => {
  const r = await call('POST', '/auth/register', { erp: '31777', full_name: 'Test Student', email: 'test.31777@khi.iba.edu.pk', password: 'Abc@12345' });
  return (r.status < 300 && r.data.user.role === 'student') || r;
});

const emaan = await login('ET.31610@khi.iba.edu.pk');   // 31610, has a Library booking tomorrow
const bareera = await login('BR.30696@khi.iba.edu.pk');  // 30696
const faculty = await login('abeeratariq@iba.edu.pk');         // faculty
const admin = await login('rao.is@iba.edu.pk');         // Adamjee admin
const abdul = await login('arlodhi.31008@khi.iba.edu.pk'); // in the demo slot booking
const aliza = await login('AA.31011@khi.iba.edu.pk');  // in the demo waiting group

await t('T05', 'Availability view lists Adamjee rooms', async () => {
  const r = await call('GET', '/rooms/availability?date=' + day(2) + '&building_id=1', null, emaan);
  return (r.status === 200 && r.data.length > 0) || r;
});
let newBooking;
await t('T06', 'Adamjee request starts as PENDING', async () => {
  const r = await call('POST', '/bookings', { room_id: 5, slot_id: 1, booking_date: day(3), purpose: 'Study', member_erps: ['31635', '31624'] }, emaan);
  newBooking = r.data && r.data.booking_id;
  return (r.status < 300 && r.data.status === 'PENDING') || r;
});
await t('T07', 'Library request is APPROVED instantly', async () => {
  const r = await call('POST', '/bookings', { room_id: 12, slot_id: 14, booking_date: day(4), purpose: 'Study', member_erps: ['31005', '31006'] }, bareera);
  return (r.status < 300 && r.data.status === 'APPROVED') || r;
});
await t('T08', 'Group smaller than the minimum is refused', async () => err(await call('POST', '/bookings', { room_id: 5, slot_id: 2, booking_date: day(5), member_erps: ['31635'] }, emaan), 'too small'));
await t('T09', 'Same room, date and slot cannot be booked twice', async () => err(await call('POST', '/bookings', { room_id: 5, slot_id: 1, booking_date: day(3), member_erps: ['31009', '31010'] }, abdul), 'already booked'));
await t('T10', 'A student cannot have two active bookings on one day', async () => err(await call('POST', '/bookings', { room_id: 6, slot_id: 3, booking_date: day(3), member_erps: ['31012', '31011'] }, emaan), 'active booking'));
await t('T11', 'Booking more than 7 days ahead is refused', async () => err(await call('POST', '/bookings', { room_id: 5, slot_id: 1, booking_date: day(9), member_erps: ['31635', '31624'] }, emaan), '7 days'));
await t('T12', 'A blocked room cannot be booked (seed block: Room 4, Slot 3, tomorrow)', async () => err(await call('POST', '/bookings', { room_id: 4, slot_id: 3, booking_date: day(1), member_erps: ['31012', '31007'] }, aliza), 'blocked'));
await t('T13', 'An out-of-service room cannot be booked', async () => (await call('POST', '/bookings', { room_id: 8, slot_id: 1, booking_date: day(5), member_erps: ['31635', '31624'] }, emaan)).status >= 400 || 'accepted');
await t('T14', 'Faculty cannot book Library rooms', async () => (await call('POST', '/bookings', { room_id: 12, slot_id: 15, booking_date: day(5), member_erps: ['31635', '31624'] }, faculty)).status >= 400 || 'accepted');
await t('T15', 'My Bookings shows the new request', async () => {
  const r = await call('GET', '/bookings/mine', null, emaan);
  return (r.status === 200 && r.data.some((b) => b.booking_id === newBooking)) || r;
});
await t('T16', 'Someone else cannot cancel my booking', async () => (await call('POST', '/bookings/' + newBooking + '/cancel', {}, bareera)).status >= 400 || 'cancelled');

console.log('\n--- Member 2: admin work ---');
await t('T17', 'A student cannot open admin pages', async () => (await call('GET', '/admin/pending', null, emaan)).status === 403 || 'not 403');
await t('T18', 'Admin sees the pending queue', async () => {
  const r = await call('GET', '/admin/pending', null, admin);
  return (r.status === 200 && r.data.some((b) => b.booking_id === newBooking)) || r;
});
await t('T19', 'Rejecting without a reason is refused', async () => err(await call('POST', '/admin/bookings/2/reject', { note: '' }, admin), 'reason'));
await t('T20', 'Admin approves a request', async () => ok(await call('POST', '/admin/bookings/' + newBooking + '/approve', { note: 'Approved for study' }, admin)));
await t('T21', 'Admin rejects a request with a reason', async () => ok(await call('POST', '/admin/bookings/2/reject', { note: 'Room needed for a class' }, admin)));
let blockId;
await t('T22', 'Admin blocks a room for maintenance', async () => {
  const r = await call('POST', '/admin/blocks', { room_id: 7, start_time: day(2) + 'T08:00', end_time: day(2) + 'T12:00', block_type: 'maintenance', reason: 'AC repair' }, admin);
  blockId = r.data && r.data.block && r.data.block.block_id;
  return (r.status < 300 && Boolean(blockId)) || r;
});
await t('T23', 'The newly blocked slot is refused to students', async () => err(await call('POST', '/bookings', { room_id: 7, slot_id: 1, booking_date: day(2), member_erps: ['31012', '31007'] }, aliza), 'blocked'));
await t('T24', 'Admin removes the block', async () => ok(await call('DELETE', '/admin/blocks/' + blockId, null, admin)));
await t('T25', 'Admin books a room for a society (approved at once)', async () => ok(await call('POST', '/admin/bookings', { room_id: 3, slot_id: 5, booking_date: day(2), purpose: 'Debating Society: trials' }, admin)));
await t('T26', 'Admin logs an incident', async () => ok(await call('POST', '/admin/incidents', { booking_id: newBooking, incident_type: 'noise', description: 'Loud group' }, admin)));
await t('T27', 'Admin adds a room', async () => ok(await call('POST', '/admin/rooms', { room_label: 'Breakout Room 10', capacity: 6, has_lcd: false }, admin)));

console.log('\n--- Member 3: waitlist, check-in, reports ---');
await t('T28', 'A student joins the waitlist for a taken slot', async () => ok(await call('POST', '/waitlist', { room_id: 5, slot_id: 1, booking_date: day(3), purpose: 'Waiting', member_erps: ['31005', '31006'] }, bareera)));
await t('T29', 'My waitlist shows position 1', async () => {
  const r = await call('GET', '/waitlist/mine', null, bareera);
  const w = r.data && r.data.find((x) => x.status === 'WAITLISTED');
  return (w && w.queue_position === 1) || r;
});
await t('T30', 'Leaving the waitlist works', async () => {
  const w = (await call('GET', '/waitlist/mine', null, bareera)).data.find((x) => x.status === 'WAITLISTED');
  return ok(await call('POST', '/waitlist/' + w.booking_id + '/leave', {}, bareera));
});
const live = (await call('GET', '/checkin/mine', null, abdul)).data.find((b) => b.booking_date === day(0));
const qr = live ? (await call('GET', '/rooms/6/qr', null, admin)).data : null;
await t('T31', 'Admin gets a QR code that links to the check-in page', async () => (qr && qr.checkin_url.includes('/checkin/') && qr.qr_image.startsWith('data:image/png')) || qr || 'run tests/demo_live_slot.sql first');
await t('T32', 'Check-in with the wrong room code is refused', async () => (live ? (await call('POST', '/checkin', { booking_id: live.booking_id, qr_token: 'wrong-code' }, abdul)).status >= 400 : 'no demo slot') || 'accepted');
await t('T33', 'A student who is not in the group cannot check in', async () => (live ? (await call('POST', '/checkin', { booking_id: live.booking_id, qr_token: qr.qr_token }, emaan)).status >= 400 : 'no demo slot') || 'accepted');
await t('T34', 'A listed member checks in with the room QR', async () => live ? ok(await call('POST', '/checkin', { booking_id: live.booking_id, qr_token: qr.qr_token }, abdul)) : 'no demo slot');
await t('T35', 'After check-in the waiting group is EXPIRED', async () => {
  const r = await call('GET', '/waitlist/mine', null, aliza);
  return (r.data && r.data.some((w) => w.status === 'EXPIRED' && w.booking_date === day(0))) || r;
});
await t('T36', 'Monthly usage report loads for the admin', async () => {
  const d = new Date();
  const r = await call('GET', '/reports/monthly?year=' + d.getFullYear() + '&month=' + (d.getMonth() + 1), null, admin);
  return (r.status === 200 && r.data.length > 0) || r;
});
await t('T37', 'Students cannot open the usage report', async () => (await call('GET', '/reports/monthly?year=2026&month=12', null, emaan)).status === 403 || 'not 403');

console.log('\n' + pass + ' passed, ' + fail + ' failed.');
console.log('Not covered here (test by hand, see TESTING.md): no-show and waitlist promotion, emails, and every screen.');
process.exit(fail ? 1 : 0);
