import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import AdminLayout from './pages/admin/AdminLayout.jsx'
import Dashboard from './pages/admin/Dashboard.jsx'
import Blocks from './pages/admin/Blocks.jsx'
import Incidents from './pages/admin/Incidents.jsx'
import Rooms from './pages/admin/Rooms.jsx'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/admin" replace />} />
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="blocks" element={<Blocks />} />
          <Route path="incidents" element={<Incidents />} />
          <Route path="rooms" element={<Rooms />} />
        </Route>
        {/* Member 1 and Member 3 add their routes here */}
      </Routes>
    </BrowserRouter>
  )
}