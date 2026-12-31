import { isPhone } from '../device.js';
import { setQuestionText } from '../ui/QuestionText.js';
import Phaser from 'phaser';
import { TOWER, COLORS } from '../config.js';

/**
 * TowerSlot represents an empty tower slot with a maths problem.
 * When the problem is solved, the slot spawns a Tower and is destroyed.
 */
export default class TowerSlot extends Phaser.GameObjects.Container {
    constructor(scene, x, y, lane, slotIndex, difficulty = 'easy') {
        super(scene, x, y);

        this.difficulty = difficulty;
        this.lane = lane;
        this.slotIndex = slotIndex;
        this.problem = null;

        // Add to scene
        scene.add.existing(this);

        // Give the larger phone labels room inside the outline.
        this.slotBg = scene.add.graphics();
        this.slotBg.lineStyle(3, COLORS[difficulty], 0.8);
        if (isPhone()) {
            this.slotBg.fillStyle(0x101122, 0.9);
            this.slotBg.fillRoundedRect(-46, -24, 92, 48, 20);
            this.slotBg.strokeRoundedRect(-46, -24, 92, 48, 20);
        } else {
            this.slotBg.strokeCircle(0, 0, TOWER.size / 2);
        }
        this.add(this.slotBg);

        // Create problem text display
        this.problemText = scene.add.text(0, 0, '', {
            fontSize: '14px',
            fontFamily: 'Arial',
            color: '#ffffff',
            align: 'center',
            stroke: '#000000',
            strokeThickness: 2
        }).setOrigin(0.5);
        this.add(this.problemText);
    }

    setProblem(problem) {
        this.problem = problem;
        setQuestionText(this.problemText, problem.expression_short);
    }

    destroy() {
        // Clean up child elements
        if (this.slotBg) this.slotBg.destroy();
        if (this.problemText) this.problemText.destroy();
        super.destroy();
    }
}
