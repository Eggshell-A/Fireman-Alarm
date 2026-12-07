package hk.fire.rota.dev;

import android.Manifest;
import android.app.NotificationManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.app.ActivityCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(name="NativeAlarm")
public final class NativeAlarmPlugin extends Plugin {
    private JSObject capabilities(){NotificationManager n=(NotificationManager)getContext().getSystemService(android.content.Context.NOTIFICATION_SERVICE);boolean notification=n.areNotificationsEnabled()&&(Build.VERSION.SDK_INT<33||ActivityCompat.checkSelfPermission(getContext(),Manifest.permission.POST_NOTIFICATIONS)==PackageManager.PERMISSION_GRANTED);boolean exact=NativeAlarmScheduler.exactAllowed(getContext());JSObject out=new JSObject();out.put("platform","android");out.put("mode","android-exact");out.put("permission",exact?"authorized":"denied");out.put("notification",notification?"authorized":"denied");out.put("fullScreen",NativeAlarmScheduler.fullScreenAllowed(getContext())?"authorized":"denied");out.put("dnd",n.isNotificationPolicyAccessGranted()?"authorized":"limited");out.put("soundAvailable",true);out.put("bootResyncAt",NativeAlarmStore.prefs(getContext()).getLong("bootResyncAt",0));if(!exact)out.put("reason","需要在系統設定開啟精準鬧鐘權限");return out;}
    @PluginMethod public void getCapabilities(PluginCall call){call.resolve(capabilities());}
    @PluginMethod public void requestAuthorization(PluginCall call){try{
        if(Build.VERSION.SDK_INT>=33&&ActivityCompat.checkSelfPermission(getContext(),Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)ActivityCompat.requestPermissions(getActivity(),new String[]{Manifest.permission.POST_NOTIFICATIONS},8801);
        if(Build.VERSION.SDK_INT>=31&&!NativeAlarmScheduler.exactAllowed(getContext())){Intent intent=new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,Uri.parse("package:"+getContext().getPackageName()));getActivity().startActivity(intent);}
        call.resolve(capabilities());
    }catch(Exception e){call.reject(e.toString());}}
    @PluginMethod public void listScheduled(PluginCall call){JSArray alarms=new JSArray();for(JSONObject alarm:NativeAlarmStore.plan(getContext()))if(NativeAlarmScheduler.pending(getContext(),alarm.optString("nativeId")))alarms.put(alarm);JSObject out=new JSObject();out.put("alarms",alarms);call.resolve(out);}
    @PluginMethod public void applyDiff(PluginCall call){JSObject diff=call.getObject("diff");if(diff==null){call.reject("Missing diff");return;}try{
        JSONArray cancel=diff.optJSONArray("cancel");if(cancel!=null)for(int i=0;i<cancel.length();i++){String id=cancel.getString(i);NativeAlarmScheduler.cancel(getContext(),id);NativeAlarmStore.remove(getContext(),id);}
        for(String field:new String[]{"update","add"}){JSONArray items=diff.optJSONArray(field);if(items==null)continue;for(int i=0;i<items.length();i++){JSONObject alarm=items.getJSONObject(i);String id=alarm.getString("nativeId");if("update".equals(field))NativeAlarmScheduler.cancel(getContext(),id);NativeAlarmScheduler.schedule(getContext(),alarm);NativeAlarmStore.upsert(getContext(),alarm);}}
        JSONArray metadata=diff.optJSONArray("metadata");if(metadata!=null)for(int i=0;i<metadata.length();i++)NativeAlarmStore.upsert(getContext(),metadata.getJSONObject(i));call.resolve();
    }catch(Exception e){NativeAlarmStore.event(getContext(),"scheduling-error",new JSONObject(),e.toString());call.reject(e.toString());}}
    @PluginMethod public void cancel(PluginCall call){String id=call.getString("nativeId");if(id==null){call.reject("Missing ID");return;}NativeAlarmScheduler.cancel(getContext(),id);NativeAlarmStore.remove(getContext(),id);call.resolve();}
    @PluginMethod public void snooze(PluginCall call){String id=call.getString("nativeId");if(id==null){call.reject("Missing ID");return;}NativeAlarmScheduler.snooze(getContext(),id);call.resolve();}
    @PluginMethod public void stop(PluginCall call){String id=call.getString("nativeId");if(id==null){call.reject("Missing ID");return;}NativeAlarmScheduler.stop(getContext(),id);call.resolve();}
    @PluginMethod public void readEventJournal(PluginCall call){JSObject out=new JSObject();out.put("events",NativeAlarmStore.events(getContext()));call.resolve(out);}
    @PluginMethod public void acknowledgeEvents(PluginCall call){JSArray ids=call.getArray("eventIds");NativeAlarmStore.acknowledge(getContext(),ids==null?new JSONArray():ids);call.resolve();}
    @PluginMethod public void scheduleTestAlarm(PluginCall call){JSObject alarm=call.getObject("alarm");if(alarm==null){call.reject("Missing test alarm");return;}try{NativeAlarmScheduler.schedule(getContext(),alarm);NativeAlarmStore.upsert(getContext(),alarm);call.resolve();}catch(Exception e){call.reject(e.toString());}}
    @PluginMethod public void scheduleCatchUp(PluginCall call){scheduleTestAlarm(call);}
}
