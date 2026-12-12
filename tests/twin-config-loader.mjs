export async function resolve(specifier, context, nextResolve) {
  if (specifier === '../config.js' && context.parentURL?.endsWith('/twin-page.js')) {
    return { url: 'data:text/javascript,export default ' + encodeURIComponent(JSON.stringify({api:'http://127.0.0.1:8000',vehicleId:1,comercial:false})), shortCircuit:true };
  }
  return nextResolve(specifier, context);
}
