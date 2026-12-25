import { useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { APP_VERSION } from '../version'
import { KeepAliveOutlet } from './keepAlive'
import { useAuthStore } from '../features/auth/store/authStore'
import { isLocalhostHost } from '../shared/env/devMode'
import { useSettingsStore, FONT_FAMILIES } from '../shared/settings/settingsStore'
import SettingsPanel from '../shared/settings/SettingsPanel'
import { FOOTER_HEIGHT, StatusFooter } from '../shared/layout/StatusFooter'
import { AnalysisBoardsPanel } from '../features/library/analysis/AnalysisBoardsPanel'
import { pageWidthClass } from '../shared/layout/pageWidth'
import { NotesPanel } from '../shared/notes/NotesPanel'
import { selectedBookId, useReaderTabs } from '../features/library/analysis/readerTabs'
import { countPending, useNotesStore } from '../shared/notes/notesStore'

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
    isActive
      ? 'bg-slate-700 text-white'
      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
  }`

export default function AppLayout() {
  const { token, user, clear } = useAuthStore()
  const navigate = useNavigate()
  const devMode = isLocalhostHost() && !token
  const [showSettings, setShowSettings] = useState(false)
  const [showNotes, setShowNotes] = useState(false)
  const notesContent = useNotesStore((s) => s.content)
  const notesPending = countPending(notesContent)
  const showNotesButton = isLocalhostHost() || user?.role === 'admin'

  const settings = useSettingsStore()
  // The chosen margin, but never a big part of a small screen.
  const sideMargin = `min(${settings.marginH}rem, 4vw)`
  // The reader fits the window: its panes scroll inside, the page itself never
  // grows past the window, so the status footer always stays at the bottom (S4).
  const { pathname } = useLocation()
  const readingBook = useReaderTabs((st) => selectedBookId(st) !== null)
  // The analysis board tab shows the analysis boards itself: no floating copy over it (S11),
  // except over an open book, whose own boards open on top of it.
  const onAnalysis = pathname === '/analysis' || pathname.startsWith('/analysis/')
  // A book open in the Analysis board page is the full reader: same fit layout.
  const fit = pathname.startsWith('/read/') || (onAnalysis && readingBook)

  const handleLogout = () => {
    clear()
    navigate('/login')
  }

  return (
    <div
      data-testid="app-root"
      data-layout={fit ? 'fit' : 'page'}
      className={fit ? 'flex flex-col overflow-hidden' : 'min-h-screen'}
      style={{
        ...(fit ? { height: '100dvh', paddingBottom: settings.statusFooter ? FOOTER_HEIGHT : 0 } : {}),
        backgroundColor: settings.bgColor,
        color: settings.textColor,
        fontFamily: FONT_FAMILIES[settings.fontFamily].css,
        fontSize: `${settings.fontSize}px`,
      }}
    >
      <header data-testid="banner" className="shrink-0 bg-slate-900 text-white shadow-md">
        <div
          className={`mx-auto flex ${pageWidthClass(settings.pageWidth)} flex-wrap items-center gap-x-3 gap-y-1 py-2 lg:flex-nowrap lg:gap-6 lg:py-3`}
          style={{ paddingLeft: sideMargin, paddingRight: sideMargin }}
        >
          <Link
            to="/library"
            className="mr-auto flex items-center gap-2 text-lg lg:mr-0 font-bold tracking-tight"
          >
            <span aria-hidden="true">♞</span> Chess Ebook
          </Link>
          {/* On small screens the menu is a row of its own that scrolls sideways. */}
          <nav className="order-last flex w-full items-center gap-1 overflow-x-auto whitespace-nowrap lg:order-none lg:w-auto lg:flex-1 lg:overflow-visible lg:whitespace-normal" aria-label="Main">
            <NavLink to="/library" className={navLinkClass}>
              Library
            </NavLink>
            <NavLink to="/analysis" className={navLinkClass}>
              Analysis board
            </NavLink>
            <NavLink to="/search" className={navLinkClass}>
              Game search
            </NavLink>
            <NavLink to="/play" className={navLinkClass}>
              Play
            </NavLink>
            <NavLink to="/training" className={navLinkClass}>
              Training
            </NavLink>
            <NavLink to="/database" className={navLinkClass}>
              Database
            </NavLink>
            <NavLink to="/errors" className={navLinkClass}>
              Errors
            </NavLink>
            <NavLink to="/webparser" className={navLinkClass}>
              Webparser
            </NavLink>
            {(user?.role === 'admin' || devMode) && (
              <NavLink to="/admin" className={navLinkClass}>
                Admin
              </NavLink>
            )}
          </nav>
          {devMode && (
            <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
              dev mode
            </span>
          )}
          <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-xs text-slate-400">
            v{APP_VERSION}
          </span>
          {showNotesButton && (
            <button
              onClick={() => setShowNotes((v) => !v)}
              aria-label="Open notes"
              className="relative rounded-md border border-slate-600 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800 hover:text-white"
              title="Notes"
            >
              Notes
              {notesPending > 0 && (
                <span className="absolute -top-1.5 -right-1.5 inline-flex items-center justify-center min-w-[1.1rem] h-[1.1rem] px-0.5 rounded-full bg-amber-500 text-[9px] font-bold text-black leading-none">
                  {notesPending}
                </span>
              )}
            </button>
          )}
          <button
            onClick={() => setShowSettings(true)}
            aria-label="Open settings"
            className="rounded-md border border-slate-600 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800 hover:text-white"
            title="Settings"
          >
            ⚙
          </button>
          {token ? (
            <button
              onClick={handleLogout}
              className="rounded-md border border-slate-600 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              Logout
            </button>
          ) : (
            <Link
              to="/login"
              className="rounded-md border border-slate-600 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              Login
            </Link>
          )}
        </div>
      </header>

      <main
        className={fit
          ? `mx-auto flex min-h-0 w-full flex-1 flex-col ${pageWidthClass(settings.pageWidth)} [&>[data-keep-alive]:not([hidden])]:flex [&>[data-keep-alive]:not([hidden])]:min-h-0 [&>[data-keep-alive]:not([hidden])]:flex-1 [&>[data-keep-alive]:not([hidden])]:flex-col`
          : `mx-auto ${pageWidthClass(settings.pageWidth)} py-8 ${settings.statusFooter ? 'pb-12' : ''}`}
        style={{ paddingLeft: sideMargin, paddingRight: sideMargin }}
      >
        <KeepAliveOutlet />
      </main>

      {(!onAnalysis || readingBook) && <AnalysisBoardsPanel />}
      <StatusFooter />
      {showSettings && <SettingsPanel onClose={() => setShowSettings(false)} />}
      {showNotes && <NotesPanel onClose={() => setShowNotes(false)} />}
    </div>
  )
}
