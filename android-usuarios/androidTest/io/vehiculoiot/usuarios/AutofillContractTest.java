package io.vehiculoiot.usuarios;

import android.os.ParcelFileDescriptor;
import android.os.SystemClock;
import android.view.autofill.AutofillManager;
import android.widget.EditText;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.uiautomator.*;
import java.io.FileInputStream;
import java.io.ByteArrayOutputStream;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class AutofillContractTest {
    private String shell(String command)throws Exception {
        try(ParcelFileDescriptor descriptor=InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand(command);
            FileInputStream input=new FileInputStream(descriptor.getFileDescriptor());ByteArrayOutputStream out=new ByteArrayOutputStream()) {
            byte[] bytes=new byte[1024];int count;while((count=input.read(bytes))!=-1)out.write(bytes,0,count);
            return out.toString("UTF-8").trim();
        }
    }
    @Test public void authenticatedSelectionFromEmailFillsBothNativeFields()throws Exception { select(false,false,false); }
    @Test public void authenticatedSelectionFromPasswordFillsBothNativeFields()throws Exception { select(true,false,false); }
    @Test public void appButtonRequestsTheSelectedAutofillService()throws Exception { select(false,true,false); }
    @Test public void cancellingProviderAuthenticationLeavesFieldsEmpty()throws Exception { select(false,false,true); }
    private void select(boolean fromPassword,boolean fromButton,boolean cancel)throws Exception {
        String original=shell("settings get secure autofill_service");
        String service=InstrumentationRegistry.getInstrumentation().getContext().getPackageName()+"/io.vehiculoiot.usuarios.ContractAutofillService";
        shell("settings put secure autofill_service "+service);
        UiDevice device=UiDevice.getInstance(InstrumentationRegistry.getInstrumentation());
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(MainActivity.class)) {
            scenario.onActivity(activity -> {
                if(fromButton) { activity.findViewById(R.id.login_saved_password).performClick();return; }
                EditText field=activity.findViewById(fromPassword?R.id.login_password:R.id.login_email);
                field.requestFocus();activity.getSystemService(AutofillManager.class).requestAutofill(field);
            });
            UiObject2 choice=device.wait(Until.findObject(By.text("QA autofill: seleccionar acceso")),20000);
            assertNotNull("No apareció la selección del servicio Android",choice);choice.click();
            UiObject2 authenticate=device.wait(Until.findObject(By.text("QA: completar ambos campos")),15000);
            assertNotNull("No se abrió la autenticación del proveedor",authenticate);
            if(cancel)device.pressBack();else authenticate.click();
            device.waitForIdle();SystemClock.sleep(750);
            scenario.onActivity(activity -> {
                assertEquals(cancel?"":"autofill@example.test",((EditText)activity.findViewById(R.id.login_email)).getText().toString());
                assertEquals(cancel?"":"autofill-test-only",((EditText)activity.findViewById(R.id.login_password)).getText().toString());
            });
        } finally {
            if(original.isEmpty() || original.equals("null"))shell("settings delete secure autofill_service");
            else shell("settings put secure autofill_service "+original);
        }
    }
}
