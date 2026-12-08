import { useEffect } from 'react'

// Page heading. The building name lives in the top banner of AdminLayout.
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
    <div className="dlg-back" onMouseDown={onCancel}>
      <div className="dlg" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        {children}
        <div className="dlg-acts">
          <button className="ghost" onClick={onCancel}>Cancel</button>
          <button className={danger ? 'danger-solid' : ''} disabled={disabled} onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  )
}
