import { Routes, Route, Navigate, NavLink } from 'react-router-dom';
import { useAuth } from './AuthContext.jsx';

// Member 1 pages
import Login from './pages/booking/Login.jsx';
import Register from './pages/booking/Register.jsx';
import Rooms from './pages/booking/Rooms.jsx';
import BookingForm from './pages/booking/BookingForm.jsx';
import MyBookings from './pages/booking/MyBookings.jsx';

// Member 2 pages: import them here, then add their routes below.
// Member 3 pages: import them here, then add their routes below.

function Protected({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <p className="center muted">Loading...</p>;
  return user ? children : <Navigate to="/login" replace />;
}

function Home() {
  const { user, loading } = useAuth();
  if (loading) return <p className="center muted">Loading...</p>;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={user.role === 'admin' ? '/admin' : '/rooms'} replace />;
}

function Navbar() {
  const { user, logout } = useAuth();
  return (
    <header className="navbar">
      <span className="brand">BRMS</span>
      {user && user.role !== 'admin' && (
        <nav>
          <NavLink to="/rooms">Rooms</NavLink>
          <NavLink to="/my-bookings">My Bookings</NavLink>
        </nav>
      )}
      <span className="spacer" />
      {user ? (
        <span className="who">
          {user.full_name} <span className="badge role">{user.role}</span>
          <button className="link" onClick={logout}>Log out</button>
        </span>
      ) : (
        <nav>
          <NavLink to="/login">Log in</NavLink>
          <NavLink to="/register">Register</NavLink>
        </nav>
      )}
    </header>
  );
}

export default function App() {
  return (
    <>
      <Navbar />
      <main className="page">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />

          {/* Member 1 */}
          <Route path="/rooms" element={<Protected><Rooms /></Protected>} />
          <Route path="/book" element={<Protected><BookingForm /></Protected>} />
          <Route path="/my-bookings" element={<Protected><MyBookings /></Protected>} />

          {/* Member 2 routes go here (admin pages) */}
          <Route
            path="/admin"
            element={<Protected><p className="center muted">Admin screens are built by Member 2.</p></Protected>}
          />

          {/* Member 3 routes go here (waitlist, check-in, reports) */}

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </>
  );
}
