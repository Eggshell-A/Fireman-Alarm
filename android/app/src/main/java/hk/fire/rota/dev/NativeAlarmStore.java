package hk.fire.rota.dev;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

final class NativeAlarmStore {
    private static final String PREFS = "native-alarm-execution";
    private NativeAlarmStore() {}
    static SharedPreferences prefs(Context context) { return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }
    static synchronized List<JSONObject> plan(Context context) {
        List<JSONObject> out = new ArrayList<>();
        try { JSONArray data = new JSONArray(prefs(context).getString("plan", "[]"));for(int i=0;i<data.length();i++)out.add(data.getJSONObject(i)); } catch(Exception ignored) {}
        return out;
    }
    static synchronized void save(Context context,List<JSONObject> plan) {
        JSONArray data = new JSONArray();for(JSONObject item:plan)data.put(item);prefs(context).edit().putString("plan",data.toString()).commit();
    }
    static JSONObject find(Context context,String id) { for(JSONObject item:plan(context))if(id.equals(item.optString("nativeId")))return item;return null; }
    static synchronized void upsert(Context context,JSONObject alarm) { List<JSONObject> entries=plan(context);entries.removeIf(x->x.optString("nativeId").equals(alarm.optString("nativeId")));entries.add(alarm);save(context,entries); }
    static synchronized void remove(Context context,String id) { List<JSONObject> entries=plan(context);entries.removeIf(x->x.optString("nativeId").equals(id));save(context,entries); }
    static synchronized void event(Context context,String kind,JSONObject alarm,String detail) {
        try { JSONArray entries=new JSONArray(prefs(context).getString("events","[]"));JSONObject e=new JSONObject();e.put("eventId",UUID.randomUUID().toString());e.put("occurrenceId",alarm.optString("occurrenceId"));e.put("kind",kind);e.put("at",System.currentTimeMillis());e.put("platform","android");e.put("test",alarm.optBoolean("test",false));e.put("detail",detail);e.put("occurrenceSnapshot",alarm.optJSONObject("occurrenceSnapshot"));entries.put(e);prefs(context).edit().putString("events",entries.toString()).commit(); } catch(Exception ignored) {}
    }
    static JSONArray events(Context context) { try{return new JSONArray(prefs(context).getString("events","[]"));}catch(Exception e){return new JSONArray();} }
    static synchronized void acknowledge(Context context,JSONArray ids){JSONArray keep=new JSONArray(),events=events(context);for(int i=0;i<events.length();i++){JSONObject event=events.optJSONObject(i);if(event==null)continue;boolean found=false;for(int j=0;j<ids.length();j++)if(event.optString("eventId").equals(ids.optString(j)))found=true;if(!found)keep.put(event);}prefs(context).edit().putString("events",keep.toString()).commit();}
}
