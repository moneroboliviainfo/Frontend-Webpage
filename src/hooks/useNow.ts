'use client';

import { useSyncExternalStore } from 'react';

/**
 * One shared clock for every countdown on the page.
 *
 * A module-level tick rather than a timer per component: two countdowns would
 * otherwise drift a fraction of a second apart and update on different frames.
 * The interval only runs while something is subscribed.
 */
let currentTime = Date.now();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

const subscribe = (onChange: () => void): (() => void) => {
  listeners.add(onChange);
  if (timer === null) {
    timer = setInterval(() => {
      currentTime = Date.now();
      listeners.forEach((listener) => listener());
    }, 1000);
  }
  return () => {
    listeners.delete(onChange);
    if (listeners.size === 0 && timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };
};

/**
 * Cached on purpose. `getSnapshot` has to return the same value until the
 * store actually changes — handing back a fresh `Date.now()` on every call
 * would make React re-render forever.
 */
const getSnapshot = (): number => currentTime;

/**
 * There is no "now" on the server that will still be true in the browser, so
 * the first render deliberately has none. Callers show a neutral state until
 * this turns into a number, which is what keeps hydration from mismatching.
 */
const getServerSnapshot = (): null => null;

/** The current time, ticking every second. `null` until mounted. */
export const useNow = (): number | null =>
  useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
