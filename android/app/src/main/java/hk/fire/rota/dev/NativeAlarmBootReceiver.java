package hk.fire.rota.dev;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import org.json.JSONObject;
public final class NativeAlarmBootReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context,Intent intent){String action=intent.getAction();if(!Intent.ACTION_BOOT_COMPLETED.equals(action)&&!Intent.ACTION_TIME_CHANGED.equals(action)&&!Intent.ACTION_TIMEZONE_CHANGED.equals(action)&&!"android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED".equals(action))return;if(Intent.ACTION_BOOT_COMPLETED.equals(action))NativeAlarmStore.prefs(context).edit().putLong("bootResyncAt",System.currentTimeMillis()).commit();for(JSONObject alarm:NativeAlarmStore.plan(context)){long at=alarm.optLong("secondDueAt",alarm.optLong("triggerInstant"));if(at>System.currentTimeMillis()){try{NativeAlarmScheduler.schedule(context,alarm);}catch(Exception e){NativeAlarmStore.event(context,"scheduling-error",alarm,e.toString());}}}}
}
