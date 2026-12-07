import type { DateKey, Team } from '../types';
export function parseDateKey(value:string):DateKey {
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('日期必須為 YYYY-MM-DD');
 const parsed=new Date(`${value}T00:00:00.000Z`);
 if(!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0,10)!==value) throw new Error('日期不存在');
 return value as DateKey;
}
export function parseTeam(value:string):Team {
 if(value!=='A' && value!=='B' && value!=='C') throw new Error('隊別必須為 A、B 或 C');
 return value;
}
