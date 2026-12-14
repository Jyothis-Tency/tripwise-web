import { useEffect, useRef, useState } from "react";
import { getApiBaseUrl } from "../../lib/apiBase";
import type { BackupRun, RestoreLog } from "./backupApi";

export type BackupEvent =
  | { type: "backup.started" | "backup.completed" | "backup.failed"; run: BackupRun }
  | { type: "restore.started" | "restore.completed" | "restore.failed"; log: RestoreLog }
  | { type: "restore.progress"; logId: string; stage?: string; collection?: string; processed?: number };

/** Live backup events over WebSocket (auto-reconnects). Returns whether the socket is live. */
export function useBackupEvents(onEvent: (e: BackupEvent) => void, onReconnect: () => void) {
  const [live, setLive] = useState(false);
  const handler = useRef(onEvent);
  const reconnect = useRef(onReconnect);
  useEffect(() => {
    handler.current = onEvent;
    reconnect.current = onReconnect;
  });

  useEffect(() => {
    let ws: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    let stopped = false;

    const connect = () => {
      const origin = getApiBaseUrl() || window.location.origin;
      ws = new WebSocket(`${origin.replace(/^http/, "ws")}/ws/backup`);
      ws.onopen = () => {
        const token = localStorage.getItem("accessToken");
        ws?.send(JSON.stringify({ type: "auth", token }));
      };
      ws.onmessage = (m) => {
        const d = JSON.parse(m.data as string);
        if (d.type === "ready") {
          setLive(true);
          if (attempt > 0) reconnect.current(); // catch up on anything missed while offline
          attempt = 0;
        } else if ((d.type?.startsWith("backup.") || d.type?.startsWith("restore."))) {
          handler.current(d as BackupEvent);
        }
      };
      ws.onclose = (e) => {
        setLive(false);
        if (stopped || e.code === 4401) return; // unauthorized: don't hammer the server
        attempt += 1;
        timer = setTimeout(connect, Math.min(1000 * 2 ** attempt, 30000));
      };
    };
    connect();
    return () => {
      stopped = true;
      clearTimeout(timer);
      ws?.close();
    };
  }, []);

  return live;
}
