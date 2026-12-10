import { Routes, Route, Navigate, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from './AuthContext.jsx';

// Member 1 pages
import Login from './pages/booking/Login.jsx';
import Register from './pages/booking/Register.jsx';
import Rooms from './pages/booking/Rooms.jsx';
import BuildingRooms from './pages/booking/BuildingRooms.jsx';
import BookingForm from './pages/booking/BookingForm.jsx';
import MyBookings from './pages/booking/MyBookings.jsx';

// Member 2 pages: import them here, then add their routes below.
// Member 3 pages: import them here, then add their routes below.

// Links shown in the top bar for each role. Members 2 and 3: add your links here.
const LINKS = {
  student: [{ to: '/rooms', label: 'Rooms' }, { to: '/my-bookings', label: 'My Bookings' }],
  faculty: [{ to: '/rooms', label: 'Rooms' }, { to: '/my-bookings', label: 'My Bookings' }],
  admin: [],
};

function Protected({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <p className="muted">Loading...</p>;
  return user ? children : <Navigate to="/login" replace state={{ from: location }} />;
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
      <span className="logo">BRMS<small>IBA MAIN CAMPUS</small></span>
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
          <Route path="/rooms" element={<Protected><Rooms /></Protected>} />
          <Route path="/rooms/:buildingId" element={<Protected><BuildingRooms /></Protected>} />
          <Route path="/book" element={<Protected><BookingForm /></Protected>} />
          <Route path="/my-bookings" element={<Protected><MyBookings /></Protected>} />

          {/* Member 2 routes go here (admin pages). Replace this placeholder with the real admin page. */}
          <Route path="/admin" element={<Protected><p className="muted">Admin screens are built by Member 2.</p></Protected>} />

          {/* Member 3 routes go here (waitlist, check-in, reports) */}

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}
