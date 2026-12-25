import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import SettingsPanel from './SettingsPanel'
import { APP_THEME_PRESETS, BOARD_THEMES, useSettingsStore } from './settingsStore'

describe('Petrol skin', () => {
  beforeEach(() => useSettingsStore.getState().reset())

  it('is a board theme that can be chosen on its own', () => {
    render(<SettingsPanel onClose={() => {}} />)
    fireEvent.click(screen.getByTitle('Petrol'))
    const s = useSettingsStore.getState()
    expect(s.boardTheme).toBe('petrol')
    expect(s.appTheme).toBe('light')
    expect(BOARD_THEMES.petrol).toMatchObject({ light: '#e6eeea', dark: '#5b8c90' })
  })

  it('as the app theme, sets the page colours and its board', () => {
    useSettingsStore.getState().applyAppTheme('petrol')
    const s = useSettingsStore.getState()
    expect(s.appTheme).toBe('petrol')
    expect(s.bgColor).toBe(APP_THEME_PRESETS.petrol.bgColor)
    expect(s.textColor).toBe(APP_THEME_PRESETS.petrol.textColor)
    expect(s.boardTheme).toBe('petrol')
  })

  it('the light and dark themes still leave the board as it was', () => {
    useSettingsStore.getState().set({ boardTheme: 'green' })
    useSettingsStore.getState().applyAppTheme('dark')
    expect(useSettingsStore.getState().boardTheme).toBe('green')
    useSettingsStore.getState().applyAppTheme('light')
    expect(useSettingsStore.getState().boardTheme).toBe('green')
  })

  it('is offered among the app themes', () => {
    render(<SettingsPanel onClose={() => {}} />)
    fireEvent.click(screen.getAllByRole('button', { name: 'Petrol' })[0])
    expect(useSettingsStore.getState().appTheme).toBe('petrol')
  })
})
