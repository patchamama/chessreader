import type { Lang } from '@chess-ebook/chess-shared'
import { defaultBaseUrl } from '../../../shared/llm/types'
import { useSettingsStore } from '../../../shared/settings/settingsStore'
import { browserSpeaker, type Speaker } from './speaker'

/**
 * The voice chosen in Settings, for everything said live (narration, analysis,
 * the tutor of Play): the browser's, or a server that speaks OpenAI's
 * `/audio/speech` — Kokoro and others run on the user's own computer. Whatever
 * the server cannot say, the browser says.
 */

/** Kokoro's voice for each language; it has none for German. */
const DEFAULT_VOICE: Partial<Record<Lang, string>> = { es: 'ef_dora', en: 'af_heart' }
/** Sentences kept ready: a game repeats many of them. */
const MAX_CACHED = 80

const sounds = new Map<string, Promise<string>>()
const speechModels = new Map<string, Promise<string>>()

/** Where the voice server is; its address and key default to the AI assistant's. */
export function voiceServer(): { baseUrl: string; apiKey: string } {
  const s = useSettingsStore.getState()
  const ai = s.aiProvider === 'none' || s.aiProvider === 'anthropic' ? null : { baseUrl: s.aiBaseUrl.trim() || defaultBaseUrl(s.aiProvider), apiKey: s.aiKey.trim() }
  const own = s.voiceBaseUrl.trim()
  return {
    baseUrl: (own || ai?.baseUrl || '').replace(/\/+$/, ''),
    // The assistant's key goes only to the assistant's own address.
    apiKey: s.voiceKey.trim() || (!own || own.replace(/\/+$/, '') === ai?.baseUrl.replace(/\/+$/, '') ? ai?.apiKey ?? '' : ''),
  }
}

const authHeader = (apiKey: string): Record<string, string> => (apiKey ? { Authorization: `Bearer ${apiKey}` } : {})

/** The model that speaks: the one written in Settings, else the first of the server that sounds like one. */
function speechModel(baseUrl: string, apiKey: string): Promise<string> {
  const written = useSettingsStore.getState().voiceModel.trim()
  if (written) return Promise.resolve(written)
  let found = speechModels.get(baseUrl)
  if (!found) {
    found = fetch(`${baseUrl}/models`, { headers: authHeader(apiKey) })
      .then((r) => r.json() as Promise<{ data?: { id?: string }[] }>)
      .then((d) => (d.data ?? []).map((m) => m.id ?? '').find((id) => /kokoro|tts|speech/i.test(id)) ?? 'tts-1')
    speechModels.set(baseUrl, found)
    found.catch(() => speechModels.delete(baseUrl))
  }
  return found
}

/** The sound of a sentence from the voice server, as a URL to play. */
export function serverSpeech(text: string, lang: Lang): Promise<string> {
  const { voiceName, voiceModel } = useSettingsStore.getState()
  const voice = voiceName.trim() || DEFAULT_VOICE[lang]
  const { baseUrl, apiKey } = voiceServer()
  if (!voice) return Promise.reject(new Error('The voice server has no voice for this language.'))
  if (!baseUrl) return Promise.reject(new Error('Set the address of the voice server.'))
  const key = [baseUrl, voiceModel, voice, text].join('\n')
  const ready = sounds.get(key)
  if (ready) return ready
  const sound = (async () => {
    const response = await fetch(`${baseUrl}/audio/speech`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeader(apiKey) },
      body: JSON.stringify({ model: await speechModel(baseUrl, apiKey), voice, input: text, response_format: 'mp3' }),
    })
    if (!response.ok) throw new Error(`The voice server answered ${response.status}.`)
    return URL.createObjectURL(await response.blob())
  })()
  sounds.set(key, sound)
  sound.catch(() => sounds.delete(key))
  if (sounds.size > MAX_CACHED) {
    const [oldest, old] = sounds.entries().next().value!
    sounds.delete(oldest)
    void old.then((url) => URL.revokeObjectURL(url)).catch(() => undefined)
  }
  return sound
}

export function appSpeaker(): Speaker {
  const browser = browserSpeaker()
  let queue: Promise<void> = Promise.resolve()
  let turn = 0
  let stop: (() => void) | null = null

  const play = (url: string, rate: number) => new Promise<void>((resolve, reject) => {
    const audio = new Audio(url)
    audio.playbackRate = rate * useSettingsStore.getState().voiceRate
    stop = () => { audio.pause(); resolve() }
    audio.onended = () => resolve()
    audio.onerror = () => reject(new Error('The sound could not be played.'))
    audio.play().catch(reject)
  }).finally(() => { stop = null })

  return {
    speak(text, lang, rate) {
      if (useSettingsStore.getState().voiceProvider !== 'compatible') return browser.speak(text, lang, rate)
      const mine = turn
      // Asked for at once, said in order.
      const sound = serverSpeech(text, lang)
      sound.catch(() => undefined)
      const said = queue.then(async () => {
        if (mine !== turn) return
        try {
          const url = await sound
          if (mine === turn) await play(url, rate)
        } catch {
          if (mine === turn) await browser.speak(text, lang, rate)
        }
      })
      queue = said
      return said
    },
    cancel() {
      turn++
      stop?.()
      browser.cancel()
    },
  }
}
