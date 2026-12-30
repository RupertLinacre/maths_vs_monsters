import { COLORS } from '../config.js';
import { isPhone, needsLandscape, onInterruption } from '../device.js';

// Mirror the actual tower questions in lane order, at a readable phone size.
export default class VoicePanel {
    constructor(scene, voice) {
        this.scene = scene;
        this.voice = voice;
        this.volume = scene.sound.volume;
        scene.sound.volume = this.volume * 0.1;
        this.panel = document.querySelector('#voice-panel');
        this.stats = this.panel.querySelector('#stats');
        this.questions = this.panel.querySelector('#questions');
        this.heard = this.panel.querySelector('#heard');
        this.micState = this.panel.querySelector('#mic-state');
        this.pauseButton = this.panel.querySelector('#voice-pause');
        this.keyboardButton = this.panel.querySelector('#use-keyboard');
        this.pauseButton.onclick = () => {
            if (scene.isPaused) scene.scene.get('PauseScene').resumeParentScene();
            else scene.pauseGameplay();
        };
        if (!isPhone()) this.keyboardButton.onclick = () => {
            scene.useKeyboard();
            scene.scene.get('PauseScene').resumeParentScene();
        };
        this.cleanup = onInterruption(() => {
            if (scene.isPaused) this.pause(); // Cancel a pending mic permission prompt.
            else scene.pauseGameplay();
        });

        voice.onStatus = text => this.feedback(text);
        voice.onError = text => {
            if (scene.isPaused) this.pause();
            else scene.pauseGameplay();
            this.feedback(text, 'retry');
        };
        voice.onPartial = number => {
            if (number !== null) this.feedback(`Hearing ${number}…`);
        };
        voice.onAnswer = number => {
            if (scene.isPaused) return;
            if (number === null) this.feedback('Unclear. Try again.', 'retry');
            else scene.events.emit('answerSubmitted', number);
        };
        this.listening();
        this.updateQuestions();
        this.panel.hidden = false;
        this.panel.parentElement.classList.add('with-voice');
    }

    updateQuestions() {
        const { visibleColumns, slots, towerSlots } = this.scene;
        const cells = [];
        for (let lane = 0; lane < slots.length; lane++) {
            for (let column = 0; column < visibleColumns; column++) {
                const tower = slots[lane][column];
                const target = tower || towerSlots[lane][column];
                const cell = document.createElement('div');
                cell.style.setProperty('--tier', '#' + COLORS[target.difficulty].toString(16));
                const icon = document.createElement('span');
                icon.textContent = tower ? '★' : String(lane + 1);
                const question = document.createElement('strong');
                question.textContent = target.problem.expression_short || target.problem.expression;
                cell.append(icon, question);
                cells.push(cell);
            }
        }
        this.questions.style.setProperty('--columns', visibleColumns);
        this.questions.replaceChildren(...cells);
    }

    updateStats() {
        const { lives, score, waveManager } = this.scene;
        const text = `Wave ${waveManager.waveNumber} · ${lives} ${lives === 1 ? 'life' : 'lives'} · ${score} pts`;
        if (this.stats.textContent !== text) this.stats.textContent = text;
    }

    feedback(message, tone = '') {
        if (message !== this.heard.textContent) this.heard.textContent = message;
        this.heard.dataset.tone = tone;
    }

    showResult(answer, correct) {
        const now = performance.now();
        if (!this.lastAnswer || now - this.lastAnswer > 1600) this.recent = [];
        this.lastAnswer = now;
        this.recent.push(`${correct ? '✓' : '✗'} ${answer}`);
        if (this.recent.length > 3) this.recent.shift();
        this.feedback(this.recent.join(' · '), correct ? 'correct' : 'retry');
        if (correct) this.updateQuestions();
    }

    listening() {
        this.lastAnswer = null;
        this.micState.classList.remove('off');
        this.micState.textContent = 'Listening';
        this.pauseButton.textContent = 'Pause';
        this.keyboardButton.hidden = true;
        this.feedback('Say any answer');
    }

    pause() {
        this.voice.stop();
        this.micState.classList.add('off');
        this.micState.textContent = 'Mic off';
        this.pauseButton.textContent = 'Resume';
        this.keyboardButton.hidden = isPhone();
        this.feedback('Game paused');
    }

    async resume() {
        if (needsLandscape() || document.hidden) return false;
        if (!await this.voice.start()) return false;
        this.listening();
        return true;
    }

    destroy() {
        this.cleanup();
        this.pauseButton.onclick = this.keyboardButton.onclick = null;
        this.voice.destroy();
        this.scene.sound.volume = this.volume;
        this.panel.hidden = true;
        this.panel.parentElement.classList.remove('with-voice');
    }
}
