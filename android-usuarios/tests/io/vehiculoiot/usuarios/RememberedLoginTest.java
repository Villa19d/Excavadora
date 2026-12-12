package io.vehiculoiot.usuarios;

import android.content.Context;
import android.content.SharedPreferences;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=35)
public class RememberedLoginTest {
    private SharedPreferences preferences;
    private SecretKey key;
    private RememberedLogin login;
    @Before public void setup()throws Exception {
        preferences=RuntimeEnvironment.getApplication().getSharedPreferences("remembered-test",Context.MODE_PRIVATE);
        preferences.edit().clear().commit();key=KeyGenerator.getInstance("AES").generateKey();
        login=new RememberedLogin(preferences,()->key);
    }
    @Test public void remembersBothFieldsWithoutStoringPlaintext() {
        assertTrue(login.save("remember@example.test","test-only-password"));
        String stored=preferences.getAll().toString();
        assertFalse(stored.contains("remember@example.test"));assertFalse(stored.contains("test-only-password"));
        RememberedLogin.Entry entry=new RememberedLogin(preferences,()->key).read();
        assertNotNull(entry);assertEquals("remember@example.test",entry.username);assertEquals("test-only-password",entry.password);
    }
    @Test public void forgettingRemovesSavedAccess() {
        assertTrue(login.save("remember@example.test","test-only-password"));login.clear();
        assertNull(login.read());assertTrue(preferences.getAll().isEmpty());
    }
    @Test public void lostKeyClearsUnreadableAccess()throws Exception {
        assertTrue(login.save("remember@example.test","test-only-password"));
        SecretKey other=KeyGenerator.getInstance("AES").generateKey();
        assertNull(new RememberedLogin(preferences,()->other).read());assertTrue(preferences.getAll().isEmpty());
    }
    @Test public void failedEncryptionDoesNotStoreCredentials() {
        assertFalse(new RememberedLogin(preferences,()->{throw new IllegalStateException();}).save("remember@example.test","test-only-password"));
        assertTrue(preferences.getAll().isEmpty());
    }
}
