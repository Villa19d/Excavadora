package io.vehiculoiot.usuarios;

import androidx.activity.ComponentActivity;
import android.animation.ObjectAnimator;
import android.animation.PropertyValuesHolder;
import android.animation.StateListAnimator;
import android.Manifest;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.os.Build;
import android.os.SystemClock;
import android.os.CancellationSignal;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.PasswordCredential;
import android.view.autofill.AutofillManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.widget.ImageView;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowInsets;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.FrameLayout;
import org.java_websocket.client.WebSocketClient;
import org.java_websocket.handshake.ServerHandshake;
import org.java_websocket.drafts.Draft_6455;
import org.java_websocket.protocols.Protocol;
import org.json.JSONArray;
import org.json.JSONObject;
import javax.net.ssl.HttpsURLConnection;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;

public final class MainActivity extends ComponentActivity {
    private static final String API = "https://cape-landside-tidy.ngrok-free.dev";
    private static final String ORIGIN = "https://vehiculo-iot.vercel.app";
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService network = Executors.newSingleThreadExecutor();
    private final HashMap<Integer, Runnable> deadlines = new HashMap<>();
    private final Runnable heartbeat = new Runnable() {
        @Override public void run() {
            if (!armed || !connected || (activePointer == -1 && assistCode == 0
                    && android.os.SystemClock.uptimeMillis() >= pulseUntil)) return;
            send("latido", new JSONObject(), false);
            main.postDelayed(this, 300);
        }
    };
    private String token = "";
    private int vehicle;
    private int screenVersion;
    private int nextId;
    private int intention;
    private int lastCommandId;
    private int activePointer = -1;
    private Button activeButton;
    private long pulseUntil;
    private boolean armed, connected;
    private WebSocketClient socket;
    private LinearLayout content;
    private TextView status;
    private Button arm;
    private final HashMap<String, Button> modeButtons = new HashMap<>();
    private final java.util.ArrayList<Button> quickButtons = new java.util.ArrayList<>();
    private final HashMap<Integer, Runnable> accepted = new HashMap<>();
    private final java.util.ArrayList<Runnable> stickResets = new java.util.ArrayList<>();
    private final java.util.ArrayList<java.util.function.IntConsumer> stickDisplays = new java.util.ArrayList<>();
    private Runnable stickExpiry;
    private CancellationSignal savedPasswordRequest;
    private SavedPasswords.Picker savedPasswordPicker = SavedPasswords::choose;
    private boolean autofillPending;
    private String inputMode = "manual", pendingMode;
    private int pendingScreen, assistCode, voiceRun;
    private boolean voiceBusy, resumed, permissionReady;
    private GestureCamera camera;
    private TiltInput tilt;
    private NativeVoice voice;
    private FrameLayout cameraView;
    private LinearLayout cameraCard;
    private LinearLayout tiltTools;
    private TextView inputHint;
    private JSONArray lastVoiceCodes = new JSONArray();
    private final java.util.ArrayList<Runnable> voiceTimers = new java.util.ArrayList<>();

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        login();
    }

    private GradientDrawable surface(int color, int border, int radius) {
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(color);
        shape.setCornerRadius(dp(radius));
        if (border != 0) shape.setStroke(dp(1), border);
        return shape;
    }

    private TextView label(String value, int size, int color) {
        TextView text = new TextView(this);
        text.setText(value);
        text.setTextSize(size);
        text.setTextColor(color);
        text.setTypeface(Typeface.create("sans-serif", Typeface.NORMAL));
        return text;
    }

    private void page(String title) {
        cancelSavedPasswordRequest();
        screenVersion++;
        autofillPending=false;
        arm = null;
        modeButtons.clear(); quickButtons.clear();
        showRequestedMovement(0,0);
        stickResets.clear();
        stickDisplays.clear();
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.rgb(243,241,233));
        root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override public WindowInsets onApplyWindowInsets(View view, WindowInsets insets) {
                view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                        insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
                return insets;
            }
        });
        LinearLayout header = new LinearLayout(this);
        header.setGravity(16);
        header.setPadding(dp(12), dp(8), dp(12), dp(8));
        header.setBackgroundColor(Color.rgb(22,44,37));
        ImageView icon = new ImageView(this);
        icon.setImageResource(R.drawable.mando);
        icon.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        header.addView(icon, new LinearLayout.LayoutParams(dp(32),dp(32)));
        TextView brand = label("  Excavadora IoT",17,Color.WHITE);
        brand.setTypeface(Typeface.create("sans-serif-medium",Typeface.NORMAL));
        header.addView(brand,new LinearLayout.LayoutParams(0,-2,1));
        if(vehicle>0) {
            Button stop = new Button(this);
            stop.setText("DETENER");
            stop.setTextColor(Color.WHITE);
            stop.setTextSize(14);
            stop.setTypeface(Typeface.create("sans-serif-medium",Typeface.NORMAL));
            stop.setGravity(17);
            stop.setPadding(dp(14),dp(9),dp(14),dp(9));
            stop.setBackground(surface(Color.rgb(139,51,42),Color.rgb(170,87,72),8));
            stop.setBackgroundTintList(null);
            animatePress(stop);
            stop.setContentDescription("DETENER y desarmar el mando");
            stop.setOnClickListener(v -> {
                if (armed) command(0,0,false);
                disconnect();
                status.setText("Mando desarmado. Sin confirmación física de detención.");
            });
            header.addView(stop,-2,dp(52));
        }
        root.addView(header,-1,-2);
        ScrollView scroll=new ScrollView(this);
        scroll.setFillViewport(true);
        content=new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(dp(10),dp(10),dp(10),dp(10));
        scroll.addView(content);
        root.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
        TextView heading=text(title,22);
        heading.setTypeface(Typeface.create("sans-serif-medium",Typeface.NORMAL));
        status=text("",13);
        status.setTextColor(Color.rgb(88,103,91));
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        TextView footer=label("José Efren Quintanilla Morales · ITP",10,Color.rgb(88,103,91));
        footer.setGravity(17);footer.setPadding(0,dp(6),0,dp(6));
        root.addView(footer,-1,-2);
        setContentView(root);
    }

    private LinearLayout card(String title) {
        LinearLayout box=new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(10),dp(9),dp(10),dp(9));
        box.setBackground(surface(Color.rgb(255,253,246),Color.rgb(217,216,204),12));
        LinearLayout.LayoutParams params=new LinearLayout.LayoutParams(-1,-2);
        params.setMargins(0,dp(6),0,dp(6));
        content.addView(box,params);
        TextView heading=label(title,14,Color.rgb(31,49,40));
        heading.setTypeface(Typeface.create("sans-serif-medium",Typeface.NORMAL));
        box.addView(heading,-1,-2);
        return box;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private TextView text(String value, int size) {
        TextView view = new TextView(this);
        view.setTextColor(Color.rgb(31, 49, 40));
        view.setTypeface(Typeface.create("sans-serif", Typeface.NORMAL));
        view.setTextSize(size);
        view.setText(value);
        view.setPadding(0, dp(8), 0, dp(8));
        content.addView(view);
        return view;
    }

    private Button button(String label, Runnable action) {
        return button(content, label, action);
    }

    private void animatePress(Button button) {
        ObjectAnimator pressed=ObjectAnimator.ofPropertyValuesHolder(button,
                PropertyValuesHolder.ofFloat(View.SCALE_X,0.97f),PropertyValuesHolder.ofFloat(View.SCALE_Y,0.97f));
        pressed.setDuration(80);
        ObjectAnimator released=ObjectAnimator.ofPropertyValuesHolder(button,
                PropertyValuesHolder.ofFloat(View.SCALE_X,1f),PropertyValuesHolder.ofFloat(View.SCALE_Y,1f));
        released.setDuration(140);
        pressed.setInterpolator(new android.view.animation.DecelerateInterpolator());
        released.setInterpolator(new android.view.animation.DecelerateInterpolator());
        StateListAnimator states=new StateListAnimator();
        states.addState(new int[]{android.R.attr.state_enabled,android.R.attr.state_pressed},pressed);
        states.addState(new int[0],released);
        button.setStateListAnimator(states);
    }

    private Button button(LinearLayout parent, String label, Runnable action) {
        Button button = new Button(this);
        button.setText(label);
        button.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        button.setTextSize(14);
        button.setTextColor(Color.rgb(31,49,40));
        GradientDrawable surface = new GradientDrawable();
        surface.setColor(Color.WHITE);
        surface.setStroke(dp(1),Color.rgb(191,198,184));
        surface.setCornerRadius(dp(8));
        button.setBackground(surface);
        button.setPadding(dp(8), dp(10), dp(8), dp(10));
        button.setBackgroundTintList(null);
        button.setAllCaps(false);
        button.setMinHeight(dp(44));
        button.setMinimumHeight(dp(44));
        animatePress(button);
        LinearLayout.LayoutParams layout = parent == content
                ? new LinearLayout.LayoutParams(-1, -2)
                : new LinearLayout.LayoutParams(0, -2, 1);
        layout.setMargins(dp(4), dp(5), dp(4), dp(5));
        parent.addView(button, layout);
        if (action != null) button.setOnClickListener(view -> action.run());
        return button;
    }

    private interface Result { void accept(String body) throws Exception; }

    private void request(String method, String path, JSONObject body, Result done, Runnable failed) {
        final String credential = token;
        final int version = screenVersion;
        network.execute(() -> {
            try {
                String response = http(method, path, body, credential);
                main.post(() -> {
                    if (version != screenVersion) return;
                    try { done.accept(response); }
                    catch (Exception error) { showError(error, failed); }
                });
            } catch (Exception error) {
                main.post(() -> { if (version == screenVersion) showError(error, failed); });
            }
        });
    }

    private void showError(Exception error, Runnable failed) {
        if (failed != null) failed.run();
        status.setText(error.getMessage());
    }

    private String http(String method, String path, JSONObject body, String credential) throws Exception {
        HttpsURLConnection connection = (HttpsURLConnection) new URL(API + path).openConnection();
        connection.setConnectTimeout(6000);
        connection.setReadTimeout(path.equals("/ia/plan") ? 20000 : 6000);
        connection.setInstanceFollowRedirects(false);
        connection.setRequestMethod(method);
        connection.setRequestProperty("ngrok-skip-browser-warning", "1");
        if (!credential.isEmpty()) connection.setRequestProperty("Authorization", "Bearer " + credential);
        try {
            if (body != null) {
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "application/json");
                try (java.io.OutputStream out = connection.getOutputStream()) {
                    out.write(body.toString().getBytes(StandardCharsets.UTF_8));
                }
            }
            int code = connection.getResponseCode();
            if (code >= 200 && code < 300) {
                try (InputStream input = connection.getInputStream()) {
                    ByteArrayOutputStream buffer = new ByteArrayOutputStream();
                    byte[] bytes = new byte[4096];
                    for (int count; (count = input.read(bytes)) != -1;) buffer.write(bytes, 0, count);
                    return buffer.toString("UTF-8");
                }
            }
            if (code == 401 || code == 403) throw new IllegalStateException("Acceso rechazado (" + code + ").");
            throw new IllegalStateException("La API respondió con HTTP " + code + ".");
        } finally { connection.disconnect(); }
    }

    private JSONObject data(Object... pairs) {
        JSONObject result = new JSONObject();
        try {
            for (int i = 0; i < pairs.length; i += 2) result.put((String) pairs[i], pairs[i + 1]);
        } catch (org.json.JSONException error) { throw new IllegalArgumentException(error); }
        return result;
    }

    private void login() {
        token = "";
        vehicle = 0;
        page("Mando IoT");
        // Inflar el formulario completo asigna IDs, tipos y pistas antes de adjuntarlo.
        getLayoutInflater().inflate(R.layout.login_fields,content,true);
        EditText mail=findViewById(R.id.login_email),password=findViewById(R.id.login_password);
        RememberedLogin remembered=new RememberedLogin(this);
        RememberedLogin.Entry entry=remembered.read();
        android.widget.CheckBox remember=findViewById(R.id.login_remember);
        if(entry!=null) { mail.setText(entry.username);password.setText(entry.password);remember.setChecked(true); }
        remember.setOnCheckedChangeListener((view,checked) -> { if(!checked)remembered.clear(); });
        final int loginVersion=screenVersion;
        Button saved=button("Usar contraseña guardada",null);
        saved.setId(R.id.login_saved_password);
        saved.setOnClickListener(view -> chooseSavedPassword(mail,password,saved));

        android.text.TextWatcher filled=new android.text.TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s,int start,int count,int after) { }
            @Override public void onTextChanged(CharSequence s,int start,int before,int count) { }
            @Override public void afterTextChanged(android.text.Editable value) {
                if (autofillPending && loginVersion==screenVersion && mail.length()>0 && password.length()>0) {
                    autofillPending=false;
                    status.setText("Acceso colocado. Pulsa Iniciar sesión.");
                }
            }
        };
        mail.addTextChangedListener(filled);password.addTextChangedListener(filled);
        Button enter = button("Iniciar sesión", null);
        enter.setOnClickListener(view -> {
            cancelSavedPasswordRequest();
            saved.setEnabled(true);
            String email = mail.getText().toString().trim();
            String secret = password.getText().toString();
            if (email.isEmpty() || secret.isEmpty()) {
                status.setText("Escribe tu correo y contraseña.");
                return;
            }
            enter.setEnabled(false);
            status.setText("Iniciando sesión…");
            request("POST", "/comercial/acceso", data("correo", email, "clave", secret), body -> {
                JSONObject session = new JSONObject(body);
                if (!"usuario".equals(session.optString("rol"))) {
                    throw new IllegalStateException("Usa una cuenta de usuario con vehículos asignados.");
                }
                token = session.getString("token");
                boolean stored=true;
                if(remember.isChecked())stored=remembered.save(email,secret);
                else remembered.clear();
                if (Build.VERSION.SDK_INT >= 26) {
                    AutofillManager autofill = getSystemService(AutofillManager.class);
                    if (autofill != null) autofill.commit();
                }
                vehicles();
                if(!stored)status.setText("Sesión iniciada. No se pudo guardar el acceso en este dispositivo.");
            }, () -> enter.setEnabled(true));
        });
    }

    private void fillSavedPassword(GetCredentialResponse response,EditText mail,EditText password) {
        if (isFinishing() || isDestroyed() || findViewById(R.id.login_email) != mail || findViewById(R.id.login_password) != password) return;
        if (!(response.getCredential() instanceof PasswordCredential)) {
            status.setText("Selecciona una contraseña guardada para esta cuenta."); return;
        }
        cancelSavedPasswordRequest();
        View saved=findViewById(R.id.login_saved_password);
        if (saved != null) saved.setEnabled(true);
        PasswordCredential credential=(PasswordCredential)response.getCredential();
        mail.setText(credential.getId());
        password.setText(credential.getPassword());
        password.setSelection(password.length());
        status.setText("Acceso guardado colocado. Pulsa Iniciar sesión.");
    }

    private void chooseSavedPassword(EditText mail,EditText password,Button saved) {
        cancelSavedPasswordRequest();
        int formVersion=screenVersion;
        if (SavedPasswords.requestAutofill(this,mail,() -> {
            if (formVersion != screenVersion) return;
            autofillPending=true;
            status.setText("Selecciona tu acceso en tu gestor de contraseñas.");
        })) return;
        CancellationSignal selection=new CancellationSignal();
        savedPasswordRequest=selection;
        int version=screenVersion;
        saved.setEnabled(false);
        status.setText("Selecciona tu contraseña guardada…");
        savedPasswordPicker.choose(this,selection,new SavedPasswords.Callback() {
            private boolean current() { return savedPasswordRequest==selection && !selection.isCanceled() && version==screenVersion && !isFinishing() && !isDestroyed(); }
            @Override public void selected(GetCredentialResponse response) {
                runOnUiThread(() -> {
                    if (!current()) return;
                    savedPasswordRequest=null; saved.setEnabled(true);
                    fillSavedPassword(response,mail,password);
                });
            }
            @Override public void failed(String message) {
                runOnUiThread(() -> {
                    if (!current()) return;
                    savedPasswordRequest=null; saved.setEnabled(true); status.setText(message);
                });
            }
        });
    }

    private void cancelSavedPasswordRequest() {
        CancellationSignal previous=savedPasswordRequest;
        savedPasswordRequest=null;
        if (previous != null) previous.cancel();
    }

    private void vehicles() {
        vehicle = 0;
        page("Mis vehículos");
        button("Cerrar sesión", () -> {
            request("DELETE", "/comercial/sesion", null, body -> {}, null);
            login();
        });
        button("Actualizar", this::vehicles);
        status.setText("Consultando unidades asignadas…");
        request("GET", "/comercial/mis-vehiculos", null, body -> {
            JSONArray units = new JSONArray(body);
            status.setText(units.length() == 0 ? "No tienes vehículos asignados." : "Elige una unidad.");
            for (int i = 0; i < units.length(); i++) {
                JSONObject unit = units.getJSONObject(i);
                int id = unit.getInt("id_vehiculo");
                if (id <= 0) continue;
                String name = unit.optString("nombre", "Vehículo " + id);
                button(name + " · " + unit.optString("modelo"), () -> controls(id, name));
            }
        }, null);
    }

    private void controls(int id, String name) {
        vehicle = id;
        page(name);
        LinearLayout toolbar=card("Modo de control");
        LinearLayout tools=new LinearLayout(this);
        toolbar.addView(tools,-1,-2);
        button(tools,"Mis vehículos",() -> {disconnect();vehicles();});
        arm=button(tools,"Manual · Joysticks",() -> startMode("manual"));
        modeButtons.put("manual",arm);
        arm.setBackground(surface(Color.rgb(238,242,232),Color.rgb(203,214,198),8));
        TextView hint=label("Mantén el joystick para mover. Suelta para solicitar la detención.",12,Color.rgb(88,103,91));
        toolbar.addView(hint,-1,-2);
        LinearLayout assist = new LinearLayout(this);
        toolbar.addView(assist,-1,-2);
        modeButtons.put("camera",button(assist,"Cámara",() -> startMode("camera")));
        modeButtons.put("voice",button(assist,"Kiwi · Voz",() -> startMode("voice")));
        modeButtons.put("tilt",button(assist,"Giroscopio",() -> startMode("tilt")));
        inputHint=label("Elige un modo para activar el mando.",13,Color.rgb(88,103,91));
        toolbar.addView(inputHint,-1,-2);
        tiltTools = new LinearLayout(this);
        toolbar.addView(tiltTools,-1,-2);
        button(tiltTools,"Calibrar",() -> { if (tilt != null) { assistMovement(0); tilt.calibrate(); } });
        button(tiltTools,"Vehículo",() -> { if (tilt != null) { assistMovement(0); tilt.target(false); } });
        button(tiltTools,"Pala",() -> { if (tilt != null) { assistMovement(0); tilt.target(true); } });
        tiltTools.setVisibility(View.GONE);
        status.setText("Mando desarmado.");
        text("Palancas · orden solicitada",12);
        LinearLayout sticks=row();
        joystick(sticks,"Vehículo",2,3,10,13);
        joystick(sticks,"Pala",11,12,1,4);
        cameraCard=card("Gestos · cámara");
        cameraView=new FrameLayout(this);
        cameraCard.addView(cameraView,new LinearLayout.LayoutParams(-1,dp(260)));
        TextView help=label("Palma abierta: vehículo. Índice levantado: pala. Centra la mano antes de moverla. Sin mano o con dos manos: detención.",13,Color.rgb(88,103,91));
        cameraCard.addView(help,-1,-2);
        cameraCard.setVisibility(View.GONE);
        LinearLayout functions=card("Funciones · modo Manual");
        LinearLayout row=new LinearLayout(this);functions.addView(row,-1,-2);
        quick(row,"Silencio",5,0);
        quick(row,"Velocidad",6,0);
        quick(row,"Luces",7,0);
        row=new LinearLayout(this);functions.addView(row,-1,-2);
        quick(row,"Encender",9,200);
        quick(row,"Apagar",9,2000);
    }

    private LinearLayout row() {
        LinearLayout row = new LinearLayout(this);
        content.addView(row, -1, -2);
        return row;
    }

    private void joystick(LinearLayout parent, String label, int up, int down, int left, int right) {
        LinearLayout group = new LinearLayout(this);
        group.setOrientation(LinearLayout.VERTICAL);
        LinearLayout.LayoutParams cardLayout=new LinearLayout.LayoutParams(0,-2,1);
        cardLayout.setMargins(dp(3),dp(6),dp(3),dp(6));
        group.setBackground(surface(Color.rgb(255,253,246),Color.rgb(217,216,204),12));
        group.setPadding(dp(5),dp(8),dp(5),dp(8));
        parent.addView(group,cardLayout);
        TextView title = new TextView(this);
        title.setText(label);
        title.setTextColor(Color.rgb(31,49,40));
        title.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        title.setGravity(17);
        group.addView(title, -1, dp(36));
        TextView indication=label("Sin orden de movimiento",11,Color.rgb(88,103,91));
        indication.setGravity(17);
        indication.setId(up==2 ? R.id.vehicle_stick_order : R.id.bucket_stick_order);
        group.addView(new View(this) {
            final Paint paint = new Paint(3);
            float x, y;
            int code;
            int visualCode;
            boolean touching;
            {
                setContentDescription("Palanca de " + label + ". Mantén y arrastra para mover; suelta para detener.");
                setId(up==2 ? R.id.vehicle_stick : R.id.bucket_stick);
                stickResets.add(() -> { touching=false; x=y=0; code=0; invalidate(); });
                stickDisplays.add(requested -> {
                    visualCode=requested==up || requested==down || requested==left || requested==right ? requested : 0;
                    // El dedo conserva su recorrido continuo; los otros modos muestran el eje solicitado.
                    if (!touching || !inputMode.equals("manual") || visualCode==0) {
                        x=visualCode==left ? -1 : visualCode==right ? 1 : 0;
                        y=visualCode==up ? -1 : visualCode==down ? 1 : 0;
                    }
                    String movement=visualCode==0 ? "Sin orden de movimiento"
                            : visualCode==up ? (up==2 ? "Orden: avanza" : "Orden: agarra")
                            : visualCode==down ? (up==2 ? "Orden: retrocede" : "Orden: suelta")
                            : visualCode==left ? "Orden: giro izquierdo" : "Orden: giro derecho";
                    indication.setText(movement);
                    setContentDescription("Palanca de " + label + ". " + movement + ".");
                    invalidate();
                });
            }
            @Override protected void onDraw(Canvas canvas) {
                float cx = getWidth()/2f, cy = getHeight()/2f;
                float radius = Math.min(cx,cy)-dp(12);
                paint.setColor(visualCode==0 ? Color.rgb(180,192,173) : Color.rgb(242,180,65));
                canvas.drawCircle(cx,cy,radius,paint);
                paint.setColor(Color.rgb(232,237,226));
                canvas.drawCircle(cx,cy,radius-dp(2),paint);
                paint.setColor(Color.rgb(220,229,213));
                canvas.drawCircle(cx,cy,radius*.68f,paint);
                paint.setColor(Color.rgb(231,237,223));
                canvas.drawCircle(cx,cy,radius*.49f,paint);
                paint.setColor(Color.rgb(241,244,237));
                canvas.drawCircle(cx,cy,radius*.24f,paint);
                paint.setTextSize(dp(18)); paint.setTextAlign(Paint.Align.CENTER);
                paint.setColor(visualCode==up ? Color.rgb(139,91,11) : Color.rgb(88,103,91));
                canvas.drawText("↑",cx,cy-radius+dp(24),paint);
                paint.setColor(visualCode==down ? Color.rgb(139,91,11) : Color.rgb(88,103,91));
                canvas.drawText("↓",cx,cy+radius-dp(12),paint);
                paint.setColor(visualCode==left ? Color.rgb(139,91,11) : Color.rgb(88,103,91));
                canvas.drawText("←",cx-radius+dp(20),cy+dp(5),paint);
                paint.setColor(visualCode==right ? Color.rgb(139,91,11) : Color.rgb(88,103,91));
                canvas.drawText("→",cx+radius-dp(20),cy+dp(5),paint);
                paint.setColor(Color.rgb(22,44,37));
                canvas.drawCircle(cx+x*radius*.55f,cy+y*radius*.55f,radius*.28f,paint);
                paint.setStyle(Paint.Style.STROKE);
                paint.setStrokeWidth(dp(3));
                paint.setColor(visualCode==0 ? Color.rgb(109,138,107) : Color.rgb(242,180,65));
                canvas.drawCircle(cx+x*radius*.55f,cy+y*radius*.55f,radius*.28f,paint);
                paint.setStyle(Paint.Style.FILL);
            }
            @Override public boolean onTouchEvent(MotionEvent event) {
                int action=event.getActionMasked();
                if (action==MotionEvent.ACTION_DOWN) {
                    if(!armed || !inputMode.equals("manual") || activePointer!=-1) return false;
                    code=0; x=y=0;
                    activePointer=event.getPointerId(0); touching=true;
                    getParent().requestDisallowInterceptTouchEvent(true);
                }
                if(!touching) return false;
                if(action==MotionEvent.ACTION_UP || action==MotionEvent.ACTION_CANCEL || !armed) {
                    touching=false;activePointer=-1;x=y=0;code=0;
                    main.removeCallbacks(heartbeat);
                    if(armed) command(0,0,false);
                    invalidate();return true;
                }
                x=Math.max(-1,Math.min(1,(event.getX()-getWidth()/2f)/(getWidth()*.4f)));
                y=Math.max(-1,Math.min(1,(event.getY()-getHeight()/2f)/(getHeight()*.4f)));
                int next = Math.max(Math.abs(x),Math.abs(y))<.25f ? 0
                        : Math.abs(y)>=Math.abs(x) ? (y<0?up:down) : (x<0?left:right);
                if(code!=next) {code=next;command(code,0,true);}
                invalidate();return true;
            }
        }, new LinearLayout.LayoutParams(-1,dp(176)));
        group.addView(indication,-1,-2);
        TextView legend=label(up==2?"↑ Avanza   ↓ Retrocede\n← → Gira":"↑ Agarra   ↓ Suelta\n← → Gira",11,Color.rgb(88,103,91));
        legend.setGravity(17);legend.setPadding(0,0,0,dp(8));
        group.addView(legend,-1,-2);
    }

    private void held(LinearLayout row, String label, int code) {
        Button button = button(row, label, null);
        button.setOnTouchListener((view, event) -> {
            int action = event.getActionMasked();
            int pointer = event.getPointerId(event.getActionIndex());
            if (action == MotionEvent.ACTION_DOWN && armed && activePointer == -1) {
                activePointer = pointer;
                activeButton = button;
                button.setPressed(true);
                command(code, 0, true);
            } else if (action == MotionEvent.ACTION_CANCEL ||
                    ((action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_POINTER_UP)
                    && pointer == activePointer && button.isPressed())) {
                if (activeButton == button) {
                    activePointer = -1;
                    activeButton = null;
                    button.setPressed(false);
                    if (armed) command(0, 0, false);
                }
            }
            return true;
        });
    }

    private void quick(LinearLayout row, String label, int code, int pulse) {
        Button action=button(row, label, () -> { if (armed && inputMode.equals("manual") && activePointer == -1) command(code, pulse, false); });
        action.setEnabled(false);
        quickButtons.add(action);
    }

    private void activate() {
        if (socket != null) return;
        arm.setEnabled(false);
        status.setText("Conectando…");
        String encoded = Base64.encodeToString(token.getBytes(StandardCharsets.UTF_8),
                Base64.URL_SAFE | Base64.NO_PADDING | Base64.NO_WRAP);
        Draft_6455 draft = new Draft_6455(Collections.emptyList(), Arrays.asList(new Protocol("iot-control"), new Protocol("token." + encoded)));
        WebSocketClient client = new WebSocketClient(URI.create(API.replace("https:", "wss:")
                + "/ws/vehiculos/" + vehicle), draft) {
            @Override public void onOpen(ServerHandshake handshake) {
                main.post(() -> {
                    if (socket != this) return;
                    connected = true;
                    armed = true;
                    arm.setEnabled(true);
                    tiltTools.setVisibility(inputMode.equals("tilt") ? View.VISIBLE : View.GONE);
                    for (java.util.Map.Entry<String,Button> mode : modeButtons.entrySet()) {
                        mode.getValue().setBackground(surface(mode.getKey().equals(inputMode) ? Color.rgb(242,180,65) : Color.WHITE,Color.rgb(203,214,198),8));
                    }
                    for (Button action : quickButtons) action.setEnabled(inputMode.equals("manual"));
                    status.setText("Mando activo.");
                    startInput();
                });
            }
            @Override public void onMessage(String message) {
                main.post(() -> { if (socket == this) received(message); });
            }
            @Override public void onClose(int code, String reason, boolean remote) {
                main.post(() -> { if (socket == this) fail("Conexión cerrada. Reactiva el mando."); });
            }
            @Override public void onError(Exception error) {
                main.post(() -> { if (socket == this) fail("No se pudo conectar al mando."); });
            }
        };
        client.addHeader("Origin", ORIGIN);
        client.addHeader("ngrok-skip-browser-warning", "1");
        socket = client;
        client.connect();
        main.postDelayed(() -> {
            if (socket == client && !connected) fail("Tiempo de conexión agotado.");
        }, 6000);
    }

    private void received(String raw) {
        try {
            JSONObject reply = new JSONObject(raw);
            if (!"respuesta".equals(reply.optString("tipo"))) return;
            int id = reply.optInt("id");
            Runnable continuation = accepted.remove(id);
            Runnable deadline = deadlines.remove(id);
            if (deadline != null) main.removeCallbacks(deadline);
            if (id != lastCommandId) return;
            if (!reply.optBoolean("ok")) {
                fail(reply.optString("error", "La API rechazó el comando."));
                return;
            }
            JSONObject result = reply.optJSONObject("datos");
            if (result == null || result.optBoolean("cancelado")) {
                showRequestedMovement(0,0);
                if (continuation != null) fail("La API canceló la secuencia. Mando desarmado.");
                return;
            }
            status.setText(result.optBoolean("orden_enviada")
                    ? "Orden enviada. Sin confirmación física del dispositivo."
                    : "Orden recibida sin confirmación del dispositivo.");
            if (continuation != null) {
                if (result.optBoolean("recibida") || result.optBoolean("orden_enviada") || result.optBoolean("salidas_confirmadas")) continuation.run();
                else fail("La API no procesó el movimiento. Mando desarmado.");
            }
        } catch (org.json.JSONException error) { fail("Respuesta del mando inválida."); }
    }

    private void command(int code, int pulse, boolean hold) {
        JSONObject body = data("codigo", code, "intencion", ++intention);
        try {
            if (code == 9) body.put("pulso_ms", pulse);
            if (code == 4 && hold) body.put("mantener", true);
        } catch (org.json.JSONException error) { throw new IllegalStateException(error); }
        main.removeCallbacks(heartbeat);
        send("entrada", body, true);
        pulseUntil = pulse > 0 ? android.os.SystemClock.uptimeMillis() + pulse : 0;
        if ((code != 0 && hold) || pulse > 300) main.postDelayed(heartbeat, 300);
    }

    private int send(String action, JSONObject args, boolean track) {
        if (socket == null || !socket.isOpen()) return 0;
        int id = ++nextId;
        if (track) {
            lastCommandId = id;
            Runnable deadline = () -> {
                deadlines.remove(id);
                if (id == lastCommandId && armed) fail("La API no respondió a la solicitud. Mando desarmado.");
            };
            deadlines.put(id, deadline);
            main.postDelayed(deadline, 4000);
        }
        try { socket.send(data("id", id, "accion", action, "datos", args).toString()); }
        catch (RuntimeException error) { fail("Se perdió el canal de control."); return 0; }
        if (action.equals("entrada")) showRequestedMovement(args.optInt("codigo"),args.optInt("duracion_ms"));
        return id;
    }

    private void showRequestedMovement(int code,int duration) {
        if (stickExpiry != null) { main.removeCallbacks(stickExpiry); stickExpiry=null; }
        for (java.util.function.IntConsumer display : stickDisplays) display.accept(code);
        if (duration > 0 && ControlRules.movement(code)) {
            stickExpiry=() -> {
                stickExpiry=null;
                for (java.util.function.IntConsumer display : stickDisplays) display.accept(0);
            };
            main.postDelayed(stickExpiry,duration);
        }
    }

    private void fail(String reason) {
        disconnect();
        status.setText(reason);
    }

    private void disconnect() {
        armed = false;
        connected = false;
        stopInputs();
        pendingMode = null;
        permissionReady = false;
        showRequestedMovement(0,0);
        for (Runnable reset : stickResets) reset.run();
        if (activeButton != null) activeButton.setPressed(false);
        activeButton = null;
        pulseUntil = 0;
        activePointer = -1;
        main.removeCallbacks(heartbeat);
        for (Runnable deadline : deadlines.values()) main.removeCallbacks(deadline);
        deadlines.clear();
        accepted.clear();
        WebSocketClient previous = socket;
        socket = null;
        if (previous != null) previous.close();
        if (arm != null) {
            arm.setEnabled(true);
            arm.setBackground(surface(Color.rgb(238,242,232),Color.rgb(203,214,198),8));
        }
        for (Button action : quickButtons) action.setEnabled(false);
        for (Button mode : modeButtons.values()) mode.setBackground(surface(Color.WHITE,Color.rgb(203,214,198),8));
    }

    private void startMode(String mode) {
        if (!resumed || vehicle <= 0) return;
        if (armed) command(0,0,false);
        disconnect();
        String permission = mode.equals("camera") ? Manifest.permission.CAMERA : mode.equals("voice") ? Manifest.permission.RECORD_AUDIO : null;
        if (permission != null && checkSelfPermission(permission) != PackageManager.PERMISSION_GRANTED) {
            pendingMode=mode; pendingScreen=screenVersion;
            requestPermissions(new String[] {permission},41); return;
        }
        inputMode=mode;
        activate();
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode,permissions,results);
        if (requestCode != 41 || pendingMode == null) return;
        if (screenVersion != pendingScreen || vehicle <= 0) return;
        if (results.length == 0 || results[0] != PackageManager.PERMISSION_GRANTED) {
            pendingMode=null;
            status.setText("Permiso rechazado. Puedes usar el modo manual."); return;
        }
        permissionReady=true;
        main.post(this::resumePermission);
    }

    private void resumePermission() {
        if (!permissionReady || !resumed || !hasWindowFocus() || pendingScreen != screenVersion) return;
        String mode=pendingMode; pendingMode=null; permissionReady=false;
        if (mode != null) startMode(mode);
    }

    private void startInput() {
        if (!armed || !resumed) return;
        inputHint.setText("Manual · mantén las palancas para mover.");
        if (inputMode.equals("camera")) {
            cameraCard.setVisibility(View.VISIBLE);
            inputHint.setText("Iniciando cámara…");
            camera = new GestureCamera(this,cameraView,new GestureCamera.Listener() {
                @Override public void movement(int code,String hint) { if (armed && inputMode.equals("camera")) { inputHint.setText(hint); assistMovement(code); } }
                @Override public void error(String message) { fail(message); }
            });
            camera.start();
        } else if (inputMode.equals("tilt")) {
            tilt = new TiltInput(this,main,new TiltInput.Listener() {
                @Override public void movement(int code,String hint) { if (armed && inputMode.equals("tilt")) { inputHint.setText(hint); assistMovement(code); } }
                @Override public void error(String message) { fail(message); }
            });
            tilt.start();
        } else if (inputMode.equals("voice")) {
            voice = new NativeVoice(this,main,new NativeVoice.Listener() {
                @Override public void command(String phrase) { voiceCommand(phrase); }
                @Override public void hint(String message) { if (!voiceBusy) inputHint.setText(message); }
                @Override public void error(String message) { fail(message); }
            });
            voice.start();
        }
    }

    private void assistMovement(int code) {
        if (!armed || code == assistCode) return;
        assistCode=code;
        command(code,0,code != 0);
    }

    private void stopInputs() {
        assistCode=0; voiceRun++; voiceBusy=false;
        for (Runnable timer : voiceTimers) main.removeCallbacks(timer);
        voiceTimers.clear();
        if (camera != null) { camera.close(); camera=null; }
        if (tilt != null) { tilt.close(); tilt=null; }
        if (voice != null) { voice.close(); voice=null; }
        if (cameraCard != null) cameraCard.setVisibility(View.GONE);
        if (tiltTools != null) tiltTools.setVisibility(View.GONE);
        if (inputHint != null) inputHint.setText("Mando desarmado.");
    }

    private void voiceCommand(String phrase) {
        if (!armed || !inputMode.equals("voice")) return;
        if (ControlRules.Wake.isStop(phrase)) {
            command(0,0,false); disconnect(); status.setText("Kiwi detenido. Sin confirmación física de detención."); return;
        }
        if (voiceBusy) return;
        if (phrase.length() > 240) { inputHint.setText("La orden es demasiado larga."); return; }
        voiceBusy=true;
        int run=++voiceRun;
        inputHint.setText("Kiwi · interpretando la orden…");
        request("POST","/ia/plan",data("frase",phrase,"codigos_anteriores",lastVoiceCodes),body -> {
            if (!armed || !inputMode.equals("voice") || run != voiceRun) return;
            JSONArray steps=new JSONObject(body).getJSONArray("pasos");
            if (steps.length() < 1 || steps.length() > 8) throw new IllegalArgumentException("La secuencia debe contener entre uno y ocho pasos.");
            int total=0;
            JSONArray codes=new JSONArray();
            for (int i=0;i<steps.length();i++) {
                JSONObject step=steps.getJSONObject(i);
                int code=integer(step,"codigo"), duration=integer(step,"duracion_ms"), pause=integer(step,"pausa_ms");
                ControlRules.validateStep(code,duration,pause); total+=duration+pause; codes.put(code);
            }
            if (total > 30000) throw new IllegalArgumentException("La secuencia supera 30 segundos.");
            lastVoiceCodes=codes;
            voiceStep(steps,0,run);
        },() -> { if (run == voiceRun) voiceBusy=false; });
    }

    private int integer(JSONObject object,String key) throws org.json.JSONException {
        Object value=object.get(key);
        if (!(value instanceof Integer)) throw new IllegalArgumentException("El plan contiene un valor no entero.");
        return (Integer)value;
    }

    private boolean voiceCurrent(int run) { return armed && inputMode.equals("voice") && run == voiceRun; }
    private void voiceLater(Runnable action,int delay,int run) {
        Runnable timer=new Runnable() { @Override public void run() { voiceTimers.remove(this); if (voiceCurrent(run)) action.run(); } };
        voiceTimers.add(timer); main.postDelayed(timer,delay);
    }

    private void voiceStep(JSONArray steps,int index,int run) {
        if (!voiceCurrent(run)) return;
        if (index == steps.length()) { voiceBusy=false; inputHint.setText("Secuencia enviada. Sin confirmación física. Di «Kiwi» y otra orden."); return; }
        try {
            JSONObject step=steps.getJSONObject(index);
            int code=step.getInt("codigo"), duration=step.getInt("duracion_ms"), pause=step.getInt("pausa_ms");
            inputHint.setText("Kiwi · paso " + (index+1) + " de " + steps.length());
            JSONObject order=data("codigo",code,"intencion",++intention,"duracion_ms",duration);
            pulseUntil=SystemClock.uptimeMillis()+duration;
            main.removeCallbacks(heartbeat); main.postDelayed(heartbeat,300);
            int id=send("entrada",order,true);
            if (id != 0) accepted.put(id,() -> {
                if (!voiceCurrent(run)) return;
                pulseUntil=SystemClock.uptimeMillis()+duration;
                voiceLater(() -> {
                    int stop=send("entrada",data("codigo",0,"intencion",++intention),true);
                    main.removeCallbacks(heartbeat); pulseUntil=0;
                    if (stop != 0) accepted.put(stop,() -> voiceLater(() -> voiceStep(steps,index+1,run),pause,run));
                },duration,run);
            });
        } catch (org.json.JSONException error) { fail("El plan de voz es inválido. Mando desarmado."); }
    }

    @Override protected void onResume() { super.onResume(); resumed=true; resumePermission(); }

    @Override protected void onPause() {
        resumed=false;
        if (socket != null) {
            disconnect();
            status.setText("Mando desarmado al salir de pantalla.");
        }
        super.onPause();
    }

    @Override public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (focus) resumePermission();
        if (!focus && armed) fail("Mando desarmado al perder el foco de la pantalla.");
    }

    @Override public void onConfigurationChanged(Configuration configuration) {
        super.onConfigurationChanged(configuration);
        if (socket != null) fail("Cambió la orientación. Reactiva el modo de control.");
    }

    @Override public void onBackPressed() {
        if (vehicle != 0) {
            disconnect();
            vehicles();
        } else super.onBackPressed();
    }

    @Override protected void onDestroy() {
        cancelSavedPasswordRequest();
        disconnect();
        network.shutdownNow();
        super.onDestroy();
    }
}
