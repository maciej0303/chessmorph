/** Generic error detail for all responses. */
export type ErrorRsp = {error: string; status: number}

export type InitRsp = {
  levelId: number
  date: string
  username: string
  streak: number
  dailyCompleted: boolean
  best: number // 0 = not solved yet
}

export type SubmitReq = {
  levelId: number
  mode: 'daily' | 'archive'
  history: string // base64 of the byte history
}
export type SubmitRsp = {
  valid: true
  moves: number
  par: number
  best: number
  rank: number
  total: number
  streak: number
  newBest: boolean
}

export type LeaderboardRsp = {
  entries: {moves: number; people: number}[]
  you: {moves: number} | null
  par: number
  total: number
}

export type ArchiveRsp = {
  levels: {id: number; best: number; isToday: boolean}[]
}

export type Endpoint = (typeof Endpoint)[keyof typeof Endpoint]
export const Endpoint = {
  Init: 'api/init',
  Submit: 'api/submit',
  Leaderboard: 'api/leaderboard',
  Archive: 'api/archive',
  OnAppInstall: 'internal/on/app/install',
  OnMenuNewPost: 'internal/on/menu/new-post',
  OnMenuForcePost: 'internal/on/menu/force-post',
  OnSchedulerDaily: 'internal/scheduler/daily-post',
} as const

export const EndpointMethod = {
  [Endpoint.Init]: 'GET',
  [Endpoint.Submit]: 'POST',
  [Endpoint.Leaderboard]: 'GET',
  [Endpoint.Archive]: 'GET',
  [Endpoint.OnAppInstall]: 'POST',
  [Endpoint.OnMenuNewPost]: 'POST',
  [Endpoint.OnMenuForcePost]: 'POST',
  [Endpoint.OnSchedulerDaily]: 'POST',
} as const satisfies {[endpoint: string]: 'GET' | 'POST'}
