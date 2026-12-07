import { describe, expect, it } from 'vitest'
import { CameraSnapshotCache, SNAPSHOT_MAX_BYTES, type SnapshotFetchResult } from './camera-snapshot-cache.js'

const frame = (n: number): SnapshotFetchResult => ({ ok: true, status: 200, bytes: new Uint8Array([n, 1, 2]), contentType: 'image/jpeg' })

describe('CameraSnapshotCache', () => {
  it('una sola fetch per entità nella finestra di 10 s', async () => {
    let now = 1_000
    let calls = 0
    const cache = new CameraSnapshotCache({ now: () => now })
    const fetcher = async () => { calls += 1; return frame(calls) }
    const first = await cache.get('camera.a', fetcher)
    now += 9_000
    const second = await cache.get('camera.a', fetcher)
    expect(calls).toBe(1)
    expect(second).toEqual(first)
    now += 1_001
    await cache.get('camera.a', fetcher)
    expect(calls).toBe(2)
  })

  it('coalesce le richieste concorrenti', async () => {
    let calls = 0
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const cache = new CameraSnapshotCache()
    const fetcher = async () => { calls += 1; await gate; return frame(9) }
    const pending = [cache.get('camera.a', fetcher), cache.get('camera.a', fetcher), cache.get('camera.a', fetcher)]
    release()
    const outcomes = await Promise.all(pending)
    expect(calls).toBe(1)
    expect(outcomes.every((o) => o.ok)).toBe(true)
  })

  it('entità diverse non si condividono', async () => {
    let calls = 0
    const cache = new CameraSnapshotCache()
    const fetcher = async () => { calls += 1; return frame(calls) }
    await cache.get('camera.a', fetcher)
    await cache.get('camera.b', fetcher)
    expect(calls).toBe(2)
  })

  it('errori non memorizzati; fotogramma scaduto servito solo entro il limite', async () => {
    let now = 0
    const cache = new CameraSnapshotCache({ now: () => now })
    expect(await cache.get('camera.a', async () => ({ ok: false, status: 500 }))).toEqual({ ok: false, status: 500 })
    now = 1
    await cache.get('camera.a', async () => frame(1))
    now = 20_000
    const stale = await cache.get('camera.a', async () => ({ ok: false, status: 502 }))
    expect(stale).toMatchObject({ ok: true, entry: { at: 1 } })
    now = 100_000
    expect(await cache.get('camera.a', async () => { throw new Error('boom') })).toEqual({ ok: false, status: 502 })
  })

  it('rifiuta fotogrammi vuoti o oltre il tetto', async () => {
    const cache = new CameraSnapshotCache()
    const huge = { ok: true, status: 200, bytes: new Uint8Array(SNAPSHOT_MAX_BYTES + 1), contentType: 'image/jpeg' }
    expect(await cache.get('camera.a', async () => huge)).toEqual({ ok: false, status: 502 })
    expect(await cache.get('camera.b', async () => ({ ok: true, status: 200, bytes: new Uint8Array(0), contentType: 'image/jpeg' }))).toEqual({ ok: false, status: 502 })
  })
})
