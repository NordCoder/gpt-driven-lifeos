// Historical repeat strings use the deadline first, otherwise the planned day.
// Keep their calendar semantics separate from structured recurrence rules.
import { addDays, civilDay, makeClock, wallInstants, weekday } from '../ui/entities/task/intent/calendar.mjs'
import { legacyRepeatCadence } from '../ui/entities/task/intent/recurrence.mjs'

const DAY=86400000
const validDay=day=>typeof day==='string'&&/^\d{4}-\d{2}-\d{2}$/u.test(day)&&civilDay(...day.split('-').map(Number))===day

export function legacyNextDate(data,{now,zone}){
 const repeat=String(data.repeat||'').trim()
 if(!repeat)return null
 const cadence=legacyRepeatCadence(repeat,{allowBareWeekday:true})
 if(!cadence)return undefined
 const clock=makeClock({now,zone})
 const planned=data.scheduled_at?clock.local(new Date(data.scheduled_at)).day:null
 const scheduled=data.due_date||planned||clock.day
 if(!validDay(scheduled))return undefined
 const base=scheduled<clock.day?clock.day:scheduled
 const step=cadence.weekday!==undefined?(cadence.weekday-weekday(base)+7)%7||7:cadence.unit==='day'?1:7
 return addDays(base,step)||undefined
}

// Shift both historical dates by the same civil-day delta, preserving wall
// time (including seconds/milliseconds). Reject DST gaps and folds instead
// of inventing an instant or changing the task's clock time.
export function legacyDatePatch(data,next,{now,zone}){
 if(!validDay(next))return null
 const clock=makeClock({now,zone})
 const previous=data.scheduled_at?new Date(data.scheduled_at):null
 if(previous&&!Number.isFinite(+previous))return null
 const local=previous?clock.local(previous):null
 const anchor=data.due_date||local?.day
 if(anchor&&!validDay(anchor))return null
 const delta=anchor?(Date.parse(next)-Date.parse(anchor))/DAY:0
 let scheduled=null
 if(local){
  const day=addDays(local.day,delta)
  if(!day)return null
  const matches=wallInstants(day,local.time,clock)
  if(matches.length!==1)return null
  scheduled=new Date(Date.parse(matches[0])+previous.getUTCSeconds()*1000+previous.getUTCMilliseconds()).toISOString()
 }
 return {due_date:data.due_date||!local?next:null,scheduled_at:scheduled,scheduled_has_time:Boolean(scheduled&&data.scheduled_has_time===true)}
}

export function legacyOccurrence(data,reference){
 let next,patch
 try{
  next=legacyNextDate(data,reference)
  if(!next)return {status:'invalid',code:'unsupported_legacy_rule'}
  patch=legacyDatePatch(data,next,reference)
 }catch{return {status:'invalid',code:'invalid_legacy_clock'}}
 return patch?{status:'next',patch}:{status:'invalid',code:'unavailable_legacy_wall_time'}
}
