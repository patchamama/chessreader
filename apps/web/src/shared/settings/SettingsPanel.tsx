import { useState } from 'react'
import { VoiceSettings } from './VoiceSettings'
import { LICHESS_TOKEN_URL } from '../lichess/tokenUrl'
import { lichessAccount } from '../../features/gamesearch/myGames'
import { APP_LANGUAGES, DEFAULT_RESOURCES_URL, NOTATION_STYLES, type AppLanguage, type NotationStyle, type CommentSourcePriority } from './settingsStore'
import { checkResources, resourcesApiUrl, resourcesTokenUrl } from '../../features/library/commentdb/commentLookup'
import { LlmSettings } from '../llm/LlmSettings'
import { useLlm } from '../llm/useLlm'
import { useSettingsStore, BOARD_THEMES, FONT_FAMILIES, STOCKFISH_VERSIONS, APP_THEME_PRESETS, PIECE_THEMES, type BoardTheme, type FontFamily, type EvalBarDirection, type StockfishVersion, type EngineSource,
  type ImageAlign, type HeadingStyle, type EngineVariations, type AppTheme, type PieceTheme } from './settingsStore'

interface SettingsPanelProps {
  onClose: () => void
}

const labelClass = 'block text-xs font-semibold text-gray-300 mb-1 mt-3 break-after-avoid'
const inputClass = 'w-full rounded bg-gray-700 border border-gray-600 px-2 py-1 text-sm text-white focus:outline-none focus:border-amber-400'

const stepBtn =
  'flex h-7 w-7 items-center justify-center rounded border border-gray-600 bg-gray-700 text-white hover:border-amber-400 disabled:opacity-40 disabled:cursor-not-allowed'

/** −/+ stepper row with a centred value. */
function Stepper({
  value,
  onDec,
  onInc,
  decLabel,
  incLabel,
  canDec = true,
  canInc = true,
}: {
  value: string | number
  onDec: () => void
  onInc: () => void
  decLabel: string
  incLabel: string
  canDec?: boolean
  canInc?: boolean
}) {
  return (
    <div className="flex items-center gap-2">
      <button className={stepBtn} aria-label={decLabel} onClick={onDec} disabled={!canDec}>−</button>
      <span className="min-w-8 text-center text-sm font-semibold text-white">{value}</span>
      <button className={stepBtn} aria-label={incLabel} onClick={onInc} disabled={!canInc}>+</button>
    </div>
  )
}

/** On/off pill toggle. */
/** Checks the Lichess token: the account it belongs to. */
function LichessAccountCheck({ token }: { token: string }) {
  const [state, setState] = useState<string | null>(null)
  if (!token) return null
  return (
    <p className="mt-1 text-[11px] text-gray-300">
      <button className="underline" onClick={() => { setState('…'); lichessAccount(token).then((a) => setState(`✓ ${a.username}`), (e: Error) => setState(e.message)) }}>Check the token</button>
      {state && <span className="ml-2">{state}</span>}
    </p>
  )
}

/** GitHub's page for a fine-grained token that can write the resources repository (as the read one, with contents: write). */
function resourcesWriteTokenUrl(url: string): string | null {
  const read = resourcesTokenUrl(url)
  if (!read) return null
  const u = new URL(read)
  const repo = u.searchParams.get('name')?.replace(/^ChessReader /, '') ?? ''
  u.searchParams.set('name', `ChessReader ${repo} (write)`)
  u.searchParams.set('description', `Save suggestions to ${repo} from ChessReader`)
  u.searchParams.set('contents', 'write')
  return u.toString()
}

