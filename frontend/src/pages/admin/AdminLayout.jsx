import { NavLink, Outlet } from 'react-router-dom'
import { useFetch } from './adminApi.js'
import '../../theme.css'
import './adminExtras.css'

const links = [
  ['/admin', 'Dashboard', true],
  ['/admin/blocks', 'Room blocks'],
  ['/admin/incidents', 'Incidents'],
  ['/admin/rooms', 'Manage rooms'],
  ['/admin/reports', 'Usage reports'], // Member 3
  ['/admin/qr', 'QR codes'],           // Member 3
]

export default function AdminLayout() {
  const { data: me, error } = useFetch('/admin/me')
  return (
    <div className="ds adm">
      <header>
        <div className="eyebrow">BRMS Admin{me ? ' · ' + me.full_name : ''}</div>
        <div className="adm-bldg">{me ? me.building_name : 'BRMS Admin'}</div>
        <div className="rule" />
        <nav className="tabs">
          {links.map(([to, label, end]) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => 'tab' + (isActive ? ' on' : '')}>{label}</NavLink>
          ))}
        </nav>
      </header>
      {error && <div className="alert alert-err">{error}</div>}
      <Outlet context={me} />
    </div>
  )
}