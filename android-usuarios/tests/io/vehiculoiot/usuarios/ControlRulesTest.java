package io.vehiculoiot.usuarios;

import org.junit.Test;
import static org.junit.Assert.*;

public class ControlRulesTest {
    @Test public void palmRequiresCenterAndStopsOnLostOrChangedGesture() {
        ControlRules.Palm palm = new ControlRules.Palm();
        assertEquals(0,palm.update("Open_Palm",.5f,.1f));
        assertEquals(0,palm.update("Open_Palm",.5f,.5f));
        assertEquals(2,palm.update("Open_Palm",.5f,.1f));
        assertEquals(0,palm.update(null,0,0));
        assertEquals(0,palm.update("Open_Palm",.5f,.1f));
        palm.update("Open_Palm",.5f,.5f);
        assertEquals(13,palm.update("Open_Palm",.9f,.5f));
        assertEquals(0,palm.update("Pointing_Up",.9f,.5f));
        palm.update("Pointing_Up",.5f,.5f);
        assertEquals(4,palm.update("Pointing_Up",.9f,.5f));
    }
    @Test public void allEightMovementsKeepTheirExistingCodes() {
        float[][] positions={{.5f,.1f},{.5f,.9f},{.1f,.5f},{.9f,.5f}};
        for (boolean bucket : new boolean[]{false,true}) {
            int[] expected=bucket?new int[]{11,12,1,4}:new int[]{2,3,10,13};
            for(int i=0;i<positions.length;i++) {
                ControlRules.Palm palm=new ControlRules.Palm();
                String gesture=bucket?"Pointing_Up":"Open_Palm";
                palm.update(gesture,.5f,.5f);
                assertEquals(expected[i],palm.update(gesture,positions[i][0],positions[i][1]));
            }
        }
    }
    @Test public void palmDoesNotOscillateNearDiagonalAndRejectsInvalidSamples() {
        ControlRules.Palm palm=new ControlRules.Palm();
        palm.update("Open_Palm",.5f,.5f);
        assertEquals(13,palm.update("Open_Palm",.9f,.5f));
        assertEquals(13,palm.update("Open_Palm",.8f,.19f));
        assertEquals(0,palm.update("Open_Palm",Float.NaN,.5f));
        assertFalse(palm.centered);
    }
    @Test public void tiltHasDeadZoneHysteresisAndRejectsExcessiveAngles() {
        ControlRules.Tilt tilt=new ControlRules.Tilt();
        assertEquals(0,tilt.update(10,0,false));
        assertEquals(13,tilt.update(15,0,false));
        assertEquals(13,tilt.update(9,0,false));
        assertEquals(0,tilt.update(6,0,false));
        assertEquals(0,tilt.update(10,0,false));
        assertEquals(12,tilt.update(0,-20,true));
        assertEquals(0,tilt.update(80,0,true));
        assertEquals(0,tilt.update(Float.POSITIVE_INFINITY,0,true));
    }
    @Test public void wakeWordHasSevenSecondWindowAndStopAlwaysWorks() {
        ControlRules.Wake wake=new ControlRules.Wake();
        assertNull(wake.accept("avanza",100));
        assertNull(wake.accept("Kíwi",100));
        assertEquals("avanza",wake.accept("Avanza",200));
        assertNull(wake.accept("gira",300));
        assertEquals("pala izquierda",wake.accept("Kiwi, pala izquierda",400));
        assertNull(wake.accept("kiwitos avanza",500));
        assertNull(wake.accept("Kiwi",1000));
        assertNull(wake.accept("avanza",8000));
        assertEquals("para",wake.accept("¡Alto!",9000));
        assertEquals("para",wake.accept("Kiwi, para",10000));
    }
    @Test public void tiltInvertsVehicleAndBucketVerticalDirectionsWhileKeepingTurns() {
        ControlRules.Tilt tilt=new ControlRules.Tilt();
        assertEquals(2,tilt.update(0,20,false));
        assertEquals(3,tilt.update(0,-20,false));
        assertEquals(10,tilt.update(-20,0,false));
        assertEquals(13,tilt.update(20,0,false));
        assertEquals(0,tilt.update(0,0,false));
        assertEquals(12,tilt.update(0,-20,true));
        assertEquals(11,tilt.update(0,20,true));
        assertEquals(1,tilt.update(-20,0,true));
        assertEquals(4,tilt.update(20,0,true));
    }
    @Test public void voiceRejectsCommandsOutsideMovementContract() {
        for(int code:new int[]{1,2,3,4,10,11,12,13}) ControlRules.validateStep(code,100,100);
        for(int code:new int[]{0,5,6,7,8,9,14}) {
            try {ControlRules.validateStep(code,200,100);fail("Aceptó código "+code);}catch(IllegalArgumentException expected){}
        }
        for(int[] timing:new int[][]{{99,100},{5001,100},{200,99},{200,1001}}) {
            try {ControlRules.validateStep(2,timing[0],timing[1]);fail("Aceptó duración inválida");}catch(IllegalArgumentException expected){}
        }
    }
}
