package hk.fire.rota.dev;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
public final class NativeAlarmActionReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context,Intent intent){String id=intent.getStringExtra("nativeId");if(id==null)return;if("SNOOZE".equals(intent.getAction()))NativeAlarmScheduler.snooze(context,id);else if("STOP".equals(intent.getAction()))NativeAlarmScheduler.stop(context,id);}
}
