import Phaser from 'phaser';
import { MONSTER } from '../config.js';

// Static counter for unique monster IDs
let monsterIdCounter = 0;

export default class Monster extends Phaser.Physics.Arcade.Sprite {
    constructor(scene, x, y, difficulty = 'easy', speedMultiplier = 1.0) {
        super(scene, x, y, 'monsters');

        // Assign unique monster ID for targeting
        this.monsterId = ++monsterIdCounter;

        this.difficulty = difficulty;
        this.maxHealth = MONSTER.health[difficulty];
        this.health = this.maxHealth;
        this.speedMultiplier = speedMultiplier;

        // Effects array for future projectile types (slow, poison, etc.)
        this.effects = [];

        // Add to scene and enable physics
        scene.add.existing(this);
        scene.physics.add.existing(this);

        // Set immovable so projectiles bounce off without pushing the monster
        this.body.setImmovable(true);

        // Scale sprite to match expected monster size and refresh physics body
        this.setDisplaySize(MONSTER.size, MONSTER.size);
        this.refreshBody();
        // Stagger steps without consuming randomness used for shots and spawns.
        this.play({ key: 'walk-' + this.difficulty, startFrame: this.monsterId % 4 });
        this.anims.timeScale = Math.max(0.7, Math.min(1.5, Math.sqrt(this.speedMultiplier)));

        // Body is automatically sized to texture (MONSTER.size x MONSTER.size)
        // No setSize or setOffset needed!

        // Set movement - move left toward base (apply speed multiplier from difficulty)
        this.body.setVelocityX(-MONSTER.speed * this.speedMultiplier);

        // Create health bar
        this.createHealthBar();
    }

    createHealthBar() {
        const barWidth = MONSTER.size;
        const barHeight = 6;
        const barY = -MONSTER.size / 2 - 8;

        // Background (dark)
        this.healthBarBg = this.scene.add.rectangle(
            this.x,
            this.y + barY,
            barWidth,
            barHeight,
            0x333333
        );

        // Foreground (health - green)
        this.healthBarFg = this.scene.add.rectangle(
            this.x,
            this.y + barY,
            barWidth,
            barHeight,
            0x4ade80
        );
    }

    updateHealthBar() {
        // Safety check
        if (!this.healthBarBg || !this.healthBarFg) return;

        const healthPercent = this.health / this.maxHealth;
        const barWidth = MONSTER.size * healthPercent;
        const barY = -MONSTER.size / 2 - 8;

        // Update position
        this.healthBarBg.setPosition(this.x, this.y + barY);
        this.healthBarFg.setPosition(
            this.x - (MONSTER.size - barWidth) / 2,
            this.y + barY
        );

        // Update width
        this.healthBarFg.setSize(barWidth, 6);

        // Change color based on health
        if (healthPercent <= 0.33) {
            this.healthBarFg.setFillStyle(0xf87171); // Red
        } else if (healthPercent <= 0.66) {
            this.healthBarFg.setFillStyle(0xfb923c); // Orange
        }
    }

    preUpdate(time, delta) {
        super.preUpdate(time, delta);
        if (this.active) {
            this.updateHealthBar();
        }
    }

    takeDamage(amount) {
        this.health -= amount;
        this.updateHealthBar();

        if (this.health <= 0) {
            if (this.scene.registry.get('soundEnabled') && this.scene.cache.audio.exists('monster_death')) {
                this.scene.sound.play('monster_death');
            }
            this.destroy();
            return true; // Monster died
        }
        if (this.scene.registry.get('soundEnabled') && this.scene.cache.audio.exists('monster_hurt')) {
            this.scene.sound.play('monster_hurt');
        }
        return false;
    }

    destroy() {
        // Clean up health bar graphics
        if (this.healthBarBg) this.healthBarBg.destroy();
        if (this.healthBarFg) this.healthBarFg.destroy();
        super.destroy();
    }
}
