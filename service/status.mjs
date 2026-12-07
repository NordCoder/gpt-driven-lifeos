import {buildId,version} from '../worker/build-info.js'
import {readPolicy} from '../access/policy.mjs'
export function applicationReady(env){return /^[1-9]\d*$/.test(env.TELEGRAM_API_ID??'')&&Number(env.TELEGRAM_API_ID)<=2147483647&&/^[a-f0-9]{32}$/i.test(env.TELEGRAM_API_HASH??'')}
export async function telegramStatus(env){
 const mode=['experimental','coordinated'].includes(env.TELEGRAM_MODE)?env.TELEGRAM_MODE:'diagnostic'
 const credentials=applicationReady(env),session=Boolean(env.TELEGRAM_SESSION),bound=Boolean(env.TELEGRAM_COORDINATOR?.prepare)
 let coordinatorState=bound?'unavailable':'unbound',access=null
 if(bound){
  try{const row=await env.TELEGRAM_COORDINATOR.prepare('SELECT generation, owner IS NOT NULL AS busy FROM telegram_gate WHERE slot=1').first();if(row)coordinatorState=row.generation!==Number(env.TELEGRAM_GENERATION)?'generation_mismatch':row.busy?'busy':'idle'}catch{}
  try{access=await readPolicy(env)}catch{}
 }
 return {version,build_id:buildId,mode,owner_configured:Boolean(env.TELEGRAM_OWNER_ID),
  ingress_verified_by_operator:env.TELEGRAM_SITES_INGRESS==='verified-private-dispatch',ingress_risk_accepted:env.TELEGRAM_SITES_INGRESS==='accepted-private-dispatch-risk',
  application_credentials_present:Boolean(env.TELEGRAM_API_ID&&env.TELEGRAM_API_HASH),application_credentials_valid_format:credentials,session_present:session,coordinator_bound:bound,coordinator_state:coordinatorState,
  policy_state:!access?'unavailable':!access.policy.migrated_from_static?'not_initialized':access.policy.enabled?'enabled':'paused',
  policy_mode:access?.policy.mode??null,policy_revision:access?.policy.revision??null,
  mtproto_probe_ready:credentials,
  telegram_query_ready:Boolean(credentials&&session&&access?.policy.migrated_from_static&&access.policy.enabled&&mode==='coordinated'&&coordinatorState==='idle'),
  readiness_note:'Configuration only; session validity, live chat permissions and Telegram connectivity are not proven by this status.'}
}
