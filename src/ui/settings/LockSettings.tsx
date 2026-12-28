import { useEffect, useState } from 'react'
import { addBiometrics, hasBiometrics } from '../../lock/biometrics'
import { canLock, PIN_LENGTH, readLock, removeLock, setPin, TIMERS, writeLock, type Lock } from '../../lock/lock'
import { PinPad } from '../lock/PinPad'
import { Unlock } from '../lock/Unlock'

type Step = { name: 'check'; next: 'change' | 'off' } | { name: 'new'; note?: string } | { name: 'repeat'; pin: string }

/** Замок на вход: PIN, отпечаток и через сколько спрашивать снова. */
export function LockSettings() {
  const [lock, setLock] = useState(readLock)
  const [step, setStep] = useState<Step | null>(null)
  const [available, setAvailable] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => void hasBiometrics().then(setAvailable), [])

  const save = (next: Lock) => {
    writeLock(next)
    setLock(next)
    setError('')
  }
  const toggleBiometrics = async (on: boolean) => {
    if (!lock) return
    if (!on) return save({ ...lock, credential: undefined })
    try {
      save({ ...lock, credential: await addBiometrics() })
    } catch {
      setError('Не получилось включить. Попробуйте ещё раз или пользуйтесь PIN.')
    }
  }

  return (
    <section>
      <h2>Вход в приложение</h2>
      <div className="card group">
        {!canLock() ? (
          <p className="muted">PIN и отпечаток работают только по защищённому адресу (https).</p>
        ) : !lock ? (
          <>
            <p className="muted">Чтобы никто не увидел ваши деньги, если телефон остался разблокированным.</p>
            <button type="button" className="primary" onClick={() => setStep({ name: 'new' })}>Включить PIN</button>
          </>
        ) : (
          <>
            {(available || lock.credential) && (
              <label className="switch">
                <span>Отпечаток или лицо<small>PIN останется запасным</small></span>
                <input type="checkbox" role="switch" checked={!!lock.credential} onChange={(e) => void toggleBiometrics(e.target.checked)} />
              </label>
            )}
            <label>
              Спрашивать снова, если приложение свернули
              <select value={lock.minutes} onChange={(e) => save({ ...lock, minutes: Number(e.target.value) })}>
                {TIMERS.map(([minutes, name]) => <option key={minutes} value={minutes}>{name}</option>)}
              </select>
            </label>
            <div className="row">
              <button type="button" onClick={() => setStep({ name: 'check', next: 'change' })}>Сменить PIN</button>
              <button type="button" onClick={() => setStep({ name: 'check', next: 'off' })}>Выключить</button>
            </div>
          </>
        )}
        {error && <p className="error" role="alert">{error}</p>}
      </div>

      {step?.name === 'check' && (
        <Unlock title="Введите нынешний PIN" onCancel={() => setStep(null)} onDone={() => {
          if (step.next === 'change') return setStep({ name: 'new' })
          removeLock()
          setLock(null)
          setStep(null)
        }} />
      )}
      {step?.name === 'new' && (
        <PinPad key="new" title={`Придумайте PIN, ${PIN_LENGTH} цифры`} note={step.note ?? 'Восстановить его нельзя'}
          onCancel={() => setStep(null)} onPin={(pin) => setStep({ name: 'repeat', pin })} />
      )}
      {step?.name === 'repeat' && (
        <PinPad key="repeat" title="Введите PIN ещё раз" onCancel={() => setStep(null)} onPin={(pin) => {
          if (pin !== step.pin) return setStep({ name: 'new', note: 'PIN не совпал, придумайте заново' })
          setStep(null)
          void setPin(pin).then(setLock)
        }} />
      )}
    </section>
  )
}
