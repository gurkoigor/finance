interface Detector { detect(source: CanvasImageSource): Promise<{ rawValue: string }[]> }

/** Крупнее не нужно: распознавание станет медленным. */
const SIDE = 800

/** Текст QR-кода с кадра камеры или со снимка; null — кода не видно. */
export async function readCode(source: CanvasImageSource, width: number, height: number): Promise<string | null> {
  const Native = (window as unknown as { BarcodeDetector?: new (o: object) => Detector }).BarcodeDetector
  if (Native) {
    try {
      const [code] = await new Native({ formats: ['qr_code'] }).detect(source)
      if (code) return code.rawValue
    } catch { /* есть не во всех сборках Android: ниже свой способ */ }
  }
  const scale = Math.min(1, SIDE / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.drawImage(source, 0, 0, canvas.width, canvas.height)
  const image = context.getImageData(0, 0, canvas.width, canvas.height)
  const { default: decodeQR } = await import('qr/decode.js')
  try {
    return decodeQR(image, { timeLimit: 150 })
  } catch {
    return null
  }
}
