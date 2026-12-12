package io.vehiculoiot.usuarios;

import android.widget.CheckBox;
import android.widget.EditText;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class RememberedLoginDeviceTest {
    @Test public void keystoreRestoresBothFieldsAndUncheckingForgetsThem() {
        RememberedLogin saved=new RememberedLogin(InstrumentationRegistry.getInstrumentation().getTargetContext());
        saved.clear();
        try {
            assertTrue(saved.save("remember@example.test","test-only-password"));
            try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(MainActivity.class)) {
                scenario.onActivity(activity -> {
                    assertEquals("remember@example.test",((EditText)activity.findViewById(R.id.login_email)).getText().toString());
                    assertEquals("test-only-password",((EditText)activity.findViewById(R.id.login_password)).getText().toString());
                    CheckBox remember=activity.findViewById(R.id.login_remember);assertTrue(remember.isChecked());remember.performClick();
                    assertNull(saved.read());
                });
            }
            try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(MainActivity.class)) {
                scenario.onActivity(activity -> {
                    assertEquals("",((EditText)activity.findViewById(R.id.login_email)).getText().toString());
                    assertEquals("",((EditText)activity.findViewById(R.id.login_password)).getText().toString());
                    assertFalse(((CheckBox)activity.findViewById(R.id.login_remember)).isChecked());
                });
            }
        } finally { saved.clear(); }
    }
}
