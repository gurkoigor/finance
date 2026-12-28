import { useEffect, useRef, useState } from 'react'
import { checkBiometrics } from '../../lock/biometrics'
import { checkPin, readLock, waitLeft } from '../../lock/lock'
import { PinPad } from './PinPad'

/** Проверка: свой ли человек. Отпечаток спрашивается сразу, PIN — запасной путь. */
export function Unlock({ title, onDone, onCancel }: { title: string; onDone: () => void; onCancel?: () => void }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [wait, setWait] = useState(waitLeft)
  const [forgot, setForgot] = useState(false)
  const credential = readLock()?.credential
  const done = useRef(onDone)
  done.current = onDone

  useEffect(() => {
    if (!wait) return
    const timer = setTimeout(() => setWait(waitLeft()), 1000)
    return () => clearTimeout(timer)
  }, [wait])

  const asking = useRef(false)
  const biometrics = async () => {
    if (!credential || asking.current) return
    asking.current = true
    const ok = await checkBiometrics(credential)
    asking.current = false
    if (ok) done.current()
  }
  useEffect(() => {
    if (!credential) return
    let timer = 0
    // Окно отпечатка открывается, только когда приложение на экране.
    const start = () => {
      clearTimeout(timer)
      if (!document.hidden) timer = window.setTimeout(() => void biometrics(), 250)
    }
    start()
    document.addEventListener('visibilitychange', start)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', start)
    }
  }, [])

  const enter = async (pin: string) => {
    setBusy(true)
    const ok = await checkPin(pin)
    setBusy(false)
    if (ok) return done.current()
    setNote('Неверный PIN')
    setWait(waitLeft())
  }

  return (
    <PinPad title={title} disabled={busy || wait > 0} onPin={(pin) => void enter(pin)} onCancel={onCancel}
      note={wait ? `Много ошибок. Подождите ${wait >= 60 ? `${Math.ceil(wait / 60)} мин` : `${wait} с`}` : note}
      onBiometrics={credential ? () => void biometrics() : undefined}>
      {forgot ? (
        <p>
          {credential && 'Войдите по отпечатку и смените PIN в «Настройках». '}
          Узнать PIN нельзя. Можно стереть данные приложения в настройках телефона и загрузить их заново из Dropbox или из копии.
          Без копии они пропадут.
        </p>
      ) : <button type="button" onClick={() => setForgot(true)}>Забыли PIN?</button>}
    </PinPad>
  )
}
