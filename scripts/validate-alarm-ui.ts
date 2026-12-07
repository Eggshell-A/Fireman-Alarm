import assert from 'node:assert/strict';
import {initialWorkAlarmMode} from '../src/domain/alarms';
const config={id:'a',name:'a',time:'07:00',enabled:true,ringtone:{kind:'builtin' as const,id:'default'},vibration:true,snoozeMinutes:5 as const,maxSnoozes:1 as const};
assert.equal(initialWorkAlarmMode({mode:'custom',config}),'custom');
assert.equal(initialWorkAlarmMode({mode:'unconfigured'}),'none');
assert.equal(initialWorkAlarmMode(undefined),'none');
assert.equal(initialWorkAlarmMode({mode:'existing-alarm',alarmIds:['a']}),'existing-alarm');
console.log('alarm editor initialization passed');
