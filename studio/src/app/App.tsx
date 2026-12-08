import { NavLink, Route, Routes } from "react-router-dom";
import {
  LayoutDashboard,
  Video,
  Library,
  PenTool,
  Database,
  Box,
  GraduationCap,
  BarChart3,
  LineChart,
  Settings,
  Menu,
  X,
} from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import Dashboard from "@/pages/Dashboard";
import Live from "@/pages/Live";
import LibraryPage from "@/pages/Library";
import Annotation from "@/pages/Annotation";
import Datasets from "@/pages/Datasets";
import Models from "@/pages/Models";
import Training from "@/pages/Training";
import Evaluation from "@/pages/Evaluation";
import Analytics from "@/pages/Analytics";
import SettingsPage from "@/pages/Settings";

const NAV = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/live", label: "Live", icon: Video },
  { to: "/library", label: "Библиотека", icon: Library },
  { to: "/annotation", label: "Разметка", icon: PenTool },
  { to: "/datasets", label: "Датасеты", icon: Database },
  { to: "/models", label: "Модели", icon: Box },
  { to: "/training", label: "Обучение", icon: GraduationCap },
  { to: "/evaluation", label: "Оценка", icon: BarChart3 },
  { to: "/analytics", label: "Аналитика", icon: LineChart },
  { to: "/settings", label: "Настройки", icon: Settings },
];

export default function App() {
  const [open, setOpen] = useState(false);

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-surface-muted">
      {/* Mobile top bar */}
      <header className="md:hidden flex items-center justify-between px-4 py-3 bg-brand text-white">
        <div>
          <div className="font-semibold tracking-wide text-sm">6.7 COFFEE</div>
          <div className="text-[11px] text-brand-light/90">VISION STUDIO</div>
        </div>
        <button
          type="button"
          aria-label="Меню"
          className="p-2 rounded-md hover:bg-brand-dark"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <X size={22} /> : <Menu size={22} />}
        </button>
      </header>

      {/* Sidebar */}
      <aside
        className={cn(
          "bg-white border-r border-black/5 w-full md:w-56 md:min-h-screen md:flex md:flex-col shrink-0",
          open ? "block" : "hidden md:flex"
        )}
      >
        <div className="hidden md:block px-5 py-5 border-b border-black/5">
          <div className="text-brand font-semibold tracking-wide">6.7 COFFEE</div>
          <div className="text-xs text-ink-muted mt-0.5">VISION STUDIO</div>
        </div>
        <nav className="flex-1 p-2 space-y-0.5">
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-2.5 px-3 py-2 rounded-md text-sm transition-colors",
                  isActive
                    ? "bg-brand-light text-brand-dark font-medium"
                    : "text-ink-muted hover:bg-surface-muted hover:text-ink"
                )
              }
            >
              <Icon size={18} strokeWidth={1.75} />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="p-4 text-[11px] text-ink-muted border-t border-black/5">
          Локальный режим · v0.2.0
        </div>
      </aside>

      {/* Content */}
      <main className="flex-1 min-w-0 p-4 md:p-6">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/live" element={<Live />} />
          <Route path="/library" element={<LibraryPage />} />
          <Route path="/annotation" element={<Annotation />} />
          <Route path="/datasets" element={<Datasets />} />
          <Route path="/models" element={<Models />} />
          <Route path="/training" element={<Training />} />
          <Route path="/evaluation" element={<Evaluation />} />
          <Route path="/analytics" element={<Analytics />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
      </main>
    </div>
  );
}
