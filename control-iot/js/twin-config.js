/** Metros, +X frente, +Y arriba. Solo el largo fue indicado por el propietario. */
export const modelSpec = Object.freeze({
  length: .20, trackSeparation: .058, trackLength: .112, trackWidth: .018,
  boomLength: .075, stickLength: .052,
  reference: 'Largo total aproximado indicado por el propietario: 20 cm.',
  fidelity: 'Adaptado a seis fotografías de la excavadora 970 del propietario, incluidas vistas laterales. Proporciones estimadas; cinemática pendiente de calibración física.',
});
export const joints = Object.freeze({
  turret: { min: -Math.PI, max: Math.PI, initial: 0, speed: .8 },
  boom: { min: .10, max: 1.25, initial: .24, speed: .45 },
  stick: { min: -1.8, max: -.35, initial: -1.38, speed: .6 },
  bucket: { min: -.55, max: 1.0, initial: .0, speed: .9 },
});
/** Poses visuales estimadas para recoger y soltar con todo el conjunto articulado. */
export const armPoses = Object.freeze({
  11: Object.freeze({ boom: 1.05, stick: joints.stick.min, bucket: joints.bucket.min }),
  12: Object.freeze({ boom: joints.boom.initial, stick: joints.stick.initial, bucket: joints.bucket.max }),
});
/** Códigos del controlador existente. No se inventan órdenes para brazo/antebrazo. */
export const motionCodes = Object.freeze([1, 2, 3, 4, 10, 11, 12, 13]);
export const codeNames = Object.freeze({
  0: 'Parar', 1: 'Pala izquierda', 2: 'Avanzar', 3: 'Retroceder', 4: 'Pala derecha',
  5: 'Silencio', 6: 'Velocidad', 7: 'Luces', 8: 'Demo de placa', 9: 'Encendido / apagado',
  10: 'Carro izquierda', 11: 'Agarrar pala', 12: 'Soltar pala', 13: 'Carro derecha',
});
