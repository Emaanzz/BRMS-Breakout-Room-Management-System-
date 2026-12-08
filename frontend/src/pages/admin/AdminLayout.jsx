import { NavLink, Outlet } from 'react-router-dom'
import { useFetch } from './adminApi.js'
import './admin.css'

const links = [
  ['/admin', 'Dashboard', true],
  ['/admin/blocks', 'Room blocks'],
  ['/admin/incidents', 'Incidents'],
  ['/admin/rooms', 'Manage rooms'],
]

export default function AdminLayout() {
  const { data: me, error } = useFetch('/admin/me')
  return (
    <div className="adm">
      <header className="adm-top">
        <div className="adm-bar">
          <div className="adm-bldg">{me ? me.building_name : 'BRMS Admin'}</div>
          <span className="adm-who">BRMS Admin{me ? ' · ' + me.full_name : ''}</span>
        </div>
        <nav>
          {links.map(([to, label, end]) => (
            <NavLink key={to} to={to} end={end}>{label}</NavLink>
          ))}
        </nav>
      </header>
      <main className="adm-main">
        {error && <p className="err">{error}</p>}
        <Outlet context={me} />
      </main>
    </div>
  )
}