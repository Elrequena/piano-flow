import { initializeApp } from 'firebase/app'
import {
  type Auth,
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth'
import {
  IdentityError,
  type IdentityService,
  type UserListener,
  type UserProfile,
} from '../services/identity-service.ts'
import { readIdentityConfig, type IdentityConfig } from './identity-config.ts'

const DISMISSED_CODES = new Set(['auth/popup-closed-by-user', 'auth/cancelled-popup-request'])
const FALLBACK_NAME = 'Usuario'

function toProfile(user: User): UserProfile {
  return { name: user.displayName?.trim() || FALLBACK_NAME, photoUrl: user.photoURL }
}

/** Google sign-in through Firebase Auth, using the provider's popup window. */
export class FirebaseIdentityService implements IdentityService {
  readonly available: boolean
  private readonly auth: Auth | null

  constructor(config: IdentityConfig | null = readIdentityConfig()) {
    this.available = config !== null
    this.auth = config ? getAuth(initializeApp(config)) : null
  }

  subscribe(listener: UserListener): () => void {
    if (!this.auth) {
      listener(null)
      return () => {}
    }
    return onAuthStateChanged(this.auth, (user) => listener(user ? toProfile(user) : null))
  }

  async signIn(): Promise<void> {
    if (!this.auth) throw new IdentityError('El inicio de sesión no está configurado.')
    const provider = new GoogleAuthProvider()
    provider.setCustomParameters({ prompt: 'select_account' })
    try {
      await signInWithPopup(this.auth, provider)
    } catch (error) {
      const code = (error as { code?: string }).code ?? ''
      if (DISMISSED_CODES.has(code)) return
      throw new IdentityError(
        code === 'auth/popup-blocked'
          ? 'El navegador bloqueó la ventana de inicio de sesión.'
          : 'No se pudo iniciar sesión.',
      )
    }
  }

  async signOut(): Promise<void> {
    if (this.auth) await signOut(this.auth)
  }
}
