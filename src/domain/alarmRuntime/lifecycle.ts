import type {EffectiveAlarmOccurrence,RingSession,RuntimeRecord} from './types';
export const GRACE_MS=30*60000;
export const SNOOZE_MS=5*60000;
export function dueDecision(scheduled:number,now:number):'future'|'ring'|'missed'{return now<scheduled?'future':now-scheduled<=GRACE_MS?'ring':'missed';}
export function canSnooze(session:RingSession,records:RuntimeRecord[]){return session.occurrences.length>0&&session.occurrences.every(o=>!records.find(r=>r.id===o.occurrenceId)?.snoozedOnce);}
export function mergeRing(existing:RingSession|undefined,incoming:EffectiveAlarmOccurrence[],now:number,test=false):RingSession|undefined{
 if(!incoming.length)return existing;
 const sorted=[...incoming].sort((a,b)=>a.triggerDateTime-b.triggerDateTime||a.occurrenceId.localeCompare(b.occurrenceId));
 if(!existing)return {id:crypto.randomUUID(),startedAt:now,occurrences:sorted,sound:sorted[0].sound,test,joinedCount:0};
 const have=new Set(existing.occurrences.map(o=>o.occurrenceId));const joined=sorted.filter(o=>!have.has(o.occurrenceId));
 return joined.length?{...existing,occurrences:[...existing.occurrences,...joined],joinedCount:existing.joinedCount+joined.length}:existing;
}
