// Count 20 ms frames of recorded silence, independent of the game's frame rate.
// Flush after 200 ms so the next answer can start while Vosk finishes the last.
export class SpeechDetector {
    noise = 0.001;
    quiet = 0;
    voiced = 0;

    push(frame) {
        let energy = 0;
        for (const sample of frame) energy += sample * sample;
        const rms = Math.sqrt(energy / frame.length);
        if (rms > Math.max(0.003, this.noise * 3)) {
            this.voiced++;
            this.quiet = 0;
        } else {
            this.noise += 0.05 * (rms - this.noise);
            this.quiet++;
        }
        if (!this.voiced || this.quiet < 10) return false;
        const speech = this.voiced >= 3; // Ignore brief taps.
        this.voiced = 0;
        return speech;
    }
}
