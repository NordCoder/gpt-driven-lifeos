import {collectExpiredEdits} from '../lifeos/application/note-operations.mjs'
import legacy from './index.js'
import {extendWorker} from '../service/transport.mjs'
import {withLifeOS} from '../lifeos/http.mjs'
import {withLifeOSUI} from '../lifeos/ui/http.mjs'
import {dispatchReminders} from '../lifeos/application/reminders.mjs'
export default {
  ...withLifeOSUI(withLifeOS(extendWorker(legacy))),
  async scheduled(_event, env) {
    await dispatchReminders(env)
    if (env.LIFEOS_ENABLED==='1') await collectExpiredEdits(env.TELEGRAM_COORDINATOR)
  },
}
