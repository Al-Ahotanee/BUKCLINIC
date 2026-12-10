"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Timer } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const IDLE_MS = 14 * 60 * 1000; // quiet for 14 minutes -> warn
const GRACE_S = 60; // then 60 seconds to answer before signing out
const EVENTS = ["mousedown", "mousemove", "keydown", "touchstart", "scroll", "wheel"] as const;

/**
 * Clinical records must not stay open on an unattended shared computer.
 * After a quiet spell the user gets a 60-second warning; no answer = automatic log out.
 */
export function IdleGuard({ onLogout }: { onLogout: () => void }) {
  const [warning, setWarning] = useState(false);
  const [left, setLeft] = useState(GRACE_S);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);
  const warningRef = useRef(false);
  const logoutRef = useRef(onLogout);
  useEffect(() => {
    logoutRef.current = onLogout;
  }, [onLogout]);

  const clearTick = () => {
    if (tick.current) clearInterval(tick.current);
    tick.current = null;
  };

  const arm = useCallback(() => {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => {
      warningRef.current = true;
      setLeft(GRACE_S);
      setWarning(true);
      clearTick();
      tick.current = setInterval(() => {
        setLeft((n) => {
          if (n <= 1) {
            clearTick();
            logoutRef.current();
            return 0;
          }
          return n - 1;
        });
      }, 1000);
    }, IDLE_MS);
  }, []);

  const stay = useCallback(() => {
    clearTick();
    warningRef.current = false;
    setWarning(false);
    arm();
  }, [arm]);

  useEffect(() => {
    const onActivity = () => {
      // Once the warning is up, only the dialog buttons keep the session alive.
      if (!warningRef.current) arm();
    };
    EVENTS.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));
    arm();
    return () => {
      EVENTS.forEach((e) => window.removeEventListener(e, onActivity));
      if (idleTimer.current) clearTimeout(idleTimer.current);
      clearTick();
    };
  }, [arm]);

  return (
    <AlertDialog open={warning}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <Timer className="h-5 w-5 text-amber-500" /> Still there?
          </AlertDialogTitle>
          <AlertDialogDescription>
            To protect patient records you will be signed out in <strong>{left}s</strong> because there has been no activity.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => logoutRef.current()}>Log out now</AlertDialogCancel>
          <AlertDialogAction onClick={stay}>Stay signed in</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
