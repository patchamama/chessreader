import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import PositionComments from './PositionComments'
import { useSettingsStore } from '../../shared/settings/settingsStore'
import { lookupPositionComments, type HumanComment } from '../library/commentdb/commentLookup'

vi.mock('../library/commentdb/commentLookup', async (orig) => ({
  ...(await orig<typeof import('../library/commentdb/commentLookup')>()),
  lookupPositionComments: vi.fn(async () => []),
}))
vi.mock('../database/CommentDetailsModal', () => ({
  default: ({ comment, onClose }: { comment: { text: string }; onClose: () => void }) => (
    <div role="dialog" aria-label="editor">{comment.text}<button onClick={onClose}>close-editor</button></div>
  ),
}))

const FEN = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
const mk = (id: number, text: string, lang: string, translations?: Record<string, string>): HumanComment => ({
  id, text, lang, ply: 1, san: 'e4', gameId: 'g', label: null, source: { kind: 'book', title: 'Book', author: null }, translations,
})

beforeEach(() => {
  useSettingsStore.setState({ language: 'es', notationStyle: 'letters' })
  vi.mocked(lookupPositionComments).mockReset()
})

describe('PositionComments', () => {
  it('shows the comments in the board language, counted', async () => {
    vi.mocked(lookupPositionComments).mockResolvedValue([mk(1, 'Texto uno', 'es'), mk(2, 'English two', 'en', { es: 'Traducido dos' }), mk(3, 'Only English', 'en')])
    render(<PositionComments fen={FEN} />)
    expect(await screen.findByText('Texto uno')).toBeInTheDocument()
    expect(screen.getByText('Traducido dos')).toBeInTheDocument()
    expect(screen.queryByText('Only English')).toBeNull()
    expect(screen.getByText('2 comentarios para esta posición')).toBeInTheDocument()
  })

  it('falls back to English when none exists in the language', async () => {
    vi.mocked(lookupPositionComments).mockResolvedValue([mk(1, 'Only English', 'en'), mk(2, 'Nur Deutsch', 'de')])
    render(<PositionComments fen={FEN} />)
    expect(await screen.findByText('Only English')).toBeInTheDocument()
    expect(screen.queryByText('Nur Deutsch')).toBeNull()
    expect(screen.getByText('1 comentario para esta posición')).toBeInTheDocument()
  })

  it('shows nothing when there is no comment in either language', async () => {
    vi.mocked(lookupPositionComments).mockResolvedValue([mk(1, 'Nur Deutsch', 'de')])
    const { container } = render(<PositionComments fen={FEN} />)
    await vi.waitFor(() => expect(lookupPositionComments).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  it('opens the comment editor from Edit', async () => {
    useSettingsStore.setState({ language: 'en' })
    vi.mocked(lookupPositionComments).mockResolvedValue([mk(1, 'Edit me', 'en')])
    render(<PositionComments fen={FEN} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
    expect(screen.getByRole('dialog', { name: 'editor' })).toHaveTextContent('Edit me')
    fireEvent.click(screen.getByText('close-editor'))
    expect(screen.queryByRole('dialog', { name: 'editor' })).toBeNull()
  })

  it('follows the position', async () => {
    useSettingsStore.setState({ language: 'en' })
    vi.mocked(lookupPositionComments).mockImplementation(async (f) => (f === FEN ? [mk(1, 'Here', 'en')] : []))
    const { rerender, container } = render(<PositionComments fen={FEN} />)
    expect(await screen.findByText('Here')).toBeInTheDocument()
    rerender(<PositionComments fen="8/8/8/8/8/8/8/K6k w - - 0 1" />)
    await vi.waitFor(() => expect(container).toBeEmptyDOMElement())
  })

  const conditional: HumanComment[] = [
    { ...mk(1, 'About e4', 'en'), when: { last: true } },
    { ...mk(2, 'Then Nf6', 'en'), when: { next: [{ by: 'black', san: 'Nf6' }] } },
    { ...mk(3, 'It was drawn', 'en'), when: { own: true } },
    mk(4, 'General', 'en'),
  ]
  const texts = () => [...screen.getByTestId('position-comments').querySelectorAll('p')].map((e) => e.textContent)

  it('says under which condition a comment holds when the game is not known', async () => {
    useSettingsStore.setState({ language: 'en' })
    vi.mocked(lookupPositionComments).mockResolvedValue(conditional)
    render(<PositionComments fen={FEN} />)
    await screen.findByText('General')
    expect(texts()).toEqual(['About e4 — Book (after e4)', 'Then Nf6 — Book (if Nf6 follows)', 'It was drawn — Book (about its own game)', 'General — Book'])
  })

  it('leaves out what does not hold in the game on the board', async () => {
    useSettingsStore.setState({ language: 'en' })
    vi.mocked(lookupPositionComments).mockResolvedValue(conditional)
    const { rerender } = render(<PositionComments fen={FEN} line={{ before: ['e4'], next: [] }} />)
    await screen.findByText('General')
    expect(texts()).toEqual(['About e4 — Book', 'Then Nf6 — Book (if Nf6 follows)', 'General — Book'])
    rerender(<PositionComments fen={FEN} line={{ before: ['e4'], next: ['Nf6', 'e5'] }} />)
    expect(texts()).toEqual(['About e4 — Book', 'Then Nf6 — Book', 'General — Book'])
  })

  it('in a game being played shows only what is certain', async () => {
    useSettingsStore.setState({ language: 'en' })
    vi.mocked(lookupPositionComments).mockResolvedValue(conditional)
    render(<PositionComments fen={FEN} line={{ before: ['e4'] }} strict />)
    await screen.findByText('General')
    expect(texts()).toEqual(['About e4 — Book', 'General — Book'])
  })
})
