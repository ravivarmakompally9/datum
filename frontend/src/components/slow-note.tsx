"use client";

import { useEffect, useState } from "react";

/** Shown under a spinner once a wait is long: the free demo server sleeps when idle and takes up to 2 minutes to wake. */
export function SlowNote({ after = 6000, className = "" }: { after?: number; className?: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setShow(true), after);
    return () => clearTimeout(t);
  }, [after]);
  if (!show) return null;
  return (
    <p className={`text-sm text-steel ${className}`}>
      The demo server sleeps when nobody is using it and is waking up. The first request can take up to 2 minutes;
      after that it is fast.
    </p>
  );
}

/** Wakes the measurement server as soon as any page opens, so it is ready by the time someone scans. */
export function WakeBackend() {
  useEffect(() => {
    fetch("/api/health", { cache: "no-store" }).catch(() => {});
  }, []);
  return null;
}
