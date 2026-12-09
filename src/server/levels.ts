import type {Level} from './validator.ts'
import {LEVEL_DATA} from './level-data.ts'

export type LevelDef = Level & {par?: number}

/** Day 1 of the game (UTC). Day N plays LEVELS[(N-1) % LEVELS.length]. */
export const LAUNCH_DATE = '2026-12-09'

// REPLACE THIS with your exported levels (paste the JSON array here).
// Order matters for the daily rotation. Never renumber ids after launch.
// This placeholder: rook takes knight (becomes knight), knight takes pawn.
// Solution history: [0, 3, 5]
export const LEVELS: LevelDef[] = LEVEL_DATA

const DAY_MS = 86_400_000

export function todayUtc(): string {
  return new Date().toISOString().slice(0, 10)
}

/** 1-based day number since launch (can be <= 0 before launch). */
export function dayNumber(date: string): number {
  return Math.floor((Date.parse(date) - Date.parse(LAUNCH_DATE)) / DAY_MS) + 1
}

export function levelForDate(date: string): LevelDef {
  const n = LEVELS.length
  const idx = (((dayNumber(date) - 1) % n) + n) % n
  const level = LEVELS[idx]
  if (!level) throw Error('no levels')
  return level
}

export function levelById(id: number): LevelDef | undefined {
  return LEVELS.find(l => l.id === id)
}
