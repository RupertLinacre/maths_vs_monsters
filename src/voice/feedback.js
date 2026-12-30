import { finalAnswers, parseNumber } from './numbers.js';

// Keep the normal acceptance threshold for correct answers. A penalty needs
// a single clear number with a high score for every word. Splitting "five two"
// into two answers is useful for play but the model didn't score that split.
export function speechResult(result) {
    const answers = finalAnswers(result);
    const words = result.text.trim().split(/\s+/);
    const confident = answers.length === 1 && result.result?.length === words.length &&
        result.result.every(({ conf }) => Number.isFinite(conf) && conf >= 0.95);
    const guess = parseNumber(result.text) ?? result.text.replaceAll('[unk]', '').trim().slice(0, 18);
    return { answers, confident, guess };
}

// These pairs can be confused even with a perfect Vosk confidence score.
// A plausible alternative on the board excuses a miss but never awards points.
export function similarNumber(answer) {
    const n = Number(answer);
    if (!Number.isInteger(n)) return null;
    if (n >= 13 && n <= 19) return (n - 10) * 10;
    if (n >= 30 && n <= 90 && n % 10 === 0) return 10 + n / 10;
    return null;
}
