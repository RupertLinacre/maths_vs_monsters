import { isPhone } from '../device.js';

export function setQuestionText(text, expression) {
    if (!isPhone()) return text.setText(expression);

    const available = 84;
    text.setFontSize(21).setText(expression);
    // Tighten spacing before shrinking longer sums to fit adjacent columns.
    if (text.width > available) text.setText(expression.replace(/\s*([+−×÷*/-])\s*/g, '$1'));
    if (text.width > available) text.setFontSize(Math.floor(21 * available / text.width));
}