/** Ask api.github.com (only there) whether the write token can push to the resources repository. */
function WriteTokenCheck({ url, token }: { url: string; token: string }) {
  const [state, setState] = useState<{ ok: boolean; message: string } | null>(null)
  const repo = /^https:\/\/api\.github\.com\/repos\/([\w.-]+)\/([\w.-]+)\/contents$/.exec(resourcesApiUrl(url))
  if (!repo || !token) return null
  const check = async () => {
    setState({ ok: true, message: '…' })
    try {
      const response = await fetch(`https://api.github.com/repos/${repo[1]}/${repo[2]}`, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
      })
      const data = (await response.json().catch(() => null)) as { permissions?: { push?: boolean }; message?: string } | null
      if (!response.ok) setState({ ok: false, message: `GitHub answered ${response.status}${data?.message ? `: ${data.message}` : ''}` })
      else setState(data?.permissions?.push ? { ok: true, message: '✓ can write' } : { ok: false, message: 'read only' })
    } catch (e) {
      setState({ ok: false, message: `Could not reach GitHub: ${(e as Error).message}` })
    }
  }
  return (
    <p className="text-[11px] text-gray-300">
      <button className="underline" onClick={() => void check()}>Check the write token</button>
      {state && <span role="status" aria-label="Write token check" className={`ml-2 ${state.ok ? 'text-green-300' : 'text-red-300'}`}>{state.message}</span>}
    </p>
  )
}

/** Try the resources repository with the URL and token of Settings. */
function ResourcesCheck({ url, token }: { url: string; token: string }) {
  const [state, setState] = useState<{ ok: boolean; message: string } | null>(null)
  if (!url) return null
  return (
    <p className="text-[11px] text-gray-300">
      <button className="underline" onClick={() => { setState({ ok: true, message: '…' }); void checkResources().then(setState) }}>Check the repository{token ? ' and the token' : ''}</button>
      {state && <span role="status" className={`ml-2 ${state.ok ? 'text-green-300' : 'text-red-300'}`}>{state.message}</span>}
    </p>
  )
}

function Toggle({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={`flex-1 rounded py-1 text-xs border transition-colors ${
        on
          ? 'bg-amber-400 text-gray-900 border-amber-400 font-semibold'
          : 'bg-gray-700 text-gray-200 border-gray-600 hover:border-amber-400'
      }`}
    >
      {label}: {on ? 'On' : 'Off'}
    </button>
  )
}

