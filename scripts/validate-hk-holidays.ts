import assert from 'node:assert/strict';
import {baseScheduleResolver,holidayProvider} from '../src/services/schedule';
import {parseDateKey} from '../src/domain/validation/date';
const key=parseDateKey;
assert.equal(holidayProvider.get(key('2026-01-01')).status,'verified');
assert.equal(baseScheduleResolver.resolve('2026-01-01','A').isPublicHoliday,true);
assert.equal(baseScheduleResolver.resolve('2026-01-02','A').isPublicHoliday,false);
assert.equal(baseScheduleResolver.resolve('2026-01-02','A').holidayStatus,'verified');
assert.equal(baseScheduleResolver.resolve('2026-01-01','A').verificationStatus,'projected');
assert.equal(baseScheduleResolver.resolve('2027-02-09','A').isPublicHoliday,true);
assert.equal(baseScheduleResolver.resolve('2028-01-01','A').holidayStatus,'unavailable');
console.log('Hong Kong holiday checks passed');
import data from '../src/data/holidays/hk-1823.json';
import {baselineDays} from '../src/data/baseline/2027';
const official2027=data.holidays.filter(item=>item.date.startsWith('2027')).map(item=>item.date).sort();
const baseline2027=baselineDays.filter(item=>item.isPublicHoliday).map(item=>item.date).sort();
assert.deepEqual(official2027,baseline2027);
for(const year of data.coveredYears){assert.equal(data.holidays.filter(item=>item.date.startsWith(String(year))).length,17);}
assert.equal(holidayProvider.get(key('2026-12-25')).holiday?.name,'聖誕節');
