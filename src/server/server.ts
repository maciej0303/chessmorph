import {once} from 'node:events'
import type {IncomingMessage, ServerResponse} from 'node:http'
import {context, reddit} from '@devvit/web/server'
import type {
  PartialJsonValue,
  T3,
  TriggerResponse,
  UiResponse,
} from '@devvit/web/shared'
import {
  type ArchiveRsp,
  Endpoint,
  EndpointMethod,
  type ErrorRsp,
  type InitRsp,
  type LeaderboardRsp,
  type SubmitReq,
  type SubmitRsp,
} from '../shared/api.ts'
import {
  dbClaimDaily,
  dbFinishDaily,
  dbGetBest,
  dbGetDaily,
  dbGetHistogram,
  dbGetPost,
  dbGetStreak,
  dbRecordBest,
  dbReleaseDaily,
  dbSetPost,
  dbTouchStreak,
} from './db.ts'
import {
  dayNumber,
  LEVELS,
  levelById,
  levelForDate,
  todayUtc,
} from './levels.ts'
import {validate} from './validator.ts'

type AnyRsp =
  | InitRsp
  | SubmitRsp
  | LeaderboardRsp
  | ArchiveRsp
  | UiResponse
  | TriggerResponse
  | ErrorRsp

const err = (status: number, error: string): ErrorRsp => ({error, status})

export async function onReq(
  reqMsg: IncomingMessage,
  rspMsg: ServerResponse,
): Promise<void> {
  try {
    await route(reqMsg, rspMsg)
  } catch (e) {
    const msg = `server error; ${e instanceof Error ? e.stack : e}`
    console.error(msg)
    writeJson<ErrorRsp>(500, {error: 'server_error', status: 500}, rspMsg)
  }
}

async function route(
  reqMsg: IncomingMessage,
  rspMsg: ServerResponse,
): Promise<void> {
  const url = new URL(reqMsg.url ?? '/', 'http://localhost')
  const endpoint = url.pathname.slice(1) as Endpoint
  const method = EndpointMethod[endpoint]

  let rsp: AnyRsp
  if (method !== reqMsg.method) {
    rsp = err(404, 'not_found')
  } else {
    switch (endpoint) {
      case Endpoint.Init:
        rsp = await routeInit()
        break
      case Endpoint.Submit:
        rsp = await routeSubmit(reqMsg)
        break
      case Endpoint.Leaderboard:
        rsp = await routeLeaderboard(url)
        break
      case Endpoint.Archive:
        rsp = await routeArchive()
        break
      case Endpoint.OnMenuNewPost:
        rsp = await routeMenuPost(false)
        break
      case Endpoint.OnMenuForcePost:
        rsp = await routeMenuPost(true)
        break
      case Endpoint.OnSchedulerDaily:
        await createDailyPost(false)
        rsp = {}
        break
      case Endpoint.OnAppInstall:
        await createDailyPost(false)
        rsp = {}
        break
      default:
        endpoint satisfies never
        rsp = err(404, 'not_found')
        break
    }
  }

  writeJson<PartialJsonValue>('status' in rsp ? rsp.status : 200, rsp, rspMsg)
}

// ---- game routes -----------------------------------------------------------

/** Level and date for the post this request came from. */
async function resolvePost(): Promise<{levelId: number; date: string}> {
  const t3 = context.postId
  const rec = t3 ? await dbGetPost(t3) : undefined
  if (rec) return rec
  const date = todayUtc()
  return {levelId: levelForDate(date).id, date}
}

async function routeInit(): Promise<InitRsp | ErrorRsp> {
  const userId = context.userId
  if (!userId) return err(401, 'not_logged_in')
  const {levelId, date} = await resolvePost()
  const [username, best, streak] = await Promise.all([
    reddit.getCurrentUsername(),
    dbGetBest(levelId, userId),
    dbGetStreak(userId, todayUtc()),
  ])
  return {
    levelId,
    date,
    username: username ?? 'anonymous',
    streak,
    dailyCompleted: best > 0,
    best,
  }
}

