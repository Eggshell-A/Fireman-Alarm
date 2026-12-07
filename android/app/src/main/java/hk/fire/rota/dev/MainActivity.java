package hk.fire.rota.dev;

import com.getcapacitor.BridgeActivity;
import android.os.Bundle;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(Bundle state){registerPlugin(NativeAlarmPlugin.class);super.onCreate(state);}
}
