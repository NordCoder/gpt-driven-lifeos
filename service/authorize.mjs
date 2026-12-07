import {failure} from './errors.mjs'
export function authorize(request,env) {
  if (!['verified-private-dispatch','accepted-private-dispatch-risk'].includes(env.TELEGRAM_SITES_INGRESS) || !env.TELEGRAM_OWNER_ID)
    throw failure('NOT_CONFIGURED')
  if (request.headers.get('oai-authenticated-user-id') !== env.TELEGRAM_OWNER_ID) throw failure('AUTH_REQUIRED')
}
