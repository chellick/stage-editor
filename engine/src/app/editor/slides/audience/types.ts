import type { AudienceSettings, Reaction } from './engagement/schema'

export interface AudienceNetwork {
  name: string
  address: string
}

export interface AudienceSession {
  id: string
  url: string
}

export interface AudiencePoll {
  key: number
  kind: 'poll' | 'alignment' | 'stamps'
  question: string
  choices: string[]
  tallies?: number[]
}

export interface AudienceProgress {
  played: number
  steps: number
  automatic: boolean
  ready: boolean
}

export type AudienceFrame = { controls?: AudienceSettings; progress?: AudienceProgress } & (
  | { paused: true }
  | { paused: false; slide: number; total: number; polls: AudiencePoll[] }
)
export type AudienceEvent = { id: string } & (
  | { type: 'count'; count: number; active: number[] }
  | { type: 'reaction'; kind: Reaction; guest: number; slide: number }
  | { type: 'question'; guest: number; slide: number; number: number; text: string }
  | { type: 'vote'; key: number; index: number; voter: string }
  | {
      type: 'spotlight'
      guest: number
      request: number
      status: 'accepted' | 'declined' | 'ended' | 'expired' | 'released'
    }
  | {
      type: 'navigate'
      guest: number
      request: number
      slide: number
      played: number
      action: 'previous' | 'next' | 'jump'
      target?: number
    }
  | { type: 'stop' }
)
