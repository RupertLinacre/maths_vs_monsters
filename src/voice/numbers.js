const small = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const tens = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');

// Keep an unknown token so unrelated speech needn't be decoded as a number.
export const numberGrammar = JSON.stringify([
    ...small, ...tens, 'hundred', 'thousand', 'and', 'minus', 'negative', 'point', 'oh', '[unk]'
]);

// One utterance can contain several answers. Prefer the longest valid number
// ("twenty three" is 23), and never salvage guesses from unrelated speech.
export function finalAnswers(result) {
    if (result.result?.some(word => word.conf < 0.65)) return [];
    const answers = [];
    const words = result.text.trim().toLowerCase().split(/\s+/);
    if (words.length > 32) return [];
    while (words.length) {
        if (answers.length >= 5) return [];
        let length = words.length;
        let answer = null;
        while (length) {
            answer = parseNumber(words.slice(0, length).join(' '));
            if (answer !== null) break;
            length--;
        }
        // Don't turn a malformed decimal into multiple guesses.
        if (answer === null || words[length] === 'point') return [];
        answers.push(answer);
        words.splice(0, length);
    }
    return answers;
}

function underThousand(words) {
    let value = 0;
    if (words[1] === 'hundred') {
        const hundreds = small.indexOf(words[0]);
        if (hundreds < 1 || hundreds > 9) return null;
        value = hundreds * 100;
        words = words.slice(2);
        if (!words.length) return value;
        if (words[0] === 'and') words = words.slice(1);
    }
    const units = small.indexOf(words[0]);
    if (words.length === 1 && units >= 0 && (units || !value)) return value + units;

    const ten = tens.indexOf(words[0]);
    if (ten < 0) return null;
    value += (ten + 2) * 10;
    if (words.length === 1) return value;
    const last = small.indexOf(words[1]);
    return words.length === 2 && last > 0 && last < 10 ? value + last : null;
}

function wholeNumber(words) {
    const split = words.indexOf('thousand');
    if (split === -1) return underThousand(words);

    const thousands = underThousand(words.slice(0, split));
    if (!thousands) return null;
    const rest = words.slice(split + 1);
    if (!rest.length) return thousands * 1000;
    if (rest[0] === 'and') rest.shift();
    const remainder = underThousand(rest);
    return remainder ? thousands * 1000 + remainder : null;
}

// Return the same string as the keyboard. Reject an entire unclear utterance
// instead of picking a number out of it and triggering a wrong-answer monster.
export function parseNumber(text) {
    const words = text.trim().toLowerCase().split(/[\s-]+/);
    const negative = ['minus', 'negative'].includes(words[0]);
    if (negative) words.shift();

    const point = words.indexOf('point');
    const whole = point === 0 ? 0 : wholeNumber(point < 0 ? words : words.slice(0, point));
    if (whole === null) return null;

    let answer = (negative ? '-' : '') + whole;
    if (point >= 0) {
        const decimals = words.slice(point + 1);
        if (!decimals.length) return null;
        answer += '.';
        for (const word of decimals) {
            const digit = word === 'oh' ? 0 : small.indexOf(word);
            if (digit < 0 || digit > 9) return null;
            answer += digit;
        }
    }
    return answer.length <= 10 ? answer : null;
}
