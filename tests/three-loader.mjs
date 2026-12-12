/** Resolver de pruebas: la misma dependencia fijada que utiliza el importmap web. */
export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'three') return { url: new URL('../control-iot/vendor/three/three.module.min.js', import.meta.url).href, shortCircuit: true };
  if (specifier === 'three/addons/controls/OrbitControls.js') {
    return { url: new URL('../control-iot/vendor/three/OrbitControls.js', import.meta.url).href, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}
