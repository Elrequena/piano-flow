/** The only user data the app needs: an id, a display name and, when available, a thumbnail. */
export interface UserProfile {
  userId: string
  name: string
  photoUrl: string | null
}

export type UserListener = (user: UserProfile | null) => void

/** Provider-agnostic sign-in contract; the UI never depends on a concrete backend. */
export interface IdentityService {
  /** False when the backend is not configured (e.g. missing environment variables). */
  readonly available: boolean
  /** Calls the listener with the current user (or null) now and on every change. */
  subscribe(listener: UserListener): () => void
  /** Opens the provider's floating sign-in window. Resolves quietly if the user dismisses it. */
  signIn(): Promise<void>
  signOut(): Promise<void>
}

export class IdentityError extends Error {}
