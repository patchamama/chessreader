import { describe, expect, it, vi } from 'vitest'
import type { PlyInput } from '@chess-ebook/chess-shared'
import { findTrap } from './traps'

// White can take the knight on e5 with the f3 knight; the engine is a fake.
const PLY = { san: 'Kf1', color: 'white', fenBefore: '4k3/p7/8/4n3/8/5N2/P7/4K3 w - - 0 1', before: { cp: 0 }, best: { san: 'Kf1', line: ['Kf1'] } } as unknown as PlyInput

describe('findTrap', () => {
  it('names the natural capture the engine refutes, with the reply', async () => {
    const trap = await findTrap(PLY, async () => [{ pv: ['e8e7'], scoreCp: 600 } as never], 10, 4)
    expect(trap).toMatchObject({ san: 'Nxe5', line: ['Ke7'] })
  })
  it('is silent when the capture is good', async () => {
    expect(await findTrap(PLY, async () => [{ pv: ['e8e7'], scoreCp: -500 } as never], 10, 4)).toBeUndefined()
  })
  it('does not call the move played a trap', async () => {
    const analyse = vi.fn()
    expect(await findTrap({ ...PLY, san: 'Nxe5' }, analyse, 10, 4)).toBeUndefined()
    expect(analyse).not.toHaveBeenCalled()
  })
})
