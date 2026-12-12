import { Routes, Route, Navigate, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from './AuthContext.jsx';

// Member 1 pages
import Login from './pages/booking/Login.jsx';
import Register from './pages/booking/Register.jsx';
import Rooms from './pages/booking/Rooms.jsx';
import BuildingRooms from './pages/booking/BuildingRooms.jsx';
import BookingForm from './pages/booking/BookingForm.jsx';
import MyBookings from './pages/booking/MyBookings.jsx';

// Member 2 pages
import AdminLayout from './pages/admin/AdminLayout.jsx';
import AdminDashboard from './pages/admin/Dashboard.jsx';
import AdminBlocks from './pages/admin/Blocks.jsx';
import AdminIncidents from './pages/admin/Incidents.jsx';
import AdminRooms from './pages/admin/Rooms.jsx';
// Member 3 pages
import Waitlist from './pages/checkin/Waitlist.jsx';
import JoinWaitlist from './pages/checkin/JoinWaitlist.jsx';
import CheckIn from './pages/checkin/CheckIn.jsx';
import UsageReports from './pages/checkin/UsageReports.jsx';
import RoomQRCodes from './pages/checkin/RoomQRCodes.jsx';

// Links shown in the top bar for each role. Members 2 and 3: add your links here.
const LINKS = {
  student: [{ to: '/rooms', label: 'Rooms' }, { to: '/my-bookings', label: 'My Bookings' }, { to: '/waitlist', label: 'Waitlist' }, { to: '/checkin', label: 'Check in' }],
  faculty: [{ to: '/rooms', label: 'Rooms' }, { to: '/my-bookings', label: 'My Bookings' }, { to: '/checkin', label: 'Check in' }],
  admin: [],
};

// roles (optional): who may open this page. Anyone else is sent to their own home page.
// Student and faculty pages. Admins are sent to their own building's dashboard instead.
const STUDENT_FACULTY = ['student', 'faculty'];

function Protected({ children, roles }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <p className="muted">Loading...</p>;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}

function Home() {
  const { user, loading } = useAuth();
  if (loading) return <p className="muted">Loading...</p>;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={user.role === 'admin' ? '/admin' : '/rooms'} replace />;
}

function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const initials = user ? user.full_name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() : '';
  return (
    <header className="nav">
      <span className="logo">BRMS</span>
      {user && (
        <nav className="links">
          {(LINKS[user.role] || []).map((l) => <NavLink key={l.to} to={l.to} className={({ isActive }) => 'nl' + (isActive ? ' on' : '')}>{l.label}</NavLink>)}
        </nav>
      )}
      <span className="sp" />
      {user ? (
        <span className="user">
          <span className="av">{initials}</span><span>{user.full_name}</span><span className="role">{user.role}</span>
          <button className="logout" onClick={() => { logout(); navigate('/login'); }}>Log out</button>
        </span>
      ) : (
        <nav className="links">
          <NavLink to="/login" className={({ isActive }) => 'nl' + (isActive ? ' on' : '')}>Log in</NavLink>
          <NavLink to="/register" className={({ isActive }) => 'nl' + (isActive ? ' on' : '')}>Register</NavLink>
        </nav>
      )}
    </header>
  );
}

export default function App() {
  return (
    <div className="ds anim shell">
      <Navbar />
      <main className="shell-main">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />

          {/* Member 1 */}
          <Route path="/rooms" element={<Protected roles={STUDENT_FACULTY}><Rooms /></Protected>} />
          <Route path="/rooms/:buildingId" element={<Protected roles={STUDENT_FACULTY}><BuildingRooms /></Protected>} />
          <Route path="/book" element={<Protected roles={STUDENT_FACULTY}><BookingForm /></Protected>} />
          <Route path="/my-bookings" element={<Protected roles={STUDENT_FACULTY}><MyBookings /></Protected>} />

          {/* Member 2 */}
          <Route path="/admin" element={<Protected roles={['admin']}><AdminLayout /></Protected>}>
            <Route index element={<AdminDashboard />} />
            <Route path="blocks" element={<AdminBlocks />} />
            <Route path="incidents" element={<AdminIncidents />} />
            <Route path="rooms" element={<AdminRooms />} />
            {/* Member 3 admin screens */}
            <Route path="reports" element={<UsageReports />} />
            <Route path="qr" element={<RoomQRCodes />} />
          </Route>

          {/* Member 3 */}
          <Route path="/waitlist" element={<Protected roles={['student']}><Waitlist /></Protected>} />
          <Route path="/waitlist/join" element={<Protected roles={['student']}><JoinWaitlist /></Protected>} />
          <Route path="/checkin" element={<Protected roles={STUDENT_FACULTY}><CheckIn /></Protected>} />
          <Route path="/checkin/:token" element={<Protected roles={STUDENT_FACULTY}><CheckIn /></Protected>} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}
