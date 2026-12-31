import Phaser from 'phaser';
import { PROJECTILE } from '../config.js';

export default class BootScene extends Phaser.Scene {
    constructor() {
        super({ key: 'BootScene' });
    }

    init() {
        // Initialize audio settings in registry (default to enabled)
        if (this.registry.get('musicEnabled') === undefined) {
            this.registry.set('musicEnabled', true);
        }
        if (this.registry.get('soundEnabled') === undefined) {
            this.registry.set('soundEnabled', true);
        }
    }

    preload() {
        // Create a 1x1 white pixel texture for general use
        const pixelGraphics = this.make.graphics({ x: 0, y: 0, add: false });
        pixelGraphics.fillStyle(0xffffff);
        pixelGraphics.fillRect(0, 0, 1, 1);
        pixelGraphics.generateTexture('pixel', 1, 1);
        pixelGraphics.destroy();

        // Create projectile texture at actual size
        const projectileGraphics = this.make.graphics({ x: 0, y: 0, add: false });
        projectileGraphics.fillStyle(0xffffff);
        projectileGraphics.fillCircle(PROJECTILE.size / 2, PROJECTILE.size / 2, PROJECTILE.size / 2);
        projectileGraphics.generateTexture('projectile', PROJECTILE.size, PROJECTILE.size);
        projectileGraphics.destroy();

        this.load.spritesheet('monsters', 'assets/monsters/walk.png', { frameWidth: 40 });
        this.load.spritesheet('turrets', 'assets/turrets/turrets.png', { frameWidth: 48 });
        this.load.spritesheet('bursts', 'assets/turrets/bursts.png', { frameWidth: 64 });
        this.load.spritesheet('poof', 'assets/monsters/poof.png', { frameWidth: 64 });

        // Load sound effects
        this.load.audio('turret_fire', 'assets/turrets/pop.mp3');
        this.load.audio('monster_hurt', 'assets/monsters/ow_hurt.mp3');
        this.load.audio('monster_death', 'assets/monsters/ow_death.mp3');

        // Note: theme music is loaded in the background after scene starts
    }

    create() {
        // Four left-facing poses per row. Vary the gait and starting foot.
        ['easy', 'medium', 'hard', 'wrong'].forEach((type, row) => {
            const start = row * 4;
            this.anims.create({
                key: 'walk-' + type,
                frames: this.anims.generateFrameNumbers('monsters', { start, end: start + 3 }),
                frameRate: [4, 6, 5, 8][row],
                randomFrame: true,
                repeat: -1
            });
        });

        this.anims.create({
            key: 'poof',
            frames: this.anims.generateFrameNumbers('poof'),
            frameRate: 32
        });

        // Launch the menu scene (runs in parallel, BootScene stays active for background loading)
        this.scene.launch('MenuScene');

        // Load theme music in the background while MenuScene is already visible
        this.loadMusicInBackground();
    }

    loadMusicInBackground() {
        // Use Phaser's loader to load the music file in the background
        this.load.audio('theme_music', 'assets/music/theme.mp3');

        // When the music finishes loading, create and start it
        this.load.once('complete', () => {
            if (!this.cache.audio.exists('theme_music')) {
                this.scene.stop('BootScene');
                return;
            }
            const music = this.sound.add('theme_music', {
                loop: true,
                volume: 0.5
            });
            this.registry.set('themeMusic', music);

            // Start music if enabled
            if (this.registry.get('musicEnabled')) {
                music.play();
            }

            // Now we can stop this scene as music is loaded
            this.scene.stop('BootScene');
        });

        // Start the background load
        this.load.start();
    }
}
