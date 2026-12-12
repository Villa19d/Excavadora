package io.vehiculoiot.usuarios;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONArray;

/** Acceso recordado solo en este dispositivo, cifrado con una clave de Android Keystore. */
final class RememberedLogin {
    private static final String ALIAS="mando_remembered_login";
    private static final String VALUE="encrypted_credentials";
    interface Keys { SecretKey get() throws Exception; }
    static final class Entry {
        final String username,password;
        Entry(String username,String password) { this.username=username;this.password=password; }
    }
    private final SharedPreferences preferences;
    private final Keys keys;
    RememberedLogin(Context context) {
        this(context.getSharedPreferences("remembered_access",Context.MODE_PRIVATE),RememberedLogin::deviceKey);
    }
    RememberedLogin(SharedPreferences preferences,Keys keys) { this.preferences=preferences;this.keys=keys; }
    Entry read() {
        String stored=preferences.getString(VALUE,null);
        if(stored==null)return null;
        try {
            String[] parts=stored.split("\\.");
            if(parts.length!=3 || !parts[0].equals("v1"))throw new IllegalArgumentException();
            byte[] iv=Base64.decode(parts[1],Base64.NO_WRAP);
            if(iv.length!=12)throw new IllegalArgumentException();
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE,keys.get(),new GCMParameterSpec(128,iv));
            JSONArray values=new JSONArray(new String(cipher.doFinal(Base64.decode(parts[2],Base64.NO_WRAP)),StandardCharsets.UTF_8));
            if(values.length()!=2)throw new IllegalArgumentException();
            return new Entry(values.getString(0),values.getString(1));
        } catch(Exception unavailable) { clear();return null; }
    }
    boolean save(String username,String password) {
        try {
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,keys.get());
            byte[] encrypted=cipher.doFinal(new JSONArray().put(username).put(password).toString().getBytes(StandardCharsets.UTF_8));
            return preferences.edit().putString(VALUE,"v1."+Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP)+"."+Base64.encodeToString(encrypted,Base64.NO_WRAP)).commit();
        } catch(Exception unavailable) { clear();return false; }
    }
    void clear() { preferences.edit().remove(VALUE).commit(); }
    private static SecretKey deviceKey() throws Exception {
        KeyStore store=KeyStore.getInstance("AndroidKeyStore");store.load(null);
        if(store.containsAlias(ALIAS))return (SecretKey)store.getKey(ALIAS,null);
        KeyGenerator generator=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return generator.generateKey();
    }
}
