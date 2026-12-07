package hk.fire.rota.dev;
import android.app.Activity;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import org.json.JSONObject;

public final class NativeAlarmActivity extends Activity {
    private MediaPlayer player;
    @Override protected void onCreate(Bundle state){super.onCreate(state);String id=getIntent().getStringExtra("nativeId");JSONObject alarm=id==null?null:NativeAlarmStore.find(this,id);if(alarm==null){finish();return;}
        if(android.os.Build.VERSION.SDK_INT>=27){setShowWhenLocked(true);setTurnScreenOn(true);}getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        LinearLayout layout=new LinearLayout(this);layout.setOrientation(LinearLayout.VERTICAL);layout.setGravity(Gravity.CENTER);layout.setPadding(32,32,32,32);layout.setBackgroundColor(0xff171c25);
        TextView title=new TextView(this);title.setText(alarm.optString("label","消防輪值鬧鐘"));title.setTextColor(-1);title.setTextSize(30);title.setGravity(Gravity.CENTER);layout.addView(title);
        TextView reason=new TextView(this);reason.setText(alarm.optString("workType","當值提醒")+" · "+alarm.optString("scheduleDate",""));reason.setTextColor(-1);reason.setTextSize(19);reason.setGravity(Gravity.CENTER);layout.addView(reason);
        if(!alarm.optBoolean("snoozedOnce")){Button snooze=new Button(this);snooze.setText("5 分鐘後再響");snooze.setOnClickListener(v->{NativeAlarmScheduler.snooze(this,id);finish();});layout.addView(snooze);}
        Button stop=new Button(this);stop.setText("停止");stop.setOnClickListener(v->{NativeAlarmScheduler.stop(this,id);finish();});layout.addView(stop);setContentView(layout);
        try{String sound=alarm.optString("soundKey","default");int resource="chime".equals(sound)?R.raw.chime_alarm:"pulse".equals(sound)?R.raw.pulse_alarm:R.raw.default_alarm;player=new MediaPlayer();player.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());player.setDataSource(this,Uri.parse("android.resource://"+getPackageName()+"/"+resource));player.setLooping(true);player.prepare();player.start();}catch(Exception e){NativeAlarmStore.event(this,"scheduling-error",alarm,"音效播放失敗："+e);}
    }
    @Override protected void onDestroy(){if(player!=null){player.stop();player.release();}super.onDestroy();}
}
