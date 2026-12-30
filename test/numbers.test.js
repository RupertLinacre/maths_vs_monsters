import test from 'node:test';
import assert from 'node:assert/strict';
import { finalAnswers, parseNumber } from '../src/voice/numbers.js';

test('spoken numbers produce keyboard answers, including zero and decimal zeros', () => {
    for (const [speech, expected] of [
        ['zero', '0'], ['four', '4'], ['eleven', '11'], ['forty', '40'],
        ['twenty-three', '23'], ['one hundred', '100'], ['one hundred and six', '106'],
        ['five hundred ninety two', '592'], ['two thousand and five', '2005'],
        ['twenty thousand', '20000'], ['ten thousand four hundred and one', '10401'],
        ['minus seven', '-7'], ['negative one point five', '-1.5'],
        ['point oh six', '0.06'], ['zero point zero zero seven zero seven nine', '0.007079']
    ]) assert.equal(parseNumber(speech), expected, speech);
});

test('the single-number parser rejects unrelated, compound or incomplete answers', () => {
    for (const speech of [
        '', ' ', '[unk]', 'the answer is seven', 'two [unk]', 'two four', 'ten twelve',
        'three hundred and', 'zero hundred', 'one thousand thousand', 'hundred',
        'thirty eleven', 'one and two', 'minus', 'one point', 'one point two point three',
        'point ten', 'point', 'one point zero zero zero zero zero zero zero zero zero'
    ]) assert.equal(parseNumber(speech), null, speech);
});

test('an uncertain word cannot trigger a wrong-answer monster', () => {
    const result = { text: 'sixty five', result: [{ conf: 0.93 }, { conf: 0.45 }] };
    assert.deepEqual(finalAnswers(result), []);
    result.result[1].conf = 0.98;
    assert.deepEqual(finalAnswers(result), ['65']);
});

test('split rapid answers, preserve compounds and intentional repeats', () => {
    for (const [text, expected] of [
        ['four twelve', ['4', '12']], ['five two', ['5', '2']],
        ['two two', ['2', '2']], ['nine zero seven', ['9', '0', '7']],
        ['twenty three', ['23']], ['twenty-three five', ['23', '5']],
        ['one hundred and six', ['106']], ['minus one point zero five', ['-1.05']],
        ['five two eight', ['5', '2', '8']], ['thirteen thirty fourteen forty', ['13', '30', '14', '40']],
        ['twenty three one hundred and six', ['23', '106']],
        ['two [unk] three', []], ['nine hundred and', []], ['say four', []],
        ['one point two point three', []], ['one two three four five six', []],
        ['4 dollars', []], ['12345678901', []], ['', []]
    ]) assert.deepEqual(finalAnswers({ text }), expected, text);
});
