import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { Button } from "./ui";
import { DemoBanner } from "./DemoBanner";
import { isDemo } from "../lib/api";
import { useAuth } from "../hooks/useAuth";

export function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const links = user?.role === "notary"
    ? [{ to: "/notary", label: "Review queue" }]
    : [
        { to: "/services", label: "Services" },
        { to: "/requests", label: "My requests" },
      ];

  return (
    <div className="flex min-h-screen flex-col">
      {isDemo && <DemoBanner />}
      <header className="border-b border-slate-100 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
          <Link to="/" className="text-lg font-bold tracking-tight text-slate-900">
            e<span className="text-seal-500">Notary</span>
          </Link>

          <nav aria-label="Primary" className="flex items-center gap-1">
            {links.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) =>
                  `rounded-full px-3 py-1.5 text-sm ${isActive ? "bg-slate-100 text-slate-900" : "text-slate-500 hover:text-slate-900"}`
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-3">
            {user ? (
              <>
                <span className="hidden text-sm text-slate-500 sm:inline">{user.fullName}</span>
                <Button
                  variant="ghost"
                  onClick={() => {
                    logout();
                    navigate("/");
                  }}
                >
                  Sign out
                </Button>
              </>
            ) : (
              <Link to="/login">
                <Button>Sign in</Button>
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-slate-100 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-8 text-sm text-slate-400 sm:px-6">
          eNotary — notarisation without the queue at the court. Payments run in test mode.
        </div>
      </footer>
    </div>
  );
}
