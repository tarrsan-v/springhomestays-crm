import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
BarChart3,
BedDouble,
CalendarClock,
FileText,
Home,
IndianRupee,
LayoutDashboard,
LogOut,
Menu,
ReceiptText,
Search,
Settings as SettingsIcon,
ShoppingBasket,
Users,
Wallet,
X,
Zap,
} from "lucide-react";
import { api } from "./api";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import type { Role } from "./lib";
import { Dashboard } from "./components/Dashboard";
import { Residents } from "./components/Residents";
import { Rooms } from "./components/Rooms";
import { Rent } from "./components/Rent";
import { EbBills } from "./components/EbBills";
import { Refunds } from "./components/Refunds";
import { Vacating } from "./components/Vacating";
import { Expenses } from "./components/Expenses";
import { Groceries } from "./components/Groceries";
import { Finance } from "./components/Finance";
import { Reports } from "./components/Reports";
import { Settings } from "./components/Settings";
import { Login } from "./components/Login";
import logoTree from "./assets/logo-tree.jpg";

const SESSION_KEY = "springhomestays-session";
const FIELDS = actionFields<typeof Actions>();

type Session = { role: Role; name: string; mustChangePassword: boolean };

const NAV: { key: string; label: string; icon: React.ReactNode }[] = [
  { key: "dashboard", label: "Dashboard", icon: <LayoutDashboard size={18} /> },
  { key: "residents", label: "Residents", icon: <Users size={18} /> },
  { key: "rooms", label: "Rooms", icon: <BedDouble size={18} /> },
  { key: "rent", label: "Rent", icon: <IndianRupee size={18} /> },
  { key: "eb", label: "EB Bills", icon: <Zap size={18} /> },
  { key: "refunds", label: "Refunds", icon: <ReceiptText size={18} /> },
  { key: "vacating", label: "Vacating", icon: <CalendarClock size={18} /> },
  { key: "expenses", label: "Expenses", icon: <Wallet size={18} /> },
  { key: "groceries", label: "Groceries", icon: <ShoppingBasket size={18} /> },
  { key: "finance", label: "Finance", icon: <BarChart3 size={18} /> },
  { key: "reports", label: "Reports & Data", icon: <FileText size={18} /> },
  { key: "settings", label: "Access & Settings", icon: <SettingsIcon size={18} /> },
];

function loadSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Session;
    if (!parsed.role) return null;
    return parsed;
  } catch {
    return null;
  }
}

