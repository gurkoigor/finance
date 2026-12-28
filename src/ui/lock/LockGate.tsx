import { useEffect, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { isAsking } from '../../lock/biometrics'
import { markHidden, markLocked, markOpen, markShown, mustLock, readLock } from '../../lock/lock'
import { Unlock } from './Unlock'

/** До первой разблокировки приложения под замком нет вовсе; потом оно только прячется, и начатая запись не теряется. */
export function LockGate({ children }: { children: ReactNode }) {
  const [locked, setLocked] = useState(() => mustLock())
  const [opened, setOpened] = useState(!locked)

  useEffect(() => {
    if (locked) return
    let timer = 0
    const lockIfTime = () => {
      if (!mustLock()) return
      markLocked()
      // Сразу, чтобы при возвращении суммы не мелькнули.
      flushSync(() => setLocked(true))
    }
    const onChange = () => {
      clearTimeout(timer)
      const lock = readLock()
      if (!lock) return
      if (!document.hidden) {
        lockIfTime()
        markShown()
      } else if (!isAsking()) {
        markHidden()
        if (lock.minutes) timer = window.setTimeout(lockIfTime, lock.minutes * 60_000)
        else lockIfTime()
      }
    }
    document.addEventListener('visibilitychange', onChange)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onChange)
    }
  }, [locked])

  return (
    <>
      {opened && <div className={locked ? 'under-lock' : undefined} inert={locked}>{children}</div>}
      {locked && <Unlock title="Введите PIN" onDone={() => {
        markOpen()
        setOpened(true)
        setLocked(false)
      }} />}
    </>
  )
}
