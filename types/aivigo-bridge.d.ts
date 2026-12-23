// Types of the Aivigo App Bridge v1 (window.aivigo, loaded from /_aivigo/bridge-v1.js).
// Generated; do not edit.

/** Why a call was refused: `error.code`. */
export type AivigoErrorCode = 'not_supported' | 'invalid_arguments' | 'timeout' | 'no_host' | 'not_allowed' | 'denied' | 'permission_required' | 'token_limit_reached' | 'utility_daily_limit_reached' | 'content_blocked' | 'storage_full' | 'value_too_large' | 'rate_limited' | 'unavailable'

export interface AivigoError extends Error {
  code: AivigoErrorCode
}

/** Functions a host may answer; see AivigoContext.capabilities. */
export type AivigoMethod = 'getContext' | 'toast' | 'openChat' | 'resize' | 'getSessionToken' | 'ai.complete' | 'storage.get' | 'storage.set' | 'storage.remove'

/** The call of this utility's tool behind an answer. */
export interface AivigoRequest {
  /** Name of the tool in aivigo-app.json. */
  tool: string
  /** The arguments your tool received. Check them like any input. */
  arguments: Record<string, unknown>
}

export interface AivigoContext {
  theme: 'light' | 'dark'
  language: 'vi' | 'en'
  /** A whole page, or a card inside the chat. */
  view: 'page' | 'card'
  platform: 'web' | 'mobile'
  /** Set when the page or card opens from an answer that used this utility: show the same place, day… as the answer. */
  request?: AivigoRequest
  /** The functions this copy of Aivigo answers. Older hosts leave it out: then only getContext, toast, openChat, resize and getSessionToken. */
  capabilities?: AivigoMethod[]
}

export interface AivigoMessage {
  role: 'system' | 'user' | 'assistant'
  /** At most 40000 characters. */
  content: string
}

export interface AivigoCompleteRequest {
  /** A single question; or give messages. */
  prompt?: string
  /** 1 to 50 messages. */
  messages?: AivigoMessage[]
  model?: 'aivigo-fast' | 'aivigo-smart'
  /** 1 to 4000; 1000 when left out. */
  max_tokens?: number
}

export interface AivigoBridge {
  readonly version: 1
  getContext(): Promise<AivigoContext>
  /** Called when the theme, language or view changes; returns how to stop listening. */
  onContextChange(listener: (context: AivigoContext) => void): () => void
  /** A short message from Aivigo, at most 160 characters. */
  toast(text: string): Promise<null>
  /** Fills the chat box (at most 500 characters); the person sends it. Only after they click in the page. */
  openChat(prompt: string): Promise<null>
  /** Height of the card in the chat, in CSS pixels. */
  resize(height: number): Promise<null>
  /** A 5-minute token for your own server. Needs scope "session"; the person is asked first. */
  getSessionToken(): Promise<{ token: string; expires_in: number }>
  readonly ai: {
    /** Needs scope "ai.user_quota". */
    complete(request: AivigoCompleteRequest): Promise<{ text: string; charged_tokens: number }>
  }
  /** JSON per person, kept by Aivigo: 100 keys, 32 KB each, 512 KB in all. Needs scope "storage". */
  readonly storage: {
    get<T = unknown>(key: string): Promise<T | null>
    set(key: string, value: unknown): Promise<unknown>
    remove(key: string): Promise<unknown>
  }
}

declare global {
  interface Window {
    aivigo: AivigoBridge
  }
  var aivigo: AivigoBridge
}

export {}
