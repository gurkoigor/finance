import { ArrowLeftIcon } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import { isInvite } from '../../sync/invite'
import { useSheet } from '../shared/useSheet'
import { readCode } from './readCode'

/** Камера на весь экран: ищет код и сама закрывается, когда нашла. */
export function ScanCode({ onFound, onClose }: { onFound: (invite: string) => void; onClose: () => void }) {
  const sheet = useSheet(onClose, 'Наведите камеру на код')
  const video = useRef<HTMLVideoElement>(null)
  const found = useRef(onFound)
  found.current = onFound
  const [error, setError] = useState('')
  const [blocked, setBlocked] = useState(false)

  useEffect(() => {
    let stream: MediaStream | undefined
    let timer = 0
    let over = false
    const look = async () => {
      const el = video.current
      const text = el?.videoWidth ? await readCode(el, el.videoWidth, el.videoHeight).catch(() => null) : null
      if (over) return
      if (text && isInvite(text)) return found.current(text)
      if (text) setError('Это другой код. Нужен тот, что в приложении на первом телефоне.')
      timer = window.setTimeout(() => void look(), 200)
    }
    const begin = async () => {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } })
      if (over || !video.current) return stream.getTracks().forEach((t) => t.stop())
      video.current.srcObject = stream
      await video.current.play()
      await look()
    }
    begin().catch(() => !over && setBlocked(true))
    return () => {
      over = true
      clearTimeout(timer)
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  const readPhoto = async (file?: File) => {
    if (!file) return
    setError('')
    try {
      const image = await createImageBitmap(file)
      const text = await readCode(image, image.width, image.height)
      if (text && isInvite(text)) return onFound(text)
    } catch { /* не картинка — ниже то же сообщение */ }
    setError('На снимке не видно кода. Снимите его ближе и целиком.')
  }

  return (
    <div {...sheet} className="picker scan">
      <header>
        <button type="button" aria-label="Назад" onClick={onClose}><ArrowLeftIcon className="glyph" weight="bold" /></button>
        <strong>Наведите камеру на код</strong>
      </header>
      {blocked ? <p className="muted">Камера недоступна. Разрешите её в настройках телефона или сделайте снимок кода.</p>
        : <video ref={video} playsInline muted aria-hidden="true" />}
      {error && <p className="error" role="alert">{error}</p>}
      <label className="file">
        Сделать снимок
        <input type="file" accept="image/*" capture="environment"
          onChange={(e) => { void readPhoto(e.target.files?.[0]); e.target.value = '' }} />
      </label>
    </div>
  )
}
