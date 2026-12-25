import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSettingsStore } from '../../../shared/settings/settingsStore'
import { appSpeaker } from './appSpeaker'

class FakeAudio {
  static played: FakeAudio[] = []
  onended: (() => void) | null = null
  onerror: (() => void) | null = null
  playbackRate = 1
  paused = true
  src: string
  constructor(src: string) { this.src = src }
  play() { this.paused = false; FakeAudio.played.push(this); return Promise.resolve() }
  pause() { this.paused = true }
}
const spoken: string[] = []
const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve() }
let calls: { url: string; init: RequestInit }[] = []

beforeEach(() => {
  useSettingsStore.getState().reset()
  FakeAudio.played = []
  spoken.length = 0
  calls = []
  vi.stubGlobal('Audio', FakeAudio)
  vi.stubGlobal('SpeechSynthesisUtterance', class { text: string; onend?: () => void; constructor(t: string) { this.text = t } })
  vi.stubGlobal('speechSynthesis', { getVoices: () => [], cancel: () => {}, speak: (u: { text: string; onend?: () => void }) => { spoken.push(u.text); u.onend?.() } })
  URL.createObjectURL = vi.fn(() => `blob:${calls.length}`)
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    return url.endsWith('/models')
      ? new Response(JSON.stringify({ data: [{ id: 'x/chat' }, { id: 'x/kokoro' }] }), { status: 200 })
      : new Response(new Uint8Array([1, 2]), { status: 200 })
  }))
})
afterEach(() => vi.unstubAllGlobals())

const useServer = (extra = {}) => useSettingsStore.getState().set({
  voiceProvider: 'compatible', voiceBaseUrl: 'http://localhost:4000/v1/', voiceKey: 'k', voiceModel: 'x/kokoro', ...extra,
})

describe('the voice of the app', () => {
  it('is the browser voice unless a voice server is chosen', async () => {
    await appSpeaker().speak('Hola', 'es', 1)
    expect(spoken).toEqual(['Hola'])
    expect(calls).toEqual([])
  })

  it('asks the voice server for the sentence and resolves when it has been heard', async () => {
    useServer({ voiceRate: 1.5 })
    let done = false
    const p = appSpeaker().speak('Caballo f3', 'es', 1).then(() => { done = true })
    await vi.waitFor(() => expect(FakeAudio.played).toHaveLength(1))
    expect(calls[0].url).toBe('http://localhost:4000/v1/audio/speech')
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ model: 'x/kokoro', voice: 'ef_dora', input: 'Caballo f3', response_format: 'mp3' })
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer k')
    expect(FakeAudio.played[0].playbackRate).toBe(1.5)
    expect(done).toBe(false)
    FakeAudio.played[0].onended!()
    await p
    expect(done).toBe(true)
  })

  it('says one sentence after the other and asks only once for the same one', async () => {
    useServer()
    const s = appSpeaker()
    const a = s.speak('Uno', 'es', 1)
    const b = s.speak('Uno', 'es', 1)
    await vi.waitFor(() => expect(FakeAudio.played).toHaveLength(1))
    await flush()
    expect(FakeAudio.played).toHaveLength(1)
    FakeAudio.played[0].onended!()
    await a
    await vi.waitFor(() => expect(FakeAudio.played).toHaveLength(2))
    FakeAudio.played[1].onended!()
    await b
    expect(calls).toHaveLength(1)
  })

  it('finds the speech model of the server when none is written', async () => {
    useServer({ voiceModel: '' })
    void appSpeaker().speak('Hola', 'en', 1)
    await vi.waitFor(() => expect(FakeAudio.played).toHaveLength(1))
    expect(JSON.parse(calls.at(-1)!.init.body as string)).toMatchObject({ model: 'x/kokoro', voice: 'af_heart' })
  })

  it('uses the address and the key of the AI assistant when its own are empty', async () => {
    useServer({ voiceBaseUrl: '', voiceKey: '', aiProvider: 'openai-compatible', aiBaseUrl: 'http://localhost:9/v1', aiKey: 'ai' })
    void appSpeaker().speak('Hola', 'es', 1)
    await vi.waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0].url).toBe('http://localhost:9/v1/audio/speech')
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer ai')
  })

  it('falls back to the browser voice when the server fails, and for a language it has no voice for', async () => {
    useServer()
    vi.stubGlobal('fetch', vi.fn(async () => new Response('no', { status: 500 })))
    await appSpeaker().speak('Hola', 'es', 1)
    await appSpeaker().speak('Hallo', 'de', 1)
    expect(spoken).toEqual(['Hola', 'Hallo'])
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('cancel stops the sound and drops what was waiting', async () => {
    useServer()
    const s = appSpeaker()
    const a = s.speak('Uno', 'es', 1)
    const b = s.speak('Dos', 'es', 1)
    await vi.waitFor(() => expect(FakeAudio.played).toHaveLength(1))
    s.cancel()
    await Promise.all([a, b])
    expect(FakeAudio.played[0].paused).toBe(true)
    expect(FakeAudio.played).toHaveLength(1)
  })
})