function GlobalSearch({ onNavigate }: { onNavigate: (view: string) => void }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const results = useQuery({
    queryKey: ["search", query],
    queryFn: () => api.globalSearch({ query }),
    enabled: query.trim().length >= 2,
  });
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);
  const go = (type: string) => {
    setOpen(false);
    setQuery("");
    if (type === "resident") onNavigate("residents");
    else if (type === "room") onNavigate("rooms");
    else if (type === "refund") onNavigate("refunds");
    else onNavigate("rent");
  };
  return (
    <div className="relative w-full max-w-xl" ref={boxRef}>
      <Search
        size={16}
        className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]"
      />
      <input
        {...FIELDS.globalSearch.query}
        aria-label="Global search"
        className="w-full rounded-full border border-[var(--border)] bg-white py-2.5 pl-9 pr-4 text-sm outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[#065f46]/15"
        placeholder="Search residents, rooms, payments, refunds…"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
      />
      {open && query.trim().length >= 2 ? (
        <div className="absolute left-0 right-0 top-full z-40 mt-2 max-h-80 overflow-y-auto rounded-xl border border-[var(--border)] bg-white shadow-xl">
          {results.isPending ? (
            <p className="px-4 py-3 text-sm text-[var(--dim)]">Searching…</p>
          ) : results.data?.results.length === 0 ? (
            <p className="px-4 py-3 text-sm text-[var(--dim)]">No matches found.</p>
          ) : (
            <ul>
              {results.data?.results.map((r) => (
                <li key={`${r.type}-${r.id}`}>
                  <button
                    type="button"
                    className="flex w-full flex-col px-4 py-2.5 text-left hover:bg-[var(--surface-alt)]/60"
                    onClick={() => go(r.type)}
                  >
                    <span className="text-sm font-semibold">{r.label}</span>
                    <span className="text-xs text-[var(--dim)]">
                      {r.type} · {r.sublabel}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}

export function App() {
  const [session, setSession] = useState<Session | null>(() => loadSession());
  const [view, setView] = useState("dashboard");
  const [navOpen, setNavOpen] = useState(false);
  const lastActivity = useRef(Date.now());

  // Automatic sign-out after 30 minutes of inactivity.
  useEffect(() => {
    if (!session) return;
    const bump = () => {
      lastActivity.current = Date.now();
    };
    const events = ["click", "keydown", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const timer = window.setInterval(() => {
      if (Date.now() - lastActivity.current > 30 * 60 * 1000) {
        sessionStorage.removeItem(SESSION_KEY);
        setSession(null);
      }
    }, 60_000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, bump));
      window.clearInterval(timer);
    };
  }, [session]);

  if (!session) {
    return (
      <Login
        onLogin={(role, name, mustChangePassword) => {
          const s = { role, name, mustChangePassword };
          sessionStorage.setItem(SESSION_KEY, JSON.stringify(s));
          setSession(s);
          if (mustChangePassword) setView("settings");
        }}
      />
    );
  }

  const role = session.role;
  const navigate = (v: string) => {
    setView(v);
    setNavOpen(false);
  };
  const signOut = () => {
    sessionStorage.removeItem(SESSION_KEY);
    setSession(null);
  };

  const sidebar = (
    <div className="flex h-full flex-col bg-[var(--accent-deep)] text-white">
      <div className="px-5 pb-2 pt-6 text-center">
        <img
          src={logoTree}
          alt="SpringHomestays gold tree emblem"
          className="mx-auto h-16 w-16 rounded-full object-cover"
        />
        <div className="mt-2 font-display text-xl font-bold leading-tight">
          SpringHomestays
        </div>
        <div className="text-[11px] font-semibold uppercase tracking-[0.25em] text-[var(--gold)]">
          Management
        </div>
        <div className="mx-auto mt-2 h-px w-16 bg-[var(--gold)]/60" />
      </div>
      <nav className="flex-1 overflow-y-auto px-3 py-3" aria-label="Main navigation">
        <ul className="space-y-1">
          {NAV.map((item) => (
            <li key={item.key}>
              <button
                type="button"
                aria-current={view === item.key ? "page" : undefined}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  view === item.key
                    ? "bg-white/15 text-white"
                    : "text-emerald-100/80 hover:bg-white/10 hover:text-white"
                }`}
                onClick={() => navigate(item.key)}
              >
                {item.icon}
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <div className="px-5 pb-5 pt-2 text-center">
        <div className="flex items-center justify-center gap-1.5 text-xs text-emerald-100/70">
          <Home size={12} /> Since 2016 · Chennai
        </div>
        <div className="mt-1 text-[11px] italic text-emerald-100/60">
          Better Place to Call Home
        </div>
        <button
          type="button"
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-white/25 px-3 py-2 text-sm font-medium hover:bg-white/10"
          onClick={signOut}
        >
          <LogOut size={15} /> Sign out ({session.name})
        </button>
        <div className="mt-2 text-[11px] text-emerald-100/60">
          Signed in as {role}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">{sidebar}</aside>
      {/* Mobile drawer */}
      {navOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setNavOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw]">
            {sidebar}
          </aside>
        </div>
      ) : null}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--bg)]/95 pt-safe backdrop-blur">
          <div className="flex items-center gap-3 px-4 py-3">
            <button
              type="button"
              className="rounded-lg p-2 text-[var(--accent)] lg:hidden"
              aria-label={navOpen ? "Close menu" : "Open menu"}
              onClick={() => setNavOpen((o) => !o)}
            >
              {navOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
            <GlobalSearch onNavigate={navigate} />
            <span className="ml-auto hidden shrink-0 items-center gap-2 rounded-full bg-[var(--gold-soft)] px-3 py-1.5 text-xs font-semibold text-[#92400e] sm:flex">
              {role}
            </span>
          </div>
          {session.mustChangePassword && view !== "settings" ? (
            <button
              type="button"
              className="block w-full bg-[var(--gold-soft)] px-4 py-2 text-left text-xs font-semibold text-[#92400e]"
              onClick={() => navigate("settings")}
            >
              You are using the initial setup password — tap here to change it now.
            </button>
          ) : null}
        </header>

        <main className="mx-auto max-w-7xl px-4 py-5 pb-10">
          {view === "dashboard" ? <Dashboard onNavigate={navigate} /> : null}
          {view === "residents" ? <Residents role={role} /> : null}
          {view === "rooms" ? <Rooms role={role} /> : null}
          {view === "rent" ? <Rent role={role} /> : null}
          {view === "eb" ? <EbBills role={role} /> : null}
          {view === "refunds" ? <Refunds role={role} /> : null}
          {view === "vacating" ? <Vacating role={role} /> : null}
          {view === "expenses" ? <Expenses role={role} /> : null}
          {view === "groceries" ? <Groceries role={role} /> : null}
          {view === "finance" ? <Finance /> : null}
          {view === "reports" ? <Reports role={role} /> : null}
          {view === "settings" ? (
            <Settings
              role={role}
              mustChangePassword={session.mustChangePassword}
              onRoleChange={(r) => {
                const s = { ...session, role: r };
                sessionStorage.setItem(SESSION_KEY, JSON.stringify(s));
                setSession(s);
              }}
              onPasswordChanged={() => {
                const s = { ...session, mustChangePassword: false };
                sessionStorage.setItem(SESSION_KEY, JSON.stringify(s));
                setSession(s);
              }}
            />
          ) : null}
        </main>
      </div>
    </div>
  );
}
