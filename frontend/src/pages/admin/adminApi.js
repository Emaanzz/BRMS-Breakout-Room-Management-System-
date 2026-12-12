import { useCallback, useEffect, useState } from 'react'

const BASE = import.meta.env.VITE_API_URL || '/api'

// One place that talks to the backend. Sends the login token if one is saved.
export async function api(path, method = 'GET', body) {
  const token = localStorage.getItem('brms_token')  // same key as src/api.js (Member 1 login)
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'Request failed')
  return data
}

// Loads a GET route and lets the page reload it after a change.
export function useFetch(path) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const reload = useCallback(() => {
    api(path).then(setData).catch((e) => setError(e.message))
  }, [path])
  useEffect(() => { reload() }, [reload])
  return { data, error, reload }
}

export const hm = (t) => (t ? String(t).slice(0, 5) : '')
export const fmt = (d) => (d ? new Date(d).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '')
export const day = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { dateStyle: 'medium' }) : '')