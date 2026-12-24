/** Sound as the database keeps it: hex text over the Data API, bytes in a bytea column. */
export const toHex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')

export function fromHex(text: string): Uint8Array<ArrayBuffer> {
  const hex = text.replace(/^\\x/, '')
  const bytes = new Uint8Array(hex.length / 2)
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return bytes
}

/** What this browser records, and the plain type the database accepts. mp4 first: every current browser plays it. */
export function recorderType(supported: (type: string) => boolean) {
  for (const record of ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus']) {
    if (supported(record)) return { record, store: record.split(';')[0] }
  }
  return null
}

/** The loudest point of each of `count` slices, scaled so that the loudest of all is 1. */
export function peaksOf(samples: Float32Array, count: number): number[] {
  const size = samples.length / count
  const peaks = Array.from({ length: count }, (_, i) => {
    let max = 0
    for (let j = Math.floor(i * size); j < Math.floor((i + 1) * size); j++) max = Math.max(max, Math.abs(samples[j]))
    return max
  })
  const top = Math.max(...peaks)
  return peaks.map((p) => (top ? Math.round((p / top) * 100) / 100 : 0))
}

/** A wave drawn from the words, one swell for each vowel group: only for the made-up example, which has no sound. */
export function drawnPeaks(words: string): number[] {
  let seed = 7
  const noise = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  return words.toLowerCase().split(/\s+/).flatMap((word) => {
    for (const ch of word) seed += ch.charCodeAt(0)
    const swells = word.match(/[aeiouy]+/g)?.length ?? 1
    return [...Array.from({ length: swells }, () => {
      const top = 0.55 + noise() * 0.45
      return [0.35, 0.8, 1, 0.7, 0.3].map((h) => h * top * (0.8 + noise() * 0.2))
    }).flat(), 0.06, 0.04]
  }).slice(0, 48) // as wide as a recorded one
}