async function routeSubmit(
  reqMsg: IncomingMessage,
): Promise<SubmitRsp | ErrorRsp> {
  const userId = context.userId
  if (!userId) return err(401, 'not_logged_in')

  const req = await readJson<SubmitReq>(reqMsg)
  if (typeof req.history !== 'string') return err(400, 'bad_request')

  const post = await resolvePost()
  const mode = req.mode === 'archive' ? 'archive' : 'daily'
  // Daily: the level is decided by the post, never by the client.
  const levelId = mode === 'daily' ? post.levelId : Number(req.levelId)
  const level = levelById(levelId)
  if (!level) return err(400, 'unknown_level')

  const history = new Uint8Array(Buffer.from(req.history, 'base64'))
  const verdict = validate(level, history)
  if (!verdict.valid) return err(400, 'invalid_solution')

  const {newBest, best} = await dbRecordBest(levelId, userId, verdict.moves)

  const today = todayUtc()
  let streak = await dbGetStreak(userId, today)
  if (mode === 'daily' && post.date === today) {
    streak = await dbTouchStreak(userId, today)
  }

  const hist = await dbGetHistogram(levelId)
  const total = hist.reduce((s, e) => s + e.people, 0)
  const better = hist
    .filter(e => e.moves < best)
    .reduce((s, e) => s + e.people, 0)

  return {
    valid: true,
    moves: verdict.moves,
    par: level.par ?? 0,
    best,
    rank: better + 1,
    total,
    streak,
    newBest,
  }
}

async function routeLeaderboard(url: URL): Promise<LeaderboardRsp | ErrorRsp> {
  const userId = context.userId
  if (!userId) return err(401, 'not_logged_in')
  const q = url.searchParams.get('levelId')
  const levelId = q ? Number(q) : (await resolvePost()).levelId
  const level = levelById(levelId)
  if (!level) return err(400, 'unknown_level')

  const [entries, best] = await Promise.all([
    dbGetHistogram(levelId),
    dbGetBest(levelId, userId),
  ])
  return {
    entries,
    you: best > 0 ? {moves: best} : null,
    par: level.par ?? 0,
    total: entries.reduce((s, e) => s + e.people, 0),
  }
}

async function routeArchive(): Promise<ArchiveRsp | ErrorRsp> {
  const userId = context.userId
  if (!userId) return err(401, 'not_logged_in')
  const todayId = levelForDate(todayUtc()).id
  const levels = await Promise.all(
    LEVELS.map(async l => ({
      id: l.id,
      best: await dbGetBest(l.id, userId),
      isToday: l.id === todayId,
    })),
  )
  return {levels}
}

// ---- daily post ------------------------------------------------------------

async function createDailyPost(
  force: boolean,
): Promise<{created: boolean; id?: string; url?: string}> {
  const date = todayUtc()
  if (force) await dbReleaseDaily(date)

  if (!(await dbClaimDaily(date))) {
    const existing = await dbGetDaily(date)
    if (existing && existing !== 'pending') {
      const post = await reddit.getPostById(existing as T3)
      return {created: false, id: existing, url: post.url}
    }
    return {created: false}
  }

  try {
    const level = levelForDate(date)
    const post = await reddit.submitCustomPost({
      title: `ChessMorph #${dayNumber(date)} (${date})`,
    })
    await dbSetPost(post.id, level.id, date)
    await dbFinishDaily(date, post.id)
    return {created: true, id: post.id, url: post.url}
  } catch (e) {
    await dbReleaseDaily(date) // let the next attempt retry
    throw e
  }
}

async function routeMenuPost(force: boolean): Promise<UiResponse> {
  const r = await createDailyPost(force)
  if (r.url) {
    return {
      showToast: {
        text: r.created ? 'Post created.' : 'Today already has a post.',
        appearance: 'success',
      },
      navigateTo: r.url,
    }
  }
  return {showToast: {text: 'Post is being created, try again.'}}
}

// ---- http helpers ----------------------------------------------------------

async function readJson<T>(reqMsg: IncomingMessage): Promise<T> {
  const chunks: Uint8Array[] = []
  reqMsg.on('data', chunk => chunks.push(chunk))
  await once(reqMsg, 'end')
  return JSON.parse(`${Buffer.concat(chunks)}`)
}

function writeJson<T extends PartialJsonValue>(
  status: number,
  json: Readonly<T>,
  rsp: ServerResponse,
): void {
  const body = JSON.stringify(json)
  const len = Buffer.byteLength(body)
  rsp.writeHead(status, {
    'Content-Length': len,
    'Content-Type': 'application/json',
  })
  rsp.end(body)
}
