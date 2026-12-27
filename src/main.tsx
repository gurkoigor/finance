import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { db } from './db/db'
import { takeRedirect } from './sync/auth'
import { setStatus } from './sync/run'
import { App } from './ui/App'
import './ui/styles.css'

registerSW({ immediate: true })

// Возврат со страницы входа Dropbox: забрать код до того, как приложение прочитает адрес.
void takeRedirect()?.then((login) => ('error' in login
  ? setStatus({ kind: 'error', message: login.error })
  : db.sync.put({ key: 'token', value: login }).then(() => setStatus({ kind: 'ok' }))))

// Просим браузер не удалять данные при нехватке места.
void navigator.storage?.persist?.()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
