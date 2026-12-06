import { App } from './app.ts'
import { FirebaseIdentityService } from './identity/firebase-identity.service.ts'
import { LocalStorageSettingsRepository } from './storage/local-storage-settings.repository.ts'

const root = document.querySelector<HTMLElement>('#app')
if (!root) throw new Error('No se encontró el contenedor #app.')

const app = new App(root, new LocalStorageSettingsRepository(), new FirebaseIdentityService())
void app.start()

if (import.meta.hot) {
  import.meta.hot.dispose(() => app.destroy())
}
