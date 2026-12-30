// Batch 20 ms of mono samples per message. Never play the mic back.
class Microphone extends AudioWorkletProcessor {
    constructor() {
        super();
        this.samples = new Float32Array(Math.round(sampleRate * 0.02));
        this.offset = 0;
    }

    process([input]) {
        if (input[0]) {
            for (const sample of input[0]) {
                this.samples[this.offset++] = sample;
                if (this.offset === this.samples.length) {
                    this.port.postMessage(this.samples);
                    this.offset = 0;
                }
            }
        }
        return true;
    }
}

registerProcessor('microphone', Microphone);
