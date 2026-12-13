const wakeWord = /^kiwi(?=$|[\s\p{P}])/iu;
const punctuation = /^[\s\p{P}]+|[\s\p{P}]+$/gu;
const stopCommand = /^(?:para|parar|detente|alto|stop)(?:\s+por favor)?$/iu;
const commandWindowMs = 7000;
const restartDelayMs = 300;
const recognitionStartTimeoutMs = 8000;

const microphoneBlocked = 'El navegador bloqueó el micrófono. Permítelo en los ajustes del sitio y vuelve a intentar.';
const noMicrophone = 'No se encontró un micrófono disponible. Revisa la entrada de audio.';
const recognitionErrors = {
  'not-allowed': microphoneBlocked,
  'service-not-allowed': 'El navegador bloqueó el reconocimiento de voz. Revisa los permisos o usa otro navegador.',
  'audio-capture': noMicrophone,
  network: 'El reconocimiento de voz perdió la conexión. Revisa internet y vuelve a intentar.',
};

export function requestMicrophone(mediaDevices = globalThis.navigator?.mediaDevices) {
  if (!mediaDevices?.getUserMedia) return;
  return mediaDevices.getUserMedia({ audio: true }).then(stream => {
    // La prueba de permiso no conserva pistas. El reconocimiento abre la entrada que utiliza.
    for (const track of stream.getTracks()) track.stop();
  }).catch(error => {
    const message = error.name === 'NotAllowedError' || error.name === 'SecurityError' ? microphoneBlocked
      : error.name === 'NotFoundError' ? noMicrophone
        : 'No se pudo abrir el micrófono. Revisa si está disponible o si otra aplicación lo está usando.';
    throw new Error(message);
  });
}

export class KiwiListener {
  constructor({ Speech, onStatus, onCommand, onStop, onError }) {
    Object.assign(this, { Speech, onStatus, onCommand, onStop, onError });
  }

  start() {
    if (this.enabled) return;
    this.enabled = true;
    this.earlyEnds = 0;
    this.open();
  }

  open() {
    let recognition;
    try { recognition = this.recognition = new this.Speech(); }
    catch { return this.fail('No se pudo preparar el reconocimiento de voz.'); }
    let started = false;
    recognition.lang = 'es-MX';
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.onstart = () => {
      if (this.recognition !== recognition) return;
      clearTimeout(this.startupTimer);
      started = this.listening = true;
      this.earlyEnds = 0;
      this.updateStatus();
    };
    recognition.onresult = event => {
      if (!started) return;
      for (let i = event.resultIndex; i < event.results.length && this.recognition === recognition; i++) {
        if (event.results[i].isFinal) this.receive(event.results[i][0].transcript);
      }
    };
    recognition.onerror = ({ error }) => {
      if (this.recognition !== recognition || error === 'no-speech') return;
      this.fail(recognitionErrors[error] ?? 'Se interrumpió el reconocimiento de voz. Vuelve a intentar.');
    };
    recognition.onend = () => {
      if (this.recognition !== recognition) return;
      clearTimeout(this.startupTimer);
      this.listening = false;
      this.recognition = null;
      if (!started && ++this.earlyEnds >= 2) {
        this.fail('El navegador cerró la escucha antes de iniciar. Revisa el acceso al micrófono y vuelve a intentar.');
        return;
      }
      this.retry = setTimeout(() => {
        if (this.enabled) this.open();
      }, restartDelayMs);
      this.onStatus('Reanudando el micrófono…');
    };
    this.startupTimer = setTimeout(() => {
      if (this.recognition === recognition) this.fail('El navegador tardó demasiado en iniciar el micrófono. Vuelve a intentar.');
    }, recognitionStartTimeoutMs);
    try {
      recognition.start();
    } catch {
      this.fail('No se pudo iniciar el micrófono.');
    }
  }

  receive(transcript) {
    const phrase = transcript.replace(punctuation, '');
    const woke = wakeWord.test(phrase);
    if (!woke && !this.waiting) return;
    const command = woke ? phrase.replace(wakeWord, '').replace(punctuation, '') : phrase;
    if (!command) {
      if (!woke) return;
      this.resetWake();
      this.waiting = setTimeout(() => {
        this.waiting = null;
        this.updateStatus();
      }, commandWindowMs);
      this.updateStatus();
      return;
    }
    this.resetWake();
    this.updateStatus();
    if (stopCommand.test(command)) this.onStop();
    else this.onCommand(command);
  }

  updateStatus() {
    this.onStatus(this.waiting ? 'Te escucho…' : 'Di «Kiwi» y tu orden. Para detenerte, di «Kiwi, para».');
  }

  resetWake() {
    clearTimeout(this.waiting);
    this.waiting = null;
  }

  fail(message) {
    this.stop();
    this.onError(message);
  }

  stop() {
    this.enabled = false;
    this.listening = false;
    this.resetWake();
    clearTimeout(this.retry);
    clearTimeout(this.startupTimer);
    const recognition = this.recognition;
    this.recognition = null;
    try { recognition?.abort(); } catch {}
  }
}
