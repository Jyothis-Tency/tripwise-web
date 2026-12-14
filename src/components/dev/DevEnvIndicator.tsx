import { useEffect, useState } from "react";
import { getApiBaseUrl } from "../../lib/apiBase";

type Health = {
  environment?: string;
  db?: { connected: boolean; kind: "local" | "atlas" | "remote"; name: string | null };
};

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|::1)$/;

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** The origin the browser's API calls end up at (direct URL, or the Vite proxy target). */
function apiTarget(): string {
  const base = getApiBaseUrl();
  return base || (typeof __API_PROXY_TARGET__ === "string" ? __API_PROXY_TARGET__ : window.location.origin);
}

/**
 * Dev-only badge (bottom-left) that shows whether the app is talking to a local backend / local DB.
 * Rendered only when the page itself is served from localhost.
 */
export function DevEnvIndicator() {
  const [health, setHealth] = useState<Health | null>(null);
  const [down, setDown] = useState(false);
  const [open, setOpen] = useState(true);

  const isLocalPage = LOCAL_HOST.test(window.location.hostname) || import.meta.env.DEV;

  useEffect(() => {
    if (!isLocalPage) return;
    let stop = false;
    const tick = async () => {
      try {
        const res = await fetch(`${getApiBaseUrl()}/health`, { cache: "no-store" });
        const json = (await res.json()) as Health;
        if (!stop) {
          setHealth(json);
          setDown(false);
        }
      } catch {
        if (!stop) setDown(true);
      }
    };
    void tick();
    const t = setInterval(() => void tick(), 15000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [isLocalPage]);

  if (!isLocalPage) return null;

  const target = apiTarget();
  const host = hostOf(target);
  const backendLocal = LOCAL_HOST.test(host.replace(/:\d+$/, ""));
  const db = health?.db;
  const dbLabel = !db ? "unknown" : db.kind === "local" ? "Local DB" : db.kind === "atlas" ? "Atlas (remote)" : "Remote DB";
  const dbLocal = db?.kind === "local";

  // green: all local · amber: local backend but remote DB (careful: real data) · red: remote backend / unreachable
  const level = down ? "red" : !backendLocal ? "red" : dbLocal ? "green" : "amber";
  const dot = { green: "bg-emerald-500", amber: "bg-amber-500", red: "bg-rose-500" }[level];
  const ring = {
    green: "border-emerald-300 dark:border-emerald-700",
    amber: "border-amber-300 dark:border-amber-700",
    red: "border-rose-300 dark:border-rose-700",
  }[level];

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        title="Show environment"
        aria-label="Show environment"
        className={`fixed bottom-3 right-3 z-[9999] flex h-6 w-6 items-center justify-center rounded-full border bg-white shadow-md dark:bg-slate-900 ${ring}`}
      >
        <span className={`h-2.5 w-2.5 rounded-full ${dot}`} />
      </button>
    );
  }

  return (
    <div
      className={`fixed bottom-3 right-3 z-[9999] max-w-[260px] rounded-lg border bg-white/95 px-3 py-2 text-[11px] leading-snug shadow-lg backdrop-blur dark:bg-slate-900/95 ${ring}`}
    >
      <div className="mb-1 flex items-center justify-between gap-3">
        <span className="flex items-center gap-1.5 font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
          <span className={`h-2 w-2 rounded-full ${dot}`} />
          {level === "green" ? "Local environment" : level === "amber" ? "Local API · remote DB" : "Not fully local"}
        </span>
        <button
          onClick={() => setOpen(false)}
          aria-label="Minimize"
          className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
        >
          ×
        </button>
      </div>
      <p className="text-slate-600 dark:text-slate-300">
        <span className="text-slate-400">Backend:</span>{" "}
        {down ? "unreachable" : `${backendLocal ? "Local" : "Remote"} (${host})`}
      </p>
      <p className="text-slate-600 dark:text-slate-300">
        <span className="text-slate-400">Database:</span>{" "}
        {down ? "—" : `${dbLabel}${db?.name ? ` · ${db.name}` : ""}`}
      </p>
      {level === "amber" && !down && (
        <p className="mt-1 font-semibold text-amber-600 dark:text-amber-400">
          Writes here change real data.
        </p>
      )}
    </div>
  );
}
