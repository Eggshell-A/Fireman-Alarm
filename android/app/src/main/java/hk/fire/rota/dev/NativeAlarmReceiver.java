package hk.fire.rota.dev;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import org.json.JSONObject;
public final class NativeAlarmReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context,Intent intent){String id=intent.getStringExtra("nativeId");JSONObject alarm=id==null?null:NativeAlarmStore.find(context,id);if(alarm==null)return;NativeAlarmStore.event(context,"triggered",alarm,"");NativeAlarmScheduler.notifyFired(context,alarm);}
}
