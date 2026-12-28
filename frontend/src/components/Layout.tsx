import { NavLink, Outlet } from 'react-router'
import { useMeta } from '../api/hooks'

export function Layout() {
  const meta = useMeta()
  return (
    <>
      {meta.data?.llmMode === 'mock' && (
        <div className="demo-banner" role="note">
          Demo mode: AI answers come from simple keyword rules standing in for
          Claude, so they're free and only roughly right. Costs shown are what
          Claude would have cost.
        </div>
      )}
      <header className="topbar">
        <div className="topbar-inner">
          <NavLink to="/" className="brand">
            <span className="brand-mark" aria-hidden>
              HH
            </span>
            Hiring Helper
          </NavLink>
          <nav className="nav" aria-label="Main">
            <NavLink to="/" end>
              Positions
            </NavLink>
            <NavLink to="/activity">Activity</NavLink>
            <NavLink to="/about">How it works</NavLink>
          </nav>
          <div className="topbar-spacer" />
        </div>
      </header>
      <Outlet />
    </>
  )
}
