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
  Sparkles,
  Activity as ActivityIcon,
  Package,
  FileText,
  Settings as SettingsIcon,
  Menu,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Toaster } from "sonner";
import Dashboard from "@/pages/Dashboard";
import Live from "@/pages/Live";
import LibraryPage from "@/pages/Library";
import Annotation from "@/pages/Annotation";
import Datasets from "@/pages/Datasets";
import Models from "@/pages/Models";
import Training from "@/pages/Training";
import Evaluation from "@/pages/Evaluation";
import Analytics from "@/pages/Analytics";
import Assistant from "@/pages/Assistant";
import Events from "@/pages/Events";
import SettingsPage from "@/pages/Settings";
import Cameras from "@/pages/Cameras";
import Zones from "@/pages/Zones";
import Alerts from "@/pages/Alerts";
import ActiveLearning from "@/pages/ActiveLearning";
import AssetsPage from "@/pages/Assets";
import ActivityPage from "@/pages/Activity";
import DialoguesPage from "@/pages/Dialogues";
import TimelinePage from "@/pages/Timeline";
import LogsPage from "@/pages/Logs";

const NAV = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/live", label: "Live", icon: Video },
  { to: "/events", label: "События", icon: ActivityIcon },
  { to: "/assets", label: "Имущество", icon: Package },
  { to: "/activity", label: "Действия", icon: ActivityIcon },
  { to: "/dialogues", label: "Диалоги", icon: Sparkles },
  { to: "/timeline", label: "Таймлайн", icon: Video },
  { to: "/logs", label: "Логи", icon: FileText },
  { to: "/library", label: "Библиотека", icon: Library },
  { to: "/annotation", label: "Разметка", icon: PenTool },
  { to: "/datasets", label: "Датасеты", icon: Database },
  { to: "/models", label: "Модели", icon: Box },
  { to: "/training", label: "Обучение", icon: GraduationCap },
  { to: "/evaluation", label: "Оценка", icon: BarChart3 },
  { to: "/analytics", label: "Аналитика", icon: LineChart },
  { to: "/assistant", label: "AI-помощник", icon: Sparkles },
  { to: "/cameras", label: "Камеры", icon: Video },
  { to: "/zones", label: "Зоны", icon: PenTool },
  { to: "/alerts", label: "Уведомления", icon: ActivityIcon },
  { to: "/review", label: "Активное обучение", icon: PenTool },
  { to: "/settings", label: "Настройки", icon: SettingsIcon },
];

function LoginGate() {
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <form
        className="w-full max-w-sm space-y-3 rounded-xl border bg-card p-6 shadow-sm"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await api.login(pin);
            window.location.reload();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Неверный PIN");
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="text-sm font-semibold tracking-wide text-primary">EdgeVision Studio</div>
        <p className="text-xs text-muted-foreground">Введите PIN для локального доступа.</p>
        <input
          type="password"
          inputMode="numeric"
          autoFocus
          className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm"
          value={pin}
          onChange={(e) => setPin(e.target.value)}
        />
        {error ? <p className="text-xs text-red-600">{error}</p> : null}
        <Button className="w-full" disabled={!pin || busy} type="submit">
          {busy ? "Проверяю…" : "Войти"}
        </Button>
      </form>
    </div>
  );
}

export default function App() {
  const [open, setOpen] = useState(false);
  const [authRequired, setAuthRequired] = useState<boolean | null>(null);

  useEffect(() => {
    fetch("/api/v1/system", { credentials: "same-origin" })
      .then((res) => setAuthRequired(res.status === 401))
      .catch(() => setAuthRequired(false));
  }, []);

  const nav = (
    <nav className="flex flex-1 flex-col gap-0.5 p-2">
      {NAV.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === "/"}
          onClick={() => setOpen(false)}
          className={({ isActive }) =>
            cn(
              "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors",
              isActive
                ? "bg-accent text-accent-foreground font-medium"
                : "text-muted-foreground hover:bg-secondary hover:text-foreground"
            )
          }
        >
          <Icon size={18} strokeWidth={1.75} />
          {label}
        </NavLink>
      ))}
    </nav>
  );

  if (authRequired) return <LoginGate />;

  return (
    <div className="flex min-h-screen flex-col bg-background md:flex-row">
      <Toaster position="top-right" richColors closeButton />

      <header className="flex items-center justify-between border-b bg-card/80 px-4 py-3 backdrop-blur md:hidden">
        <div>
          <div className="text-sm font-semibold tracking-wide text-primary">EdgeVision Studio</div>
          <div className="text-[11px] text-muted-foreground">VISION STUDIO</div>
        </div>
        <Button variant="ghost" size="icon" aria-label="Меню" onClick={() => setOpen((v) => !v)}>
          {open ? <X size={20} /> : <Menu size={20} />}
        </Button>
      </header>

      {open && (
        <div className="border-b bg-card md:hidden">
          {nav}
        </div>
      )}

      <aside className="hidden w-56 shrink-0 flex-col border-r bg-card md:flex">
        <div className="px-5 py-5">
          <div className="text-sm font-semibold tracking-wide text-primary">EdgeVision Studio</div>
          <div className="mt-0.5 text-[11px] text-muted-foreground">VISION STUDIO</div>
        </div>
        <Separator />
        {nav}
        <div className="mt-auto border-t p-4 text-[11px] text-muted-foreground">
          Local · TypeScript UI · Python Engine
        </div>
      </aside>

      <main className="min-w-0 flex-1 p-4 pb-24 md:p-8">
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
          <Route path="/assistant" element={<Assistant />} />
          <Route path="/events" element={<Events />} />
          <Route path="/assets" element={<AssetsPage />} />
          <Route path="/activity" element={<ActivityPage />} />
          <Route path="/dialogues" element={<DialoguesPage />} />
          <Route path="/timeline" element={<TimelinePage />} />
          <Route path="/logs" element={<LogsPage />} />
          <Route path="/cameras" element={<Cameras />} />
          <Route path="/zones" element={<Zones />} />
          <Route path="/alerts" element={<Alerts />} />
          <Route path="/review" element={<ActiveLearning />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-20 flex border-t bg-card/95 backdrop-blur md:hidden">
        {NAV.filter(({ to }) => ["/", "/live", "/events", "/review", "/settings"].includes(to)).map(
          ({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              className={({ isActive }) =>
                cn(
                  "flex flex-1 flex-col items-center gap-0.5 px-1 py-2 text-[10px]",
                  isActive ? "text-brand" : "text-muted-foreground",
                )
              }
            >
              <Icon size={18} strokeWidth={1.75} />
              {label}
            </NavLink>
          ),
        )}
      </nav>
    </div>
  );
}
