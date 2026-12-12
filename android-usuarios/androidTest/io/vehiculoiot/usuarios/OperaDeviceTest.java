package io.vehiculoiot.usuarios;

import android.os.SystemClock;
import android.util.Log;
import android.view.autofill.AutofillManager;
import android.widget.EditText;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.File;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

/** Pruebas supervisadas en emulador con Opera real y una cuenta ficticia, sin iniciar sesión en la API. */
@RunWith(AndroidJUnit4.class)
public class OperaDeviceTest {
    private static final String EMAIL="opera-native-qa@example.test";
    private static final String PASSWORD="Opera-QA-only-2026";

    @Test public void saveOperaFixture() {
        File complete=new File(InstrumentationRegistry.getInstrumentation().getTargetContext().getExternalFilesDir(null),"opera-save-complete");
        complete.delete();
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(MainActivity.class)) {
            scenario.onActivity(activity -> {
                EditText mail=activity.findViewById(R.id.login_email);
                mail.requestFocus();activity.getSystemService(AutofillManager.class).requestAutofill(mail);
            });
            SystemClock.sleep(2500);
            scenario.onActivity(activity -> {
                ((EditText)activity.findViewById(R.id.login_email)).setText(EMAIL);
                ((EditText)activity.findViewById(R.id.login_password)).setText(PASSWORD);
                activity.getSystemService(AutofillManager.class).commit();
            });
            Log.i("OperaDeviceTest","OPERA_QA_SAVE_READY");
            long until=SystemClock.uptimeMillis()+150000;
            while(!complete.exists() && SystemClock.uptimeMillis()<until) SystemClock.sleep(250);
            assertTrue("No se confirmó el guardado de la credencial ficticia en Opera",complete.exists());
            complete.delete();
        }
    }

    @Test public void selectOperaFixtureThroughTheAppButton() {
        AtomicBoolean filled=new AtomicBoolean();
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(MainActivity.class)) {
            scenario.onActivity(activity -> activity.findViewById(R.id.login_saved_password).performClick());
            Log.i("OperaDeviceTest","OPERA_QA_SELECT_READY");
            long until=SystemClock.uptimeMillis()+150000;
            while(!filled.get() && SystemClock.uptimeMillis()<until) {
                scenario.onActivity(activity -> filled.set(
                        EMAIL.contentEquals(((EditText)activity.findViewById(R.id.login_email)).getText())
                        && PASSWORD.contentEquals(((EditText)activity.findViewById(R.id.login_password)).getText())));
                SystemClock.sleep(250);
            }
            assertTrue("Opera no colocó ambos valores en los campos del formulario",filled.get());
            Log.i("OperaDeviceTest","OPERA_QA_FIELDS_FILLED");
        }
    }
}
