// SLA policy and escalation ladder from the PRD ("Escalation engine" section).
// Values are the team's proposal and configurable per state, not official
// NCRP rules.

import type { Level } from "./types";

export interface LevelInfo {
  level: Level;
  short: string;
  owner: string;
  normalMinutes: number | null; // null = monitoring only
  goldenMinutes: number | null;
  onBreach: string;
}

export const LADDER: LevelInfo[] = [
  { level: 0, short: "L0", owner: "Station Investigating Officer", normalMinutes: 24 * 60, goldenMinutes: 30, onBreach: "Escalates to Station In-charge (SHO)" },
  { level: 1, short: "L1", owner: "Station In-charge (SHO)", normalMinutes: 24 * 60, goldenMinutes: 60, onBreach: "Escalates to District SP / DCP Cyber" },
  { level: 2, short: "L2", owner: "District SP / DCP Cyber", normalMinutes: 48 * 60, goldenMinutes: 120, onBreach: "Escalates to State Nodal Officer" },
  { level: 3, short: "L3", owner: "State Nodal Officer", normalMinutes: 72 * 60, goldenMinutes: 240, onBreach: "Escalates to I4C (MHA)" },
  { level: 4, short: "L4", owner: "I4C, Ministry of Home Affairs", normalMinutes: null, goldenMinutes: null, onBreach: "Counted on the public transparency dashboard" },
];

export function slaMinutes(level: Level, golden: boolean): number | null {
  const l = LADDER[level];
  return golden ? l.goldenMinutes : l.normalMinutes;
}

// Demo mode: compress time so judges can watch a case climb live.
// `secondsPerHour` real seconds represent one SLA hour.
export interface DemoSettings {
  enabled: boolean;
  secondsPerHour: number;
}

export const DEFAULT_DEMO: DemoSettings = { enabled: false, secondsPerHour: 20 };

/** Real milliseconds a given number of SLA minutes takes under the current settings. */
export function realMs(minutes: number, demo: DemoSettings): number {
  if (!demo.enabled) return minutes * 60_000;
  return (minutes / 60) * demo.secondsPerHour * 1000;
}

export const GOLDEN_HOUR_WINDOW_MS = 24 * 60 * 60 * 1000;

export function isGoldenHour(txnTime: string | null, amount: number): boolean {
  if (!txnTime || amount <= 0) return false;
  const t = new Date(txnTime).getTime();
  if (isNaN(t)) return false;
  const age = Date.now() - t;
  return age >= 0 && age <= GOLDEN_HOUR_WINDOW_MS;
}

export function formatDuration(ms: number): string {
  const neg = ms < 0;
  let s = Math.floor(Math.abs(ms) / 1000);
  const d = Math.floor(s / 86400);
  s -= d * 86400;
  const h = Math.floor(s / 3600);
  s -= h * 3600;
  const m = Math.floor(s / 60);
  s -= m * 60;
  const parts = d ? `${d}d ${h}h ${m}m` : h ? `${h}h ${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s` : `${m}m ${String(s).padStart(2, "0")}s`;
  return neg ? `-${parts}` : parts;
}
