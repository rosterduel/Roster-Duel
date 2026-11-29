import { getSessionToken } from './session';
import {
  AccountStats,
  AuthResult,
  CreateMatchRequest,
  CreateMatchResponse,
  GameResult,
  LeaderboardEntry,
  MatchHistory,
  MatchState,
  PickResult,
  PlayerSummary,
  PublicUser,
  Team,
  UserRecord,
} from './types';

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'X-Session-Token': getSessionToken(),
      ...init?.headers,
    },
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(body.message ?? `Request to ${path} failed with ${res.status}`, res.status);
  }

  return res.json() as Promise<T>;
}

export const api = {
  /** Legacy free-browse pool — interim/superseded by the per-slot draft pool embedded in match state (spec 4c). Kept only for backward compatibility. */
  getPlayers: (sport = 'nba') => request<PlayerSummary[]>(`/players?sport=${sport}`),

  getTeams: (sport = 'nba') => request<Team[]>(`/teams?sport=${sport}`),

  createMatch: (options: CreateMatchRequest) => request<CreateMatchResponse>('/matches', { method: 'POST', body: JSON.stringify(options) }),

  joinMatch: (roomCode: string) => request<CreateMatchResponse>(`/matches/${roomCode}/join`, { method: 'POST' }),

  getMatchState: (roomCode: string) => request<MatchState>(`/matches/${roomCode}`),

  /** Locks in a pick for the current round (spec 4c step 4). Omit `position` unless resubmitting after a `choose_position` response. */
  pickPlayer: (rosterId: string, stintId: string, position?: string) =>
    request<PickResult>(`/matches/roster/${rosterId}/pick`, { method: 'POST', body: JSON.stringify({ stintId, position }) }),

  respinCurrentRound: (rosterId: string, type: 'team' | 'era') =>
    request<MatchState>(`/matches/roster/${rosterId}/respin`, { method: 'POST', body: JSON.stringify({ type }) }),

  lockRoster: (rosterId: string) => request<MatchState>(`/matches/roster/${rosterId}/lock`, { method: 'POST' }),

  regenerateRecap: (roomCode: string) => request<GameResult>(`/matches/${roomCode}/recap`, { method: 'POST' }),

  getMe: () => request<PublicUser>('/users/me'),

  changeDisplayName: (displayName: string) =>
    request<PublicUser>('/users/me/display-name', { method: 'PATCH', body: JSON.stringify({ displayName }) }),

  getMyRecord: () => request<UserRecord>('/stats/me'),

  getLeaderboard: (limit = 20) => request<LeaderboardEntry[]>(`/leaderboard?limit=${limit}`),

  getMyHistory: () => request<MatchHistory>('/stats/me/history'),

  getMyStats: () => request<AccountStats>('/stats/me/summary'),

  signUp: (email: string, password: string) => request<AuthResult>('/auth/signup', { method: 'POST', body: JSON.stringify({ email, password }) }),

  logIn: (email: string, password: string) => request<AuthResult>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),

  logOut: () => request<{ ok: true }>('/auth/logout', { method: 'POST' }),

  forgotPassword: (email: string) => request<{ ok: true }>('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) }),

  resetPassword: (token: string, password: string) =>
    request<AuthResult>('/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, password }) }),

  setResultEmails: (enabled: boolean) => request<PublicUser>('/users/me/result-emails', { method: 'PATCH', body: JSON.stringify({ enabled }) }),

  /** Guest "email me when it's ready" for one match; an empty email clears it. */
  setNotifyEmail: (rosterId: string, email: string) =>
    request<{ notifyEmail: string | null }>(`/matches/roster/${rosterId}/notify`, { method: 'POST', body: JSON.stringify({ email }) }),
};
