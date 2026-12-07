package hk.fire.rota.dev;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import org.json.JSONObject;

final class NativeAlarmScheduler {
    static final String CHANNEL="fire-rota-alarms-v2";
    private NativeAlarmScheduler() {}
    static AlarmManager manager(Context c){return (AlarmManager)c.getSystemService(Context.ALARM_SERVICE);}
    static boolean exactAllowed(Context c){return Build.VERSION.SDK_INT<31||manager(c).canScheduleExactAlarms();}
    static boolean fullScreenAllowed(Context c){NotificationManager n=(NotificationManager)c.getSystemService(Context.NOTIFICATION_SERVICE);return Build.VERSION.SDK_INT<34||n.canUseFullScreenIntent();}
    static int code(String id){return id.hashCode() & 0x7fffffff;}
    static PendingIntent trigger(Context c,String id,int flags){Intent intent=new Intent(c,NativeAlarmReceiver.class).setAction("FIRE_ROTA_TRIGGER").setData(Uri.parse("firerota://alarm/"+id));intent.putExtra("nativeId",id);return PendingIntent.getBroadcast(c,code(id),intent,flags|PendingIntent.FLAG_IMMUTABLE);}
    static boolean pending(Context c,String id){return trigger(c,id,PendingIntent.FLAG_NO_CREATE)!=null;}
    static String soundKey(JSONObject alarm){String key=alarm.optString("soundKey","default");return "chime".equals(key)||"pulse".equals(key)?key:"default";}
    static String channelId(JSONObject alarm){return CHANNEL+"-"+soundKey(alarm)+(alarm.optBoolean("vibration",true)?"-vibrate":"-no-vibrate");}
    static int soundResource(JSONObject alarm){switch(soundKey(alarm)){case "chime":return R.raw.chime_alarm;case "pulse":return R.raw.pulse_alarm;default:return R.raw.default_alarm;}}
    static void ensureChannel(Context c,JSONObject alarm){if(Build.VERSION.SDK_INT<26)return;NotificationManager n=(NotificationManager)c.getSystemService(Context.NOTIFICATION_SERVICE);String id=channelId(alarm);if(n.getNotificationChannel(id)!=null)return;NotificationChannel channel=new NotificationChannel(id,"消防輪值鬧鐘 · "+soundKey(alarm),NotificationManager.IMPORTANCE_HIGH);channel.setDescription("按排班準時提醒當值");Uri sound=Uri.parse("android.resource://"+c.getPackageName()+"/"+soundResource(alarm));channel.setSound(sound,new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());channel.enableVibration(alarm.optBoolean("vibration",true));n.createNotificationChannel(channel);}
    static void schedule(Context c,JSONObject alarm){if(!exactAllowed(c))throw new SecurityException("Exact Alarm 未獲授權");String id=alarm.optString("nativeId");long at=alarm.optLong("secondDueAt",alarm.optLong("triggerInstant"));if(id.isEmpty()||at<=System.currentTimeMillis())throw new IllegalArgumentException("Alarm time or ID invalid");ensureChannel(c,alarm);PendingIntent operation=trigger(c,id,PendingIntent.FLAG_UPDATE_CURRENT);Intent show=new Intent(c,MainActivity.class).setAction("FIRE_ROTA_OPEN_ALARM").putExtra("nativeId",id);PendingIntent showIntent=PendingIntent.getActivity(c,code(id),show,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);manager(c).setAlarmClock(new AlarmManager.AlarmClockInfo(at,showIntent),operation);}
    static void cancel(Context c,String id){PendingIntent p=trigger(c,id,PendingIntent.FLAG_NO_CREATE);if(p!=null){manager(c).cancel(p);p.cancel();}((NotificationManager)c.getSystemService(Context.NOTIFICATION_SERVICE)).cancel(code(id));}
    static void snooze(Context c,String id){JSONObject item=NativeAlarmStore.find(c,id);if(item==null||item.optBoolean("snoozedOnce"))return;try{item.put("snoozedOnce",true);item.put("secondDueAt",System.currentTimeMillis()+300000);NativeAlarmStore.event(c,"snoozed",item,"");NativeAlarmStore.upsert(c,item);schedule(c,item);((NotificationManager)c.getSystemService(Context.NOTIFICATION_SERVICE)).cancel(code(id));}catch(Exception e){NativeAlarmStore.event(c,"scheduling-error",item,e.toString());}}
    static void stop(Context c,String id){JSONObject item=NativeAlarmStore.find(c,id);if(item==null)return;cancel(c,id);NativeAlarmStore.event(c,"stopped",item,"");NativeAlarmStore.remove(c,id);}
    static PendingIntent action(Context c,String id,String action){Intent intent=new Intent(c,NativeAlarmActionReceiver.class).setAction(action).setData(Uri.parse("firerota://"+action+"/"+id)).putExtra("nativeId",id);return PendingIntent.getBroadcast(c,code(id),intent,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);}
    static void notifyFired(Context c,JSONObject alarm){ensureChannel(c,alarm);String id=alarm.optString("nativeId");Intent screen=new Intent(c,NativeAlarmActivity.class).putExtra("nativeId",id).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP);PendingIntent full=PendingIntent.getActivity(c,code(id),screen,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);Notification.Builder b=Build.VERSION.SDK_INT>=26?new Notification.Builder(c,channelId(alarm)):new Notification.Builder(c);if(Build.VERSION.SDK_INT<26){Uri sound=Uri.parse("android.resource://"+c.getPackageName()+"/"+soundResource(alarm));b.setSound(sound,new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());if(alarm.optBoolean("vibration",true))b.setVibrate(new long[]{0,500,250,500});}b.setSmallIcon(android.R.drawable.ic_lock_idle_alarm).setContentTitle(alarm.optString("label","消防輪值鬧鐘")).setContentText(alarm.optString("workType","當值提醒")).setCategory(Notification.CATEGORY_ALARM).setPriority(Notification.PRIORITY_MAX).setOngoing(true).setContentIntent(full).addAction(new Notification.Action.Builder(null,"停止",action(c,id,"STOP")).build());if(!alarm.optBoolean("snoozedOnce"))b.addAction(new Notification.Action.Builder(null,"5 分鐘後再響",action(c,id,"SNOOZE")).build());if(fullScreenAllowed(c))b.setFullScreenIntent(full,true);((NotificationManager)c.getSystemService(Context.NOTIFICATION_SERVICE)).notify(code(id),b.build());}
}
