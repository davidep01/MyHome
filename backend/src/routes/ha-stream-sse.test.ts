import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../lib/ha-ws.js', () => ({
  closeHaWs: vi.fn(),
  getHaWsState: vi.fn(() => 'idle'),
  startEntityFeed: vi.fn(),
  stopEntityFeed: vi.fn(),
  haWsCommand: vi.fn(),
}))
vi.mock('../lib/ha-config.js', () => ({
  currentHAGeneration: () => 'test-generation',
  getHAConfig: vi.fn(async () => ({ haToken: 'secret', haUrl: 'http://192.168.1.2:8123', valid: true })),
  getHABaseUrl: vi.fn(async () => 'http://192.168.1.2:8123'),
}))

import { haRouter } from './ha.js'
import { emitConfigChange } from '../lib/configEvents.js'
import { getStreamStats } from '../lib/ha-stream.js'
import { startEntityFeed } from '../lib/ha-ws.js'

type Frame = { event?: string; id?: string; data?: string }

// Lettura dei frame SSE dallo stream reale del router, senza HA.
async function open(lastEventId?: string) {
  const res = await haRouter.request('/stream', { headers: lastEventId === undefined ? {} : { 'Last-Event-ID': lastEventId } })
  const reader = res.body!.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  const frames: Frame[] = []
  const pump = (async () => {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) return
      buffer += decoder.decode(value, { stream: true })
      let cut = buffer.indexOf('\n\n')
      while (cut >= 0) {
        const frame: Record<string, string> = {}
        for (const line of buffer.slice(0, cut).split('\n')) {
          const at = line.indexOf(':')
          if (at > 0) frame[line.slice(0, at)] = line.slice(at + 1).trim()
        }
        buffer = buffer.slice(cut + 2)
        frames.push(frame)
        cut = buffer.indexOf('\n\n')
      }
    }
  })().catch(() => undefined)
  return { frames, close: async () => { await reader.cancel().catch(() => undefined); await pump } }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 30))
const withType = (frames: Frame[], type: string) =>
  frames.filter((frame) => frame.event === 'states' && frame.data && (JSON.parse(frame.data) as { type: string }).type === type)

afterEach(() => { vi.clearAllMocks() })

describe.sequential('GET /api/ha/stream: epoca di avvio e ping config', () => {
  it('id <bootId>:<seq>; stessa epoca riprende, ogni altra variante dà snapshot', async () => {
    const first = await open()
    await settle()
    const handlers = vi.mocked(startEntityFeed).mock.calls.at(-1)![0]
    handlers.onSnapshot([{ entity_id: 'light.kitchen', state: 'on' }])
    handlers.onDelta([{ entity_id: 'light.kitchen', state: 'off' }], [])
    await settle()
    const ids = first.frames.map((frame) => frame.id).filter((id): id is string => Boolean(id))
    expect(ids.length).toBeGreaterThan(1)
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}:\d+$/)
    const bootId = ids[0].split(':')[0]
    const seq = getStreamStats().lastEventId
    expect(ids.at(-1)).toBe(`${bootId}:${seq}`)

    // Stessa epoca, seq corrente: resume senza snapshot.
    const resumed = await open(`${bootId}:${seq}`)
    await settle()
    expect(withType(resumed.frames, 'snapshot')).toHaveLength(0)
    await resumed.close()

    // Stessa epoca, seq nel ring (prima dell'ultimo delta): riceve il delta, niente snapshot.
    const partial = await open(`${bootId}:${seq - 1}`)
    await settle()
    expect(withType(partial.frames, 'snapshot')).toHaveLength(0)
    expect(withType(partial.frames, 'delta')).toHaveLength(1)
    await partial.close()

    const fallbacks = [
      `deadbeef:${seq}`, // altra epoca
      String(seq), // id numerico di un client vecchio
      `${bootId}:${seq}x`,
      `${bootId.slice(0, 7)}G:${seq}`, // carattere fuori dall'esadecimale minuscolo (deterministico)
      `${bootId.slice(0, 7)}F:${seq}`, // maiuscola: l'epoca è sempre minuscola
      `${bootId}:`,
      `${bootId}:${'9'.repeat(40)}`, // troppo lungo
      'x'.repeat(5_000),
      '',
    ]
    for (const header of fallbacks) {
      const client = await open(header)
      await settle()
      expect(withType(client.frames, 'snapshot'), `header ${header.slice(0, 20)}`).toHaveLength(1)
      await client.close()
    }
    await first.close()
  })

  it('invia {"type":"config"} senza id e fuori dal ring', async () => {
    const client = await open()
    await settle()
    const idsBefore = client.frames.filter((frame) => frame.id).length
    const seqBefore = getStreamStats().lastEventId
    emitConfigChange()
    await settle()
    const pings = client.frames.filter((frame) => frame.data === '{"type":"config"}')
    expect(pings).toHaveLength(1)
    expect(pings[0].event).toBe('states')
    expect(pings[0].id).toBeUndefined()
    expect(client.frames.filter((frame) => frame.id)).toHaveLength(idsBefore)
    expect(getStreamStats().lastEventId).toBe(seqBefore)

    // Un nuovo client non riceve alcun config rigiocato.
    const late = await open()
    await settle()
    expect(late.frames.filter((frame) => frame.data === '{"type":"config"}')).toHaveLength(0)
    await late.close()
    await client.close()
  })
})
