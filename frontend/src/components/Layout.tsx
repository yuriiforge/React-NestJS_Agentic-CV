import { NavLink, Outlet } from 'react-router'

export function Layout() {
  return (
    <>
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