export default function SettingsPanel({ onClose }: SettingsPanelProps) {
  const s = useSettingsStore()
  const llm = useLlm()
  const [maximised, setMaximised] = useState(false)
  const choice = (active: boolean) =>
    `flex-1 rounded py-1 text-xs border transition-colors ${
      active
        ? 'bg-amber-400 text-gray-900 border-amber-400 font-semibold'
        : 'bg-gray-700 text-gray-200 border-gray-600 hover:border-amber-400'
    }`

  return (
    <div className="fixed inset-0 z-50 flex">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />

      {/* Panel */}
      <div
        data-testid="settings-panel"
        className={`relative ml-auto h-full bg-gray-900 shadow-2xl overflow-y-auto p-4 ${
          maximised ? 'w-full block columns-1 gap-8 sm:columns-2 lg:columns-3 [&>*]:break-inside-avoid' : 'w-80 flex flex-col gap-1'
        }`}
      >
        <div className="flex items-center justify-between mb-2 [column-span:all]">
          <h2 className="text-base font-bold text-white">Settings</h2>
          <button
            onClick={() => setMaximised((m) => !m)}
            className="ml-auto mr-3 text-gray-400 hover:text-white text-sm leading-none"
            aria-label={maximised ? 'Restore settings size' : 'Maximise settings'}
            title={maximised ? 'Restore settings size' : 'Maximise settings'}
          >
            {maximised ? '🗗' : '🗖'}
          </button>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-white text-lg leading-none"
            aria-label="Close settings"
          >
            ✕
          </button>
        </div>

        {/* Language */}
        <label className={labelClass} htmlFor="settings-language">Language (commentary and narration)</label>
        <select
          id="settings-language"
          className={inputClass}
          value={s.language}
          onChange={(e) => s.set({ language: e.target.value as AppLanguage })}
        >
          {(Object.keys(APP_LANGUAGES) as AppLanguage[]).map((l) => (
            <option key={l} value={l}>{APP_LANGUAGES[l]}</option>
          ))}
        </select>

        {/* Piece notation: figurines or the letters of the language, everywhere moves are written */}
        <label className={labelClass} htmlFor="settings-notation">Piece notation</label>
        <select
          id="settings-notation"
          className={inputClass}
          value={s.notationStyle}
          onChange={(e) => s.set({ notationStyle: e.target.value as NotationStyle })}
        >
          {(Object.keys(NOTATION_STYLES) as NotationStyle[]).map((n) => (
            <option key={n} value={n}>{NOTATION_STYLES[n]}</option>
          ))}
        </select>

        <VoiceSettings />

        <LlmSettings />

        <label className="mt-3 flex items-center gap-2 text-xs text-gray-700">
          <input type="checkbox" checked={s.autoscroll} onChange={(e) => s.set({ autoscroll: e.target.checked })} />
          Autoscroll: keep the move being played or narrated in view
        </label>
        <label className={labelClass} htmlFor="move-pause">Pause after each move in the narration and the audio: {s.narrationMovePause} s</label>
        <input id="move-pause" type="range" min={0} max={5} step={0.5} className="w-full" value={s.narrationMovePause} onChange={(e) => s.set({ narrationMovePause: Number(e.target.value) })} />

        {/* Accounts */}
        <p className="mt-4 text-xs font-bold uppercase tracking-wider text-amber-400">Accounts</p>
        <label className={labelClass} htmlFor="lichess-token">Lichess token (masters database, your games, puzzles and playing; kept in this browser, sent only to Lichess)</label>
        <input id="lichess-token" type="password" autoComplete="off" className={inputClass} value={s.lichessToken} onChange={(e) => s.set({ lichessToken: e.target.value.trim() })} />
        <LichessAccountCheck token={s.lichessToken} />
        <a className="mt-1 block text-[11px] text-blue-600 underline" href={LICHESS_TOKEN_URL} target="_blank" rel="noreferrer">
          Create a Lichess token ↗
        </a>
        <label className={labelClass} htmlFor="chesscom-user">Chess.com user name</label>
        <input id="chesscom-user" autoComplete="off" className={inputClass} value={s.chessComUser} onChange={(e) => s.set({ chessComUser: e.target.value.trim() })} />
        <p className="mt-1 text-[10px] text-gray-400">Chess.com offers only a public, read-only API: your games and ratings can be read with your user name (no password); playing on chess.com from here is not possible.</p>

        {/* Narration */}
        <label className={labelClass}>Narration: repeat an unanswered move after (seconds, 0 = never)</label>
        <Stepper
          value={s.narrationRepeatSeconds}
          onDec={() => s.set({ narrationRepeatSeconds: Math.max(0, s.narrationRepeatSeconds - 1) })}
          onInc={() => s.set({ narrationRepeatSeconds: Math.min(60, s.narrationRepeatSeconds + 1) })}
          decLabel="Decrease repeat delay"
          incLabel="Increase repeat delay"
          canDec={s.narrationRepeatSeconds > 0}
        />
        <label className={labelClass}>Narration: move announcements</label>
        <div className="flex gap-2">
          <Toggle on={s.narrationSayColor} onClick={() => s.set({ narrationSayColor: !s.narrationSayColor })} label="Say colour" />
        </div>
        <div className="mt-1 flex gap-2">
          {(['white', 'both', 'none'] as const).map((v) => (
            <button key={v} className={choice(s.narrationSayNumber === v)} onClick={() => s.set({ narrationSayNumber: v })}>
              {v === 'white' ? 'Number: White' : v === 'both' ? 'Number: both' : 'No number'}
            </button>
          ))}
        </div>

        {/* Help mode */}
        <label className={labelClass}>Help mode: colour the moves of the selected piece (red = bad)</label>
        <div className="flex gap-2">
          <Toggle on={s.moveHints} onClick={() => s.set({ moveHints: !s.moveHints })} label="Move hints" />
        </div>

        {/* App theme */}
        <label className={labelClass}>App theme</label>
        <div className="flex gap-2">
          {(Object.keys(APP_THEME_PRESETS) as AppTheme[]).map((t) => (
            <button
              key={t}
              onClick={() => s.applyAppTheme(t)}
              className={`flex-1 rounded py-1 text-xs border transition-colors ${
                s.appTheme === t
                  ? 'bg-amber-400 text-gray-900 border-amber-400 font-semibold'
                  : 'bg-gray-700 text-gray-200 border-gray-600 hover:border-amber-400'
              }`}
            >
              {APP_THEME_PRESETS[t].label}
            </button>
          ))}
        </div>

        {/* Board theme */}
        <label className={labelClass}>Board theme</label>
        <div className="grid grid-cols-3 gap-1">
          {(Object.entries(BOARD_THEMES) as [BoardTheme, typeof BOARD_THEMES[BoardTheme]][]).map(([key, t]) => (
            <button
              key={key}
              onClick={() => s.set({ boardTheme: key })}
              className={`rounded p-1 text-[11px] font-medium border-2 transition-colors ${
                s.boardTheme === key ? 'border-amber-400' : 'border-transparent'
              }`}
              style={{ background: `linear-gradient(135deg, ${t.light} 50%, ${t.dark} 50%)` }}
              title={t.label}
            >
              <span className="block bg-black/40 rounded px-1 text-white">{t.label}</span>
            </button>
          ))}
        </div>

        {/* Piece theme */}
        <label className={labelClass}>Piece theme</label>
        <select
          value={s.pieceTheme}
          onChange={(e) => s.set({ pieceTheme: e.target.value as PieceTheme })}
          className={inputClass}
        >
          {(Object.entries(PIECE_THEMES) as [PieceTheme, typeof PIECE_THEMES[PieceTheme]][]).map(([key, p]) => (
            <option key={key} value={key}>{p.label}</option>
          ))}
        </select>

        {/* Behavior toggles */}
        <label className={labelClass}>Board behavior</label>
        <div className="flex flex-col gap-2">
          <Toggle
            on={s.showBoardLabels}
            onClick={() => s.set({ showBoardLabels: !s.showBoardLabels })}
            label="Board labels (a-h/1-8)"
          />
          <Toggle
            on={s.fullSquareHighlight}
            onClick={() => s.set({ fullSquareHighlight: !s.fullSquareHighlight })}
            label="Full square highlight"
          />
          <Toggle
            on={s.playMoveSound}
            onClick={() => s.set({ playMoveSound: !s.playMoveSound })}
            label="Play move sound"
          />
        </div>

        {/* Autoplay */}
        <label className={labelClass}>Autoplay move delay (seconds)</label>
        <Stepper
          value={s.autoplayDelay}
          decLabel="Decrease autoplay delay"
          incLabel="Increase autoplay delay"
          canDec={s.autoplayDelay > 1}
          canInc={s.autoplayDelay < 10}
          onDec={() => s.set({ autoplayDelay: Math.max(1, s.autoplayDelay - 1) })}
          onInc={() => s.set({ autoplayDelay: Math.min(10, s.autoplayDelay + 1) })}
        />

        {/* Eval bar direction */}
        <label className={labelClass}>Eval bar direction</label>
        <div className="flex gap-2">
          {(['horizontal', 'vertical'] as EvalBarDirection[]).map((d) => (
            <button
              key={d}
              onClick={() => s.set({ evalBarDirection: d })}
              className={`flex-1 rounded py-1 text-xs border transition-colors ${
                s.evalBarDirection === d
                  ? 'bg-amber-400 text-gray-900 border-amber-400 font-semibold'
                  : 'bg-gray-700 text-gray-200 border-gray-600 hover:border-amber-400'
              }`}
            >
              {d.charAt(0).toUpperCase() + d.slice(1)}
            </button>
          ))}
        </div>

        {/* Stockfish version */}
        <label className={labelClass}>Stockfish engine</label>
        <select
          value={s.stockfishVersion}
          onChange={(e) => s.set({ stockfishVersion: e.target.value as StockfishVersion })}
          className={inputClass}
        >
          {(Object.entries(STOCKFISH_VERSIONS) as [StockfishVersion, typeof STOCKFISH_VERSIONS[StockfishVersion]][]).map(([key, v]) => (
            <option key={key} value={key}>{v.label}</option>
          ))}
        </select>

        <label className={labelClass} htmlFor="recognition">Recognition</label>
        <select
          id="recognition"
          value={s.recognitionAlgorithm}
          onChange={(e) => s.set({ recognitionAlgorithm: Number(e.target.value) as 1 | 2 })}
          className={inputClass}
        >
          <option value="2">Moves with variations</option>
          <option value="1">Main line only</option>
        </select>

        <label className={labelClass} htmlFor="engine-source">Engine source</label>
        <select
          id="engine-source"
          value={s.engineSource}
          onChange={(e) => s.set({ engineSource: e.target.value as EngineSource })}
          className={inputClass}
        >
          <option value="local">Stockfish in this browser</option>
          <option value="lichess-cloud">Lichess cloud first (no local engine when it knows the position)</option>
        </select>

        {/* ── Engine ── */}
        <div className="mt-4 border-t border-gray-700 pt-3">
          <p className="text-xs font-bold text-amber-400 uppercase tracking-wider mb-1">Engine</p>

          <label className={labelClass}>Evaluation</label>
          <div className="flex gap-2">
            <Toggle
              on={s.showEval}
              onClick={() => s.set({ showEval: !s.showEval })}
              label="Show evaluation"
            />
          </div>

          <label className={labelClass}>Depth (plies)</label>
          <Stepper
            value={s.engineDepth}
            decLabel="Decrease depth"
            incLabel="Increase depth"
            canDec={s.engineDepth > 1}
            canInc={s.engineDepth < 40}
            onDec={() => s.set({ engineDepth: Math.max(1, s.engineDepth - 1) })}
            onInc={() => s.set({ engineDepth: Math.min(40, s.engineDepth + 1) })}
          />

          <label className={labelClass}>Variations (max 3)</label>
          <Stepper
            value={s.engineVariations}
            decLabel="Decrease variations"
            incLabel="Increase variations"
            canDec={s.engineVariations > 1}
            canInc={s.engineVariations < 3}
            onDec={() =>
              s.set({ engineVariations: Math.max(1, s.engineVariations - 1) as EngineVariations })
            }
            onInc={() =>
              s.set({ engineVariations: Math.min(3, s.engineVariations + 1) as EngineVariations })
            }
          />

          <label className={labelClass}>Engine arrow</label>
          <div className="flex gap-2">
            <Toggle
              on={s.showEngineArrow}
              onClick={() => s.set({ showEngineArrow: !s.showEngineArrow })}
              label="Show engine move arrow"
            />
            <Toggle
              on={s.hintEval}
              onClick={() => s.set({ hintEval: !s.hintEval })}
              label="Evaluation in move thumbnails"
            />
          </div>

          {/* Human commentary database (book remarks by position) */}
          <label className={labelClass}>Commentary database</label>
          <div className="flex flex-col gap-1.5">
            <Toggle
              on={s.humanComments}
              onClick={() => s.set({ humanComments: !s.humanComments })}
              label="Borrow book remarks on the same position"
            />
            <select
              aria-label="Preferred comment source"
              value={s.commentSourcePriority}
              onChange={(e) => s.set({ commentSourcePriority: e.target.value as CommentSourcePriority })}
              className={inputClass}
            >
              <option value="books">Prefer book comments (Lichess only where a book has none)</option>
              <option value="lichess">Prefer Lichess studies (books as fallback)</option>
              <option value="both">Both (the one in my language first)</option>
            </select>
            {llm.available && (
              <Toggle
                on={s.normalizeWhileCommenting}
                onClick={() => s.set({ normalizeWhileCommenting: !s.normalizeWhileCommenting })}
                label="Standardise borrowed comments while commenting (not with a local assistant)"
              />
            )}
            {llm.available && (
              <Toggle
                on={s.translateMissingComments}
                onClick={() => s.set({ translateMissingComments: !s.translateMissingComments })}
                label="Translate borrowed comments the database lacks (needs the AI assistant)"
              />
            )}
            <input
              aria-label="Commentary database URL"
              placeholder={DEFAULT_RESOURCES_URL}
              value={s.commentDbUrl}
              onChange={(e) => s.set({ commentDbUrl: e.target.value.trim() })}
              className={inputClass}
            />
            <input
              aria-label="Commentary database token"
              type="password"
              autoComplete="off"
              placeholder="GitHub token (contents: read), only for a private repository"
              value={s.commentDbToken}
              onChange={(e) => s.set({ commentDbToken: e.target.value.trim() })}
              className={inputClass}
            />
            {resourcesTokenUrl(s.commentDbUrl) && (
              <p className="text-[11px] text-gray-300">
                <a className="underline" href={resourcesTokenUrl(s.commentDbUrl)!} target="_blank" rel="noreferrer">Create a token for this repository ↗</a>
                {' '}— on GitHub choose "Only select repositories" and pick it; Contents: read-only is already set.
              </p>
            )}
            <ResourcesCheck url={s.commentDbUrl} token={s.commentDbToken} />
            <input
              aria-label="Resources write token"
              type="password"
              autoComplete="off"
              placeholder="GitHub token (contents: write), only to save suggestions"
              value={s.resourcesWriteToken}
              onChange={(e) => s.set({ resourcesWriteToken: e.target.value.trim() })}
              className={inputClass}
            />
            {resourcesWriteTokenUrl(s.commentDbUrl) && (
              <p className="text-[11px] text-gray-300">
                <a className="underline" href={resourcesWriteTokenUrl(s.commentDbUrl)!} target="_blank" rel="noreferrer">Create a write token for this repository ↗</a>
                {' '}— choose "Only select repositories" and pick it; Contents: read and write is already set. It is sent only to api.github.com.
              </p>
            )}
            <WriteTokenCheck url={s.commentDbUrl} token={s.resourcesWriteToken} />
            {s.hiddenExamples.length > 0 && (
              <button className="self-start text-[11px] text-gray-300 underline" onClick={() => s.set({ hiddenExamples: [] })}>
                Show all examples ({s.hiddenExamples.length} hidden)
              </button>
            )}
            {s.commentDbUrl !== DEFAULT_RESOURCES_URL && (
              <button className="self-start text-[11px] text-gray-300 underline" onClick={() => s.set({ commentDbUrl: DEFAULT_RESOURCES_URL })}>Use the default repository</button>
            )}
            <p className="text-[10px] text-gray-400">A GitHub repository URL or any URL that serves its files. With a server the database is read there; the token stays in this browser and is sent only to GitHub.</p>
          </div>
        </div>

        {/* Font family */}
        <label className={labelClass}>Font family</label>
        <select
          value={s.fontFamily}
          onChange={(e) => s.set({ fontFamily: e.target.value as FontFamily })}
          className={inputClass}
        >
          {(Object.entries(FONT_FAMILIES) as [FontFamily, typeof FONT_FAMILIES[FontFamily]][]).map(([key, f]) => (
            <option key={key} value={key}>{f.label}</option>
          ))}
        </select>

        {/* Font size */}
        <label className={labelClass}>Font size — {s.fontSize}px</label>
        <input
          type="range" min={12} max={22} step={1}
          value={s.fontSize}
          onChange={(e) => s.set({ fontSize: Number(e.target.value) })}
          className="w-full accent-amber-400"
        />

        {/* Background color */}
        <label className={labelClass}>Background color</label>
        <div className="flex gap-2 items-center">
          <input
            type="color"
            value={s.bgColor}
            onChange={(e) => s.set({ bgColor: e.target.value })}
            className="w-8 h-8 rounded cursor-pointer border-0 bg-transparent"
          />
          <input
            type="text"
            value={s.bgColor}
            onChange={(e) => s.set({ bgColor: e.target.value })}
            className={`${inputClass} flex-1`}
            maxLength={7}
          />
        </div>

        {/* Text color */}
        <label className={labelClass}>Text color</label>
        <div className="flex gap-2 items-center">
          <input
            type="color"
            value={s.textColor}
            onChange={(e) => s.set({ textColor: e.target.value })}
            className="w-8 h-8 rounded cursor-pointer border-0 bg-transparent"
          />
          <input
            type="text"
            value={s.textColor}
            onChange={(e) => s.set({ textColor: e.target.value })}
            className={`${inputClass} flex-1`}
            maxLength={7}
          />
        </div>

        {/* Horizontal margin */}
        <label className={labelClass} htmlFor="page-width">Page width (desktop)</label>
        <select id="page-width" value={s.pageWidth} onChange={(e) => s.set({ pageWidth: e.target.value as 'normal' | 'wide' | 'full' })} className={inputClass}>
          <option value="normal">Normal</option>
          <option value="wide">Wide</option>
          <option value="full">Whole window</option>
        </select>
        <label className={labelClass} htmlFor="chapter-title-separator">Chapter title separator</label>
        <input
          id="chapter-title-separator"
          type="text"
          value={s.chapterTitleSeparator}
          onChange={(e) => s.set({ chapterTitleSeparator: e.target.value })}
          placeholder=" - "
          maxLength={8}
          title='Joins the lines of a chapter title, e.g. "Capítulo dos - Emanuel II"'
          className={inputClass}
        />

        <div className="mt-2"><Toggle on={s.statusFooter} onClick={() => s.set({ statusFooter: !s.statusFooter })} label="Status bar at the bottom" /></div>

        <label className={labelClass}>Horizontal margin — {s.marginH}rem</label>
        <input
          type="range" min={0} max={6} step={0.5}
          value={s.marginH}
          onChange={(e) => s.set({ marginH: Number(e.target.value) })}
          className="w-full accent-amber-400"
        />

        {/* ── EPUB Layout ── */}
        <div className="mt-4 border-t border-gray-700 pt-3">
          <p className="text-xs font-bold text-amber-400 uppercase tracking-wider mb-1">EPUB Layout</p>

          {/* Headings */}
          {(['h1','h2','h3','h4','h5'] as const).map((tag) => {
            const h = s.epub[tag] as HeadingStyle
            const patchH = (patch: Partial<HeadingStyle>) =>
              s.set({ epub: { ...s.epub, [tag]: { ...h, ...patch } } })
            return (
              <div key={tag} className="mb-2">
                <label className={labelClass}>{tag.toUpperCase()}</label>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => patchH({ bold: !h.bold })}
                    className={`rounded px-2 py-0.5 text-xs font-bold border transition-colors ${h.bold ? 'bg-amber-400 text-gray-900 border-amber-400' : 'bg-gray-700 text-gray-300 border-gray-600'}`}
                  >B</button>
                  <button
                    onClick={() => patchH({ italic: !h.italic })}
                    className={`rounded px-2 py-0.5 text-xs italic border transition-colors ${h.italic ? 'bg-amber-400 text-gray-900 border-amber-400' : 'bg-gray-700 text-gray-300 border-gray-600'}`}
                  >I</button>
                  <span className="text-xs text-gray-400 ml-auto">Size +{h.sizeDelta}px</span>
                </div>
                <input
                  type="range" min={-4} max={16} step={1}
                  value={h.sizeDelta}
                  onChange={(e) => patchH({ sizeDelta: Number(e.target.value) })}
                  className="w-full accent-amber-400 mt-1"
                />
              </div>
            )
          })}

          {/* Paragraph spacing */}
          <label className={labelClass}>Paragraph spacing — {s.epub.paragraphSpacing}rem</label>
          <input
            type="range" min={0} max={4} step={0.25}
            value={s.epub.paragraphSpacing}
            onChange={(e) => s.set({ epub: { ...s.epub, paragraphSpacing: Number(e.target.value) } })}
            className="w-full accent-amber-400"
          />

          {/* Paragraph indent */}
          <label className={labelClass}>First-line indent — {s.epub.paragraphIndent}rem</label>
          <input
            type="range" min={0} max={4} step={0.25}
            value={s.epub.paragraphIndent}
            onChange={(e) => s.set({ epub: { ...s.epub, paragraphIndent: Number(e.target.value) } })}
            className="w-full accent-amber-400"
          />

          {/* Image alignment */}
          <label className={labelClass}>Image alignment</label>
          <div className="flex gap-2">
            {(['left','center','right'] as ImageAlign[]).map((align) => (
              <button
                key={align}
                onClick={() => s.set({ epub: { ...s.epub, imageAlign: align } })}
                className={`flex-1 rounded py-1 text-xs border capitalize transition-colors ${
                  s.epub.imageAlign === align
                    ? 'bg-amber-400 text-gray-900 border-amber-400 font-semibold'
                    : 'bg-gray-700 text-gray-200 border-gray-600 hover:border-amber-400'
                }`}
              >{align}</button>
            ))}
          </div>
        </div>

        {/* Reset */}
        <button
          onClick={s.reset}
          className="mt-4 w-full rounded py-1.5 text-xs bg-gray-700 text-gray-300 hover:bg-gray-600 border border-gray-600"
        >
          Reset to defaults
        </button>
      </div>
    </div>
  )
}
