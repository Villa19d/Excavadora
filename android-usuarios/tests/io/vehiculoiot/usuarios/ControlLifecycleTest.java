package io.vehiculoiot.usuarios;

import android.os.Looper;
import org.java_websocket.client.WebSocketClient;
import org.java_websocket.handshake.ServerHandshake;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.LooperMode;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.net.URI;
import java.time.Duration;
import java.util.ArrayList;
import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=28)
@LooperMode(LooperMode.Mode.PAUSED)
public class ControlLifecycleTest {
    static class Socket extends WebSocketClient {
        final ArrayList<JSONObject> frames=new ArrayList<>();
        boolean open=true;
        Socket() { super(URI.create("wss://example.test/control")); }
        @Override public boolean isOpen(){return open;}
        @Override public void send(String message){try{frames.add(new JSONObject(message));}catch(Exception e){throw new AssertionError(e);}}
        @Override public void close(){open=false;}
        @Override public void onOpen(ServerHandshake h){}
        @Override public void onMessage(String m){}
        @Override public void onClose(int c,String r,boolean remote){}
        @Override public void onError(Exception e){}
    }
    private void set(MainActivity a,String name,Object value)throws Exception {Field f=MainActivity.class.getDeclaredField(name);f.setAccessible(true);f.set(a,value);}
    private Object get(MainActivity a,String name)throws Exception {Field f=MainActivity.class.getDeclaredField(name);f.setAccessible(true);return f.get(a);}
    private Object call(MainActivity a,String name,Class<?>[] types,Object... values)throws Exception {Method m=MainActivity.class.getDeclaredMethod(name,types);m.setAccessible(true);return m.invoke(a,values);}
    private Socket setup(MainActivity a,String mode)throws Exception {
        call(a,"controls",new Class[]{int.class,String.class},1,"Unidad de prueba");
        Socket socket=new Socket();set(a,"socket",socket);set(a,"armed",true);set(a,"connected",true);set(a,"inputMode",mode);
        return socket;
    }
    @Test public void assistedMovementRenewsOnlyWhileMovingAndStopsOnLostInput()throws Exception {
        try(ActivityController<MainActivity> c=Robolectric.buildActivity(MainActivity.class).setup()) {
            MainActivity a=c.get();Socket socket=setup(a,"camera");
            call(a,"assistMovement",new Class[]{int.class},2);
            assertEquals(2,socket.frames.get(0).getJSONObject("datos").getInt("codigo"));
            shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(350));
            assertEquals("latido",socket.frames.get(1).getString("accion"));
            call(a,"assistMovement",new Class[]{int.class},0);
            int count=socket.frames.size();
            assertEquals(0,socket.frames.get(count-1).getJSONObject("datos").getInt("codigo"));
            shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(500));
            assertEquals(count,socket.frames.size());
        }
    }
    @Test public void stoppingCancelsAcceptedVoiceStepAndItsFutureTimers()throws Exception {
        try(ActivityController<MainActivity> c=Robolectric.buildActivity(MainActivity.class).setup()) {
            MainActivity a=c.get();Socket socket=setup(a,"voice");
            set(a,"voiceRun",7);set(a,"voiceBusy",true);
            JSONArray plan=new JSONArray("[{\"codigo\":2,\"duracion_ms\":1000,\"pausa_ms\":100},{\"codigo\":3,\"duracion_ms\":1000,\"pausa_ms\":100}]");
            call(a,"voiceStep",new Class[]{JSONArray.class,int.class,int.class},plan,0,7);
            int id=socket.frames.get(0).getInt("id");
            call(a,"received",new Class[]{String.class},"{\"tipo\":\"respuesta\",\"id\":"+id+",\"ok\":true,\"datos\":{\"recibida\":true,\"orden_enviada\":true}}");
            call(a,"voiceCommand",new Class[]{String.class},"para");
            int count=socket.frames.size();
            assertFalse(socket.open);assertEquals(false,get(a,"armed"));
            assertEquals(0,socket.frames.get(count-1).getJSONObject("datos").getInt("codigo"));
            shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(6));
            assertEquals(count,socket.frames.size());
            assertTrue(((java.util.Map<?,?>)get(a,"accepted")).isEmpty());
        }
    }
    @Test public void focusLossDisarmsAndDoesNotRestartOnReturn()throws Exception {
        try(ActivityController<MainActivity> c=Robolectric.buildActivity(MainActivity.class).setup()) {
            MainActivity a=c.get();Socket socket=setup(a,"tilt");
            call(a,"assistMovement",new Class[]{int.class},4);
            assertTrue(socket.frames.get(0).getJSONObject("datos").getBoolean("mantener"));
            a.onWindowFocusChanged(false);a.onWindowFocusChanged(true);
            assertFalse(socket.open);assertEquals(false,get(a,"armed"));assertNull(get(a,"socket"));
        }
    }
    private void position(MainActivity a,int id,float x,float y)throws Exception {
        android.view.View stick=a.findViewById(id);
        Field xf=stick.getClass().getDeclaredField("x"), yf=stick.getClass().getDeclaredField("y");
        xf.setAccessible(true);yf.setAccessible(true);
        assertEquals(x,xf.getFloat(stick),.001f);assertEquals(y,yf.getFloat(stick),.001f);
    }
    @Test public void cameraAndTiltReflectAllEightDirectionsInTheCorrectStick()throws Exception {
        try(ActivityController<MainActivity> c=Robolectric.buildActivity(MainActivity.class).setup()) {
            MainActivity a=c.get();setup(a,"camera");
            int[] codes={2,3,10,13,11,12,1,4};
            float[][] xy={{0,-1},{0,1},{-1,0},{1,0},{0,-1},{0,1},{-1,0},{1,0}};
            for(String mode:new String[]{"camera","tilt"}) {
                set(a,"inputMode",mode);
                for(int i=0;i<codes.length;i++) {
                    call(a,"assistMovement",new Class[]{int.class},codes[i]);
                    int active=i<4?R.id.vehicle_stick:R.id.bucket_stick, other=i<4?R.id.bucket_stick:R.id.vehicle_stick;
                    position(a,active,xy[i][0],xy[i][1]);position(a,other,0,0);
                    assertTrue(a.findViewById(active).getContentDescription().toString().contains("Orden:"));
                }
                call(a,"assistMovement",new Class[]{int.class},0);
                position(a,R.id.vehicle_stick,0,0);position(a,R.id.bucket_stick,0,0);
            }
        }
    }
    @Test public void voiceStepsCenterOnDurationAndOldTimersCannotClearNewDirections()throws Exception {
        try(ActivityController<MainActivity> c=Robolectric.buildActivity(MainActivity.class).setup()) {
            MainActivity a=c.get();setup(a,"voice");set(a,"voiceRun",7);
            JSONArray plan=new JSONArray("[{\"codigo\":1,\"duracion_ms\":1000,\"pausa_ms\":100}]");
            call(a,"voiceStep",new Class[]{JSONArray.class,int.class,int.class},plan,0,7);
            position(a,R.id.bucket_stick,-1,0);position(a,R.id.vehicle_stick,0,0);
            shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(1001));
            position(a,R.id.bucket_stick,0,0);
            call(a,"voiceStep",new Class[]{JSONArray.class,int.class,int.class},plan,0,7);
            call(a,"command",new Class[]{int.class,int.class,boolean.class},13,0,true);
            shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(1100));
            position(a,R.id.vehicle_stick,1,0);position(a,R.id.bucket_stick,0,0);
            call(a,"disconnect",new Class[]{});
            position(a,R.id.vehicle_stick,0,0);position(a,R.id.bucket_stick,0,0);
        }
    }
    @Test public void manualStickKeepsFingerTravelAndCentersOnRelease()throws Exception {
        try(ActivityController<MainActivity> c=Robolectric.buildActivity(MainActivity.class).setup()) {
            MainActivity a=c.get();setup(a,"manual");android.view.View stick=a.findViewById(R.id.vehicle_stick);
            stick.layout(0,0,200,200);
            android.view.MotionEvent down=android.view.MotionEvent.obtain(0,0,android.view.MotionEvent.ACTION_DOWN,140,100,0);
            assertTrue(stick.onTouchEvent(down));down.recycle();
            position(a,R.id.vehicle_stick,.5f,0);position(a,R.id.bucket_stick,0,0);
            android.view.MotionEvent up=android.view.MotionEvent.obtain(0,20,android.view.MotionEvent.ACTION_UP,140,100,0);
            assertTrue(stick.onTouchEvent(up));up.recycle();
            position(a,R.id.vehicle_stick,0,0);
        }
    }
}
