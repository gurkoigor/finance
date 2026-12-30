import encodeQR from 'qr'
import decodeQR from 'qr/decode.js'
import { expect, it } from 'vitest'
import { encrypt, deriveKey, newSalt } from '../src/sync/crypto'
import { isInvite } from '../src/sync/invite'

it('код помещается в QR и читается обратно', async () => {
  const salt = newSalt()
  const { iterations, iv, data } = JSON.parse(await encrypt('r'.repeat(64), await deriveKey('1234', salt, 1000), salt, 1000))
  const text = ['FINANCE1', iterations, salt, iv, data].join(' ')
  expect(isInvite(text)).toBe(true)
  const rows = encodeQR(text, 'raw', { ecc: 'medium', border: 3 })
  const scale = 6
  const side = rows.length * scale
  const image = new Uint8Array(side * side * 4).fill(255)
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++)
      if (rows[Math.floor(y / scale)][Math.floor(x / scale)]) image.fill(0, (y * side + x) * 4, (y * side + x) * 4 + 3)
  expect(decodeQR({ width: side, height: side, data: image })).toBe(text)
})
