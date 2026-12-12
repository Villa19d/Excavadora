package io.vehiculoiot.usuarios;

import android.content.ComponentName;
import android.os.Looper;
import android.view.View;
import android.view.autofill.AutofillManager;
import android.view.autofill.AutofillValue;
import android.widget.Button;
import android.widget.EditText;
import androidx.credentials.CredentialManagerViewHandler;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.Implements;
import org.robolectric.annotation.Implementation;
import org.robolectric.shadows.ShadowAutofillManager;
import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

@RunWith(RobolectricTestRunner.class)
@Config(sdk={26,35,36},shadows=StandardAutofillTest.Manager.class)
public class StandardAutofillTest {
    @Implements(AutofillManager.class)
    public static class Manager extends ShadowAutofillManager {
        static View requested;
        @Implementation protected void requestAutofill(View field) { requested=field; }
    }
    @Before public void providerIsSelected() {
        ShadowAutofillManager manager=shadowOf(RuntimeEnvironment.getApplication().getSystemService(AutofillManager.class));
        manager.setEnabled(true);manager.setAutofillSupported(true);
        manager.setAutofillServiceComponentName(new ComponentName("org.example.passwordmanager","org.example.passwordmanager.AutofillService"));
        Manager.requested=null;
    }
    @Test public void selectedManagerUsesAutofillServiceWithoutCredentialManagerRequests() throws Exception {
        try(ActivityController<MainActivity> controller=Robolectric.buildActivity(MainActivity.class).setup()) {
            MainActivity activity=controller.get();
            java.lang.reflect.Field picker=MainActivity.class.getDeclaredField("savedPasswordPicker");picker.setAccessible(true);
            picker.set(activity,(SavedPasswords.Picker)(a,s,c)->{throw new AssertionError("El gestor debe usar AutofillService");});
            EditText mail=activity.findViewById(R.id.login_email),password=activity.findViewById(R.id.login_password);
            assertNull(CredentialManagerViewHandler.getPendingGetCredentialRequest(mail));
            assertNull(CredentialManagerViewHandler.getPendingGetCredentialRequest(password));
            Button button=activity.findViewById(R.id.login_saved_password);
            assertEquals("Usar contraseña guardada",button.getText().toString());
            button.performClick();shadowOf(Looper.getMainLooper()).idle();
            assertSame(mail,Manager.requested);assertTrue(button.isEnabled());
        }
    }
    @Test public void authenticatedAutofillFillsTheSameFieldsAfterReturningFromProvider() {
        try(ActivityController<MainActivity> controller=Robolectric.buildActivity(MainActivity.class).setup()) {
            MainActivity activity=controller.get();
            EditText mail=activity.findViewById(R.id.login_email),password=activity.findViewById(R.id.login_password);
            android.view.autofill.AutofillId mailId=mail.getAutofillId(),passwordId=password.getAutofillId();
            activity.findViewById(R.id.login_saved_password).performClick();shadowOf(Looper.getMainLooper()).idle();
            controller.pause();controller.resume();
            assertSame(mail,activity.findViewById(R.id.login_email));assertSame(password,activity.findViewById(R.id.login_password));
            assertEquals(mailId,mail.getAutofillId());assertEquals(passwordId,password.getAutofillId());
            mail.autofill(AutofillValue.forText("opera@example.test"));password.autofill(AutofillValue.forText("opera-test-password"));
            assertEquals("opera@example.test",mail.getText().toString());assertEquals("opera-test-password",password.getText().toString());
        }
    }
    @Test public void enablingAutofillAfterOpeningLoginUsesTheSelectedService() {
        ShadowAutofillManager manager=shadowOf(RuntimeEnvironment.getApplication().getSystemService(AutofillManager.class));
        manager.setEnabled(false);manager.setAutofillServiceComponentName(null);
        try(ActivityController<MainActivity> controller=Robolectric.buildActivity(MainActivity.class).setup()) {
            MainActivity activity=controller.get();
            assertNull(CredentialManagerViewHandler.getPendingGetCredentialRequest(activity.findViewById(R.id.login_email)));
            controller.pause();providerIsSelected();controller.resume();
            assertNull(CredentialManagerViewHandler.getPendingGetCredentialRequest(activity.findViewById(R.id.login_email)));
            activity.findViewById(R.id.login_saved_password).performClick();shadowOf(Looper.getMainLooper()).idle();
            assertSame(activity.findViewById(R.id.login_email),Manager.requested);
        }
    }
}
