import { describe, expect, it } from 'vitest'
import { drawnPeaks, fromHex, peaksOf, recorderType, toHex } from './audio'

describe('hex', () => {
  it('brings every byte back, in the form the database answers with', () => {
    const bytes = Uint8Array.from({ length: 256 }, (_, i) => i)
    expect(toHex(bytes)).toHaveLength(512)
    expect(fromHex(`\\x${toHex(bytes)}`)).toEqual(bytes)
  })
})

describe('recorderType', () => {
  it('prefers mp4, which every current browser plays, and falls back to webm', () => {
    expect(recorderType(() => true)).toEqual({ record: 'audio/mp4;codecs=mp4a.40.2', store: 'audio/mp4' })
    expect(recorderType((t) => t.includes('webm'))).toEqual({ record: 'audio/webm;codecs=opus', store: 'audio/webm' })
    expect(recorderType(() => false)).toBeNull()
  })
})

describe('peaksOf', () => {
  it('gives the loudest point of each slice, scaled to the loudest of all', () => {
    expect(peaksOf(Float32Array.from([0, 0.1, -0.5, 0.2, 0, 0]), 3)).toEqual([0.2, 1, 0])
  })
  it('stays flat for silence', () => {
    expect(peaksOf(new Float32Array(8), 4)).toEqual([0, 0, 0, 0])
  })
})

describe('drawnPeaks', () => {
  it('draws the same wave for the same words, and a longer one for more words', () => {
    expect(drawnPeaks('A bus.')).toEqual(drawnPeaks('A bus.'))
    expect(drawnPeaks('A firefighter, but only for cats.').length).toBeGreaterThan(drawnPeaks('A bus.').length)
    expect(Math.max(...drawnPeaks('A bus.'))).toBeLessThanOrEqual(1)
  })
})
