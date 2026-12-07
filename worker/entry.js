import legacy from './index.js'
import {extendWorker} from '../service/transport.mjs'
import {withLifeOS} from '../lifeos/http.mjs'
import {withLifeOSUI} from '../lifeos/ui/http.mjs'
export default withLifeOSUI(withLifeOS(extendWorker(legacy)))
