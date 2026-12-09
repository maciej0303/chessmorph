import {redis} from '@devvit/web/server'

const key = {
  post: (t3: string) => `post:${t3}`,
  daily: (date: string) => `daily:${date}`,
  best: (levelId: number) => `lvl:${levelId}:best`,
  hist: (levelId: number) => `lvl:${levelId}:hist`,
  streak: (userId: string) => `streak:${userId}`,
}

// ---- post -> level mapping -------------------------------------------------

export async function dbSetPost(
  t3: string,
  levelId: number,
  date: string,
): Promise<void> {
  await redis.hSet(key.post(t3), {levelId: String(levelId), date})
}

export async function dbGetPost(
  t3: string,
): Promise<{levelId: number; date: string} | undefined> {
  const h = await redis.hGetAll(key.post(t3))
  if (!h.levelId || !h.date) return
  return {levelId: Number(h.levelId), date: h.date}
}

// ---- one post per day guard -----------------------------------------------

/** Atomically claim the day. Returns false if someone already did. */
export async function dbClaimDaily(date: string): Promise<boolean> {
  const ok = await redis.set(key.daily(date), 'pending', {nx: true})
  return ok === 'OK'
}

export async function dbFinishDaily(date: string, t3: string): Promise<void> {
  await redis.set(key.daily(date), t3)
}

export async function dbGetDaily(date: string): Promise<string | undefined> {
  return redis.get(key.daily(date))
}

export async function dbReleaseDaily(date: string): Promise<void> {
  await redis.del(key.daily(date))
}

// ---- bests and histogram ---------------------------------------------------

export async function dbGetBest(
  levelId: number,
  userId: string,
): Promise<number> {
  return Number((await redis.hGet(key.best(levelId), userId)) ?? 0)
}

export async function dbRecordBest(
  levelId: number,
  userId: string,
  moves: number,
): Promise<{newBest: boolean; best: number}> {
  const prev = await dbGetBest(levelId, userId)
  if (prev > 0 && moves >= prev) return {newBest: false, best: prev}
  await redis.hSet(key.best(levelId), {[userId]: String(moves)})
  await redis.hIncrBy(key.hist(levelId), String(moves), 1)
  if (prev > 0) await redis.hIncrBy(key.hist(levelId), String(prev), -1)
  return {newBest: true, best: moves}
}

export async function dbGetHistogram(
  levelId: number,
): Promise<{moves: number; people: number}[]> {
  const h = await redis.hGetAll(key.hist(levelId))
  return Object.entries(h)
    .map(([m, c]) => ({moves: Number(m), people: Number(c)}))
    .filter(e => e.people > 0)
    .sort((a, b) => a.moves - b.moves)
}

/** Delete stats of a level (testing only). */
export async function dbResetLevel(levelId: number): Promise<void> {
  await redis.del(key.best(levelId), key.hist(levelId))
}

// ---- streak ----------------------------------------------------------------

const DAY_MS = 86_400_000
const dayNo = (date: string) => Math.floor(Date.parse(date) / DAY_MS)

/** Streak as it should be displayed today (0 if a day was missed). */
export async function dbGetStreak(
  userId: string,
  today: string,
): Promise<number> {
  const h = await redis.hGetAll(key.streak(userId))
  if (!h.last) return 0
  const gap = dayNo(today) - dayNo(h.last)
  return gap <= 1 ? Number(h.count ?? 0) : 0
}

/** Call on a valid DAILY completion of today's puzzle. Idempotent per day. */
export async function dbTouchStreak(
  userId: string,
  today: string,
): Promise<number> {
  const h = await redis.hGetAll(key.streak(userId))
  let count = 1
  if (h.last) {
    const gap = dayNo(today) - dayNo(h.last)
    if (gap === 0) return Number(h.count ?? 1)
    if (gap === 1) count = Number(h.count ?? 0) + 1
  }
  await redis.hSet(key.streak(userId), {last: today, count: String(count)})
  return count
}
