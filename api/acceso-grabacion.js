const { timingSafeEqual } = require('node:crypto');

async function isBackendUnavailable(apiOrigin) {
  try {
    const response = await fetch(new URL('/openapi.json', apiOrigin), {
      headers: { 'ngrok-skip-browser-warning': '1' },
      signal: AbortSignal.timeout(3500),
    });
    return response.headers.has('ngrok-error-code') || [502, 503, 504].includes(response.status);
  } catch {
    return true;
  }
}

module.exports = async function recordingAccess(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    return response.status(405).end();
  }
  const expected = process.env.IOT_RECORDING_CODE;
  const apiOrigin = process.env.IOT_API_URL;
  if (!/^[A-Za-z0-9]{8}$/.test(expected ?? '') || !apiOrigin) return response.status(503).end();
  const code = request.body?.code;
  if (typeof code !== 'string' || !/^[A-Za-z0-9]{8}$/.test(code)) return response.status(400).end();
  if (!(await isBackendUnavailable(apiOrigin))) return response.status(409).end();
  if (!timingSafeEqual(Buffer.from(code), Buffer.from(expected))) return response.status(401).end();
  return response.status(204).end();
};
