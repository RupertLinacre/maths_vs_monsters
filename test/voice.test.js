import test from 'node:test';
import assert from 'node:assert/strict';
import { isPhone, phoneBoardWidth } from '../src/device.js';
import { SpeechDetector } from '../src/voice/speech.js';
import { speechResult, similarNumber } from '../src/voice/feedback.js';

test('phone-only rules survive rotation without applying to tablets or desktops', () => {
    assert.equal(isPhone({ userAgent: 'Safari', maxTouchPoints: 0 }, { width: 667, height: 375 }, true), true);
    for (const [userAgent, maxTouchPoints, w, h, expected] of [
        ['iPhone', 5, 390, 844, true], ['Android Mobile', 5, 412, 915, true],
        ['iPad', 5, 768, 1024, false], ['Macintosh', 5, 820, 1180, false],
        ['Android', 5, 800, 1280, false], ['Windows NT', 0, 480, 800, false],
        ['Safari', 5, 375, 667, true], ['Windows NT', 10, 1024, 768, false]
    ]) {
        const browser = { userAgent, maxTouchPoints };
        assert.equal(isPhone(browser, { width: w, height: h }), expected);
        assert.equal(isPhone(browser, { width: h, height: w }), expected);
    }
});

test('two close answers flush after 200 ms of silence, ignoring taps and short gaps', () => {
    const detector = new SpeechDetector();
    const ends = [];
    let elapsed = 0;
    for (const [ms, level] of [[20, 0.3], [240, 0], [200, 0.1], [80, 0], [200, 0.2],
        [220, 0.001], [300, 0.1], [600, 0]]) {
        for (let i = 0; i < ms; i += 20) {
            elapsed += 20;
            if (detector.push(new Float32Array(960).fill(level))) ends.push(elapsed);
        }
    }
    assert.deepEqual(ends, [940, 1460]);
});

test('only confident single answers qualify for voice penalties', () => {
    const result = (text, ...scores) => speechResult({ text, result: scores.map(conf => ({ conf })) });
    assert.equal(result('twenty three', 0.99, 0.95).confident, true);
    assert.equal(result('twenty three', 0.99, 0.94).confident, false);
    assert.equal(result('twenty three', 1).confident, false);
    assert.equal(speechResult({ text: 'five' }).confident, false);
    assert.equal(result('five two', 1, 1).confident, false);
    assert.equal(result('[unk] eight', 1, 1).confident, false);
    assert.deepEqual(result('twelve', 0.6), { answers: [], confident: false, guess: '12' });
    assert.deepEqual(result('twelve', 0.8), { answers: ['12'], confident: false, guess: '12' });
});

test('teen and tens lookalikes excuse a miss in either direction', () => {
    assert.equal(similarNumber('13'), 30);
    assert.equal(similarNumber('30'), 13);
    assert.equal(similarNumber('90'), 19);
    assert.equal(similarNumber('23'), null);
    assert.equal(similarNumber('13.5'), null);
});

test('phone board matches the landscape viewport while leaving room for the HUD', () => {
    assert.equal(phoneBoardWidth(844, 390, 1200, 680), 1472);
    assert.equal(phoneBoardWidth(740, 285, 1200, 680), 1766);
    assert.equal(phoneBoardWidth(600, 400, 1200, 680), 1200);
});
