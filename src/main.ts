import { App } from './app.ts'
import { FirestoreCloudSessionFactory } from './cloud/firestore-cloud-session.factory.ts'
import { FirebaseIdentityService } from './identity/firebase-identity.service.ts'
import { LocalStorageSettingsRepository } from './storage/local-storage-settings.repository.ts'

const root = document.querySelector<HTMLElement>('#app')
if (!root) throw new Error('No se encontró el contenedor #app.')

const localSettings = new LocalStorageSettingsRepository()
const app = new App(
  root,
  localSettings,
  new FirebaseIdentityService(),
  new FirestoreCloudSessionFactory(localSettings),
)
void app.start()

if (import.meta.hot) {
  import.meta.hot.dispose(() => app.destroy())
}
