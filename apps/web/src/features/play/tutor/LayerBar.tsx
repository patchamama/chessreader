import type { Lang } from '@chess-ebook/chess-shared'
import { CUE_COLORS, cuesToBoard } from '../../library/narration/cueStyles'
import { usePlayPrefs } from '../playPrefs'
import { LAYERS, type LayerId, type LayerInfo } from './coachPosition'
import { COACH_TEXT } from './coachText'
import { HoverMove } from './HoverMove'
import { stepMarks, type TutorBoard } from './stepMarks'
import { TutorText } from './TutorText'
import { localSan } from '../pieceAnalysis'

/** Each layer in the colour of its arrows. */
const COLOR: Record<LayerId, string> = { danger: CUE_COLORS.target, attack: CUE_COLORS.dubious, trap: CUE_COLORS.pawn, plan: CUE_COLORS.mention }

/** The layers of the board, one or several at once, and what each one says (S1). */
export function LayerBar({ layers, fen, lang, orientation, onCue }: {
  layers: Partial<Record<LayerId, LayerInfo>>; fen: string; lang: Lang; orientation: 'white' | 'black'; onCue: (cue: TutorBoard | null) => void
}) {
  const active = usePlayPrefs((s) => s.layers)
  const set = usePlayPrefs((s) => s.set)
  const t = COACH_TEXT[lang]
  const lines = LAYERS.filter((id) => active.includes(id) && layers[id])
  return (
    <div className="mt-2">
      <div role="group" aria-label={t.ui.layersLabel} className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        {LAYERS.map((id) => {
          const on = active.includes(id)
          return (
            <button key={id} type="button" aria-pressed={on}
              onClick={() => { onCue(null); set({ layers: on ? active.filter((x) => x !== id) : [...active, id] }) }}
              className={`flex items-center justify-center gap-1.5 rounded-lg border-2 px-1 py-1.5 text-sm font-semibold ${on ? 'bg-white text-slate-900' : 'border-[#d2dedb] bg-white/60 text-slate-600 hover:bg-white'}`}
              style={on ? { borderColor: COLOR[id] } : undefined}>
              {/* Filled when the layer has something to show in this position. */}
              <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full border-2" style={{ borderColor: COLOR[id], background: layers[id] ? COLOR[id] : 'transparent' }} />
              {t.layers[id]}
            </button>
          )
        })}
      </div>
      {lines.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1 text-sm text-slate-800">
          {lines.map((id) => (
            <li key={id} className="flex gap-2 rounded-md bg-white px-2 py-1">
              <span aria-hidden="true" className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: COLOR[id] }} />
              <div>
                <TutorText text={layers[id]!.text} fen={fen} lang={lang} orientation={orientation} onCue={onCue} testId={`layer-${id}`}
                  lineCue={{ ...cuesToBoard([layers[id]!.cue]), steps: stepMarks(layers[id]!.steps ?? [], COLOR[id]) }} />
                {layers[id]!.steps && (
                  <p className="mt-0.5">
                    <span data-testid={`steps-${id}`}>
                      {layers[id]!.steps!.map((s, i) => (
                        <span key={s.from + s.to} className="mr-2 whitespace-nowrap"><strong style={{ color: COLOR[id] }}>{i + 1}.</strong> <HoverMove position={s} orientation={orientation} className="font-semibold">{localSan(s.san, lang)}</HoverMove></span>
                      ))}
                    </span>
                    <span className="text-slate-600">{t.ui.ifAllowed}</span>
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
