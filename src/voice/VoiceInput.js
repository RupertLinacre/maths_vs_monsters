import { SpeechDetector } from './speech.js';
import { finalAnswers, numberGrammar, parseNumber } from './numbers.js';
import microphoneUrl from './microphone.worklet.js?url&no-inline';

// The browser build of Vosk caches the extracted model in IndexedDB by URL.
const modelUrl = 'https://ccoreilly.github.io/vosk-browser/models/vosk-model-small-en-us-0.15.tar.gz';

export function voiceUnavailable() {
    if (!window.isSecureContext) return 'Voice needs HTTPS. On this computer you can also use localhost.';
    if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode || !window.WebAssembly) {
        return 'This browser cannot run voice input. Try a recent Safari or Chrome.';
    }
}

async function loadModel(signal) {
    const { Model } = await import('vosk-browser');
    if (signal.aborted) return;
    const model = new Model(modelUrl, -2);
    let timeout;
    try {
        // createModel() in vosk-browser 0.0.8 only listens for successful loads.
        await new Promise((resolve, reject) => {
            timeout = setTimeout(() => reject(new Error('Model download timed out')), 120000);
            signal.addEventListener('abort', () => reject(signal.reason), { once: true });
            model.on('load', resolve);
            model.on('error', ({ error }) => reject(new Error(error)));
            model.worker.addEventListener('error', reject, { once: true });
        });
        return model;
    } catch (error) {
        // Vosk's terminate() requires an initialised model. During download
        // stop the worker itself so switching to keyboard cancels the transfer.
        model.worker.terminate();
        throw error;
    } finally {
        clearTimeout(timeout);
    }
}

export default class VoiceInput {
    // Call from a tap so mobile browsers can start audio.
    async start() {
        const session = { controller: new AbortController() };
        this.session = session;
        this.onStatus('Allow microphone access to play.');
        let errorText = 'Could not start the mic. Check your microphone settings.';

        try {
            const context = session.context = new AudioContext();
            context.resume().catch(() => {
                if (this.session === session) this.onError('Could not start audio. Try again.');
            });
            const stream = await navigator.mediaDevices.getUserMedia({
                audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true }
            });
            // A permission prompt can outlive the screen that requested it.
            if (this.session !== session) {
                stream.getTracks().forEach(track => track.stop());
                return false;
            }
            session.stream = stream;
            const interrupted = () => {
                if (this.session === session) this.onError('Mic disconnected. Try again.');
            };
            stream.getAudioTracks()[0].onended = interrupted;

            await context.audioWorklet.addModule(microphoneUrl);
            if (this.session !== session) return false;
            if (!this.model) {
                this.onStatus('Loading voice model… 41 MB on first use.');
                errorText = 'Voice model failed to load. Check your connection and try again.';
                const model = await loadModel(session.controller.signal);
                if (this.session !== session) {
                    model?.terminate();
                    return false;
                }
                this.model = model;
            }

            errorText = 'Could not start voice input. Please try again.';
            if (context.state !== 'running') throw new Error('Audio is suspended');
            const source = context.createMediaStreamSource(stream);
            const node = session.node = new AudioWorkletNode(context, 'microphone');
            node.onprocessorerror = interrupted;
            const detector = new SpeechDetector();
            const recognizer = session.recognizer = new this.model.KaldiRecognizer(context.sampleRate, numberGrammar);
            recognizer.setWords(true);
            recognizer.on('error', () => {
                if (this.session === session) this.onError('Could not recognise speech. Try again.');
            });
            recognizer.on('partialresult', ({ result }) => {
                if (this.session === session && result.partial) this.onPartial?.(parseNumber(result.partial));
            });
            recognizer.on('result', ({ result }) => {
                if (this.session !== session || !result.text) return;
                const answers = finalAnswers(result);
                if (!answers.length) this.onAnswer?.(null);
                for (const answer of answers) this.onAnswer?.(answer);
            });
            node.port.onmessage = ({ data }) => {
                if (this.session === session) {
                    recognizer.acceptWaveformFloat(data, context.sampleRate);
                    if (detector.push(data)) recognizer.retrieveFinalResult();
                }
            };
            context.onstatechange = () => {
                if (context.state !== 'running') interrupted();
            };
            source.connect(node).connect(context.destination);
            return true;
        } catch (error) {
            if (this.session !== session) return false;
            if (error.name === 'NotAllowedError') {
                errorText = 'Mic access blocked. Allow it in site settings and try again.';
            }
            this.onError(errorText);
            return false;
        }
    }

    stop() {
        const session = this.session;
        if (!session) return;
        this.session = null;
        session.controller.abort();
        session.stream?.getTracks().forEach(track => track.stop());
        session.node?.port.close();
        session.recognizer?.remove();
        session.context?.close();
    }

    destroy() {
        this.stop();
        this.model?.terminate();
        this.model = null;
    }
}
