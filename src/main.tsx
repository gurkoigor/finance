import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { db } from './db/db'
import { takeRedirect } from './sync/auth'
import { setStatus } from './sync/run'
import { App } from './ui/App'
import { LockGate } from './ui/lock/LockGate'
import './ui/styles/index.css'

// Установленное приложение телефон часто будит из памяти без перезагрузки, и новая версия не находится.
// Поэтому ищем её при каждом возвращении. С открытой формой не ищем: перезагрузка стёрла бы введённое.
registerSW({
  immediate: true,
  onRegisteredSW(_url, registration) {
    if (!registration) return
    const check = () => {
      if (document.visibilityState === 'visible' && !document.querySelector('.entry, .picker'))
        registration.update().catch(() => {}) // без сети проверим в следующий раз
    }
    document.addEventListener('visibilitychange', check)
    setInterval(check, 60 * 60 * 1000)
  },
})

// Возврат со страницы входа Dropbox: забрать код до того, как приложение прочитает адрес.
void takeRedirect()?.then((login) => ('error' in login
  ? setStatus({ kind: 'error', message: login.error })
  : db.sync.put({ key: 'token', value: login }).then(() => setStatus({ kind: 'ok' }))))

// Просим браузер не удалять данные при нехватке места.
void navigator.storage?.persist?.()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LockGate>
      <App />
    </LockGate>
  </StrictMode>,
)
