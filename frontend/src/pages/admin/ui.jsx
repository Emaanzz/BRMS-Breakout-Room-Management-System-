import { useEffect } from 'react'

export function Title({ children }) {
  return <h1>{children}</h1>
}

// Replaces window.alert / confirm / prompt. The confirm button stays
// disabled while `disabled` is true (for example, until a reason is typed).
export function Dialog({ title, children, confirmLabel = 'Confirm', danger, disabled, onConfirm, onCancel }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onCancel()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])
  return (
    <div className="adm-back" onMouseDown={onCancel}>
      <div className="adm-dlg" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        {children}
        <div className="row adm-acts">
          <button className="btn" onClick={onCancel}>Cancel</button>
          <button className={'btn ' + (danger ? 'btn-danger' : 'btn-primary')} disabled={disabled} onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  )
}

export const Alert = ({ msg }) =>
  msg ? <div className={'alert ' + (msg.startsWith('Error') ? 'alert-err' : 'alert-ok')}>{msg}</div> : null
