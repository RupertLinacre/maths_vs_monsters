import Phaser from 'phaser';
import { CANVAS_WIDTH, CANVAS_HEIGHT, GAME_AREA_HEIGHT, INPUT_AREA_HEIGHT, LANES, TOWER_SLOTS_X, COLORS, TOWER, GAME, POINTS, TOWER_PROGRESSION, DIFFICULTY_SETTINGS, WRONG_MONSTER } from '../config.js';
import Monster from '../entities/Monster.js';
import WrongMonster from '../entities/WrongMonster.js';
import { createTower } from '../entities/towers/TowerFactory.js';
import { createProjectile } from '../entities/projectiles/ProjectileFactory.js';
import TowerSlot from '../entities/TowerSlot.js';
import WaveManager from '../systems/WaveManager.js';
import MathsManager from '../systems/MathsManager.js';
import InputBox from '../ui/InputBox.js';
import HUD from '../ui/HUD.js';
import AudioControls from '../ui/AudioControls.js';
import { similarNumber } from '../voice/feedback.js';
import { isPhone, needsLandscape, onInterruption } from '../device.js';

export default class GameScene extends Phaser.Scene {
    constructor() {
        super({ key: 'GameScene' });
        this.isPaused = false;
    }

    create({ voice } = {}) {
        this.isPaused = false;
        this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.handleShutdown, this);

        // Initialize game state
        this.lives = GAME.startLives;
        this.score = 0;
        this.totalMonstersKilled = 0;
        this.questionsAnswered = 0;
        this.totalWrongAnswers = 0;  // Track wrong answers per wave (resets each wave)

        // Track visible tower columns (starts with 1 column)
        this.visibleColumns = 1;

        // Create semi-transparent dark overlay to let HTML background show through
        const overlay = this.add.graphics();
        overlay.fillStyle(0x0d0d1a, 0.9);
        overlay.fillRect(0, 0, CANVAS_WIDTH, GAME_AREA_HEIGHT);
        overlay.fillStyle(0x0a0a15, 0.9);
        overlay.fillRect(0, GAME_AREA_HEIGHT, CANVAS_WIDTH, INPUT_AREA_HEIGHT);
        overlay.setDepth(-5);

        // Get selected year level from registry
        const baseYearLevel = this.registry.get('baseYearLevel') || 'year1';

        // Get selected problem type from registry
        const problemType = this.registry.get('problemType') || 'all';

        // Get selected difficulty from registry
        const difficultyKey = this.registry.get('gameDifficulty') || 'medium';
        this.difficultySettings = DIFFICULTY_SETTINGS[difficultyKey];

        // Create maths manager with selected year level and problem type
        this.mathsManager = new MathsManager(baseYearLevel, problemType);

        // Draw lane grid
        const grid = this.drawLaneGrid();

        // Create monsters group - simple group, monsters handle their own physics
        // A longer lane should take the same time to cross.
        const adjustSpeed = item => { item.body.velocity.x *= this.laneScale; };
        this.monsters = this.add.group({ createCallback: adjustSpeed });

        // Create towers group
        this.towers = this.add.group();

        // Create projectiles group - simple group, projectiles handle their own physics
        this.projectiles = this.add.group({ createCallback: adjustSpeed });

        // Track tower slots: slots[laneIndex][slotIndex] = tower or null
        this.slots = [];
        // Track tower slot UI (maths problems before tower spawns)
        this.towerSlots = [];
        for (let l = 0; l < LANES.length; l++) {
            this.slots[l] = [];
            this.towerSlots[l] = [];
            for (let s = 0; s < TOWER_SLOTS_X.length; s++) {
                this.slots[l][s] = null;
                this.towerSlots[l][s] = null;
            }
        }

        // Create tower slots with maths problems (towers spawn when solved)
        this.createTowerSlots();

        // Create wave manager to spawn monsters (pass difficulty settings)
        this.waveManager = new WaveManager(this, this.difficultySettings);

        // Listen for wave changes to reveal new tower columns
        this.events.on('waveChanged', this.onWaveChanged, this);

        // Set up world bounds to game area only (projectiles handle their own bouncing)
        this.physics.world.setBounds(0, 0, CANVAS_WIDTH, GAME_AREA_HEIGHT);

        // Register the collision handler - works with standard groups as long as children have physics bodies
        // The engine handles spatial optimization (QuadTree) and proper bounce/separation
        this.physics.add.collider(
            this.projectiles,
            this.monsters,
            this.handleProjectileMonsterCollision,
            null,
            this
        );

        this.inputBox = null;
        if (voice) this.useVoice(voice);
        else this.useKeyboard();

        // Listen for answer submissions
        this.events.on('answerSubmitted', this.handleAnswerSubmit, this);

        // Allow pause toggling from both Phaser keyboard input and the HTML input overlay
        this.events.on('togglePauseRequested', this.togglePause, this);
        this.input.keyboard.on('keydown-ESC', this.togglePause, this);

        // Listen for cluster projectile auto-explosion (at halfway across map)
        this.events.on('clusterAutoExplode', this.handleClusterAutoExplode, this);

        // Create HUD in the input area (bottom left)
        this.hud = new HUD(this, 10, GAME_AREA_HEIGHT + 10);

        this.createPauseButton();

        // Audio controls (bottom right of game area)
        this.audioControls = new AudioControls(this);
        if (isPhone()) this.fitBoard(overlay, grid);
    }

    get laneScale() {
        return this.scale.width / CANVAS_WIDTH;
    }

    fitBoard(overlay, grid) {
        let boardWidth = CANVAS_WIDTH;
        const resize = ({ width }) => {
            if (width === boardWidth) return;
            const ratio = width / boardWidth;
            boardWidth = width;
            overlay.scaleX = grid.scaleX = width / CANVAS_WIDTH;
            this.physics.world.setBounds(0, 0, width, GAME_AREA_HEIGHT);
            this.mic?.setX(width / 2);
            this.pauseButton.setX(width - 220);
            this.audioControls.alignRight(width);
            // Keep progress across the lane when browser chrome changes size.
            for (const group of [this.monsters, this.projectiles]) {
                for (const item of group.getChildren()) {
                    item.x *= ratio;
                    item.body.velocity.x *= ratio;
                    item.body.updateFromGameObject();
                }
            }
        };
        this.scale.on('resize', resize);
        this.events.once('shutdown', () => this.scale.off('resize', resize));
        resize(this.scale.gameSize);
    }

    useVoice(voice) {
        this.voice = voice;
        this.lastHeard = null;
        this.previousVolume = this.sound.volume;
        this.sound.volume *= 0.1;
        this.mic = this.add.text(CANVAS_WIDTH / 2, GAME_AREA_HEIGHT + INPUT_AREA_HEIGHT / 2, '●  Listening', {
            fontFamily: 'Arial', fontSize: '22px', color: '#4ade80', align: 'center',
            wordWrap: { width: 360 }
        }).setOrigin(0.5);

        voice.onResult = ({ answers, confident, guess }) => {
            if (this.isPaused) return;
            if (!answers.length) this.showHeard(guess, '?');
            for (const answer of answers) {
                this.events.emit('answerSubmitted', answer, confident);
            }
        };
        voice.onStatus = () => this.mic.setText('Connecting…');
        voice.onError = message => {
            this.pauseGameplay();
            this.mic.setFontSize(16).setColor('#ffcc66').setText(message);
        };
        this.stopWatching = onInterruption(() => this.pauseGameplay());
    }

    showHeard(answer, mark) {
        // Keep rapid answers together in the same space as the keyboard box.
        const now = this.time.now;
        if (!this.lastHeard || now - this.lastHeard > 1500) this.recent = [];
        this.lastHeard = now;
        this.recent.push(answer ? answer + ' ' + mark : 'Unclear');
        while (this.recent.length > 1 && this.recent.join(' · ').length > 21) this.recent.shift();
        const color = mark === '✓' ? '#4ade80' : mark === '?' ? '#ffcc66' : '#ff8888';
        const feedback = this.recent.join(' · ');
        this.mic.setColor(color).setText('●  ' + (feedback === 'Unclear' ? 'Try again' : 'Heard ' + feedback));
        this.clearHeard?.remove();
        this.clearHeard = this.time.delayedCall(2800, () => {
            this.mic.setText('●  Listening').setColor('#4ade80');
        });
    }

    releaseVoice() {
        if (!this.voice) return;
        this.clearHeard?.remove();
        this.stopWatching();
        this.voice.destroy();
        this.voice = null;
        this.sound.volume = this.previousVolume;
        this.mic.destroy();
    }

    useKeyboard() {
        this.releaseVoice();
        this.inputBox = new InputBox(this, CANVAS_WIDTH / 2, GAME_AREA_HEIGHT + INPUT_AREA_HEIGHT / 2);
    }

    createPauseButton() {
        this.pauseButton = this.add.text(CANVAS_WIDTH - 220, CANVAS_HEIGHT - 30, '⏸ Pause', {
            fontSize: '14px',
            fontFamily: 'Arial',
            color: '#ffcc66',
            backgroundColor: '#222233',
            padding: { x: 8, y: 6 }
        }).setOrigin(1, 0.5)
            .setDepth(150)
            .setInteractive({ useHandCursor: true });

        if (isPhone()) this.pauseButton.setScale(1.8);

        this.pauseButton.on('pointerover', () => {
            this.pauseButton.setStyle({ backgroundColor: '#333344' });
        });

        this.pauseButton.on('pointerout', () => {
            this.pauseButton.setStyle({ backgroundColor: '#222233' });
        });

        this.pauseButton.on('pointerdown', () => {
            this.pauseGameplay();
        });
    }

    togglePause() {
        if (this.isPaused) {
            return;
        }

        this.pauseGameplay();
    }

    pauseGameplay() {
        // Also cancel a pending mic request if interrupted during resume.
        if (this.voice) {
            this.clearHeard?.remove();
            this.lastHeard = null;
            this.voice.stop();
            this.mic.setText('Mic off').setColor('#aaaaaa');
        }
        if (this.isPaused) return;
        this.isPaused = true;

        if (this.inputBox) {
            this.inputBox.setEnabled(false);
        }

        this.scene.launch('PauseScene', { parentSceneKey: this.scene.key });
        this.scene.pause();
    }

    async resumeGameplay() {
        if (this.voice) {
            if (needsLandscape() || document.hidden || !await this.voice.start()) return false;
            this.mic.setFontSize(22).setText('●  Listening').setColor('#4ade80');
        }
        this.isPaused = false;

        if (this.inputBox) {
            this.inputBox.setEnabled(true);
        }
        return true;
    }

    createTowerSlots() {
        // Assign difficulties to slots in a pattern
        // First column uses simpler difficulties, cluster only appears from column 2 onwards
        const firstColumnDifficulties = ['easy', 'medium', 'hard', 'easy', 'medium'];
        const laterColumnDifficulties = ['easy', 'medium', 'hard', 'cluster', 'easy', 'medium'];

        for (let laneIndex = 0; laneIndex < LANES.length; laneIndex++) {
            for (let slotIndex = 0; slotIndex < TOWER_SLOTS_X.length; slotIndex++) {
                const x = TOWER_SLOTS_X[slotIndex];
                const y = LANES[laneIndex];

                // Use different difficulty patterns for first column vs later columns
                const slotDifficulties = slotIndex === 0 ? firstColumnDifficulties : laterColumnDifficulties;
                const difficultyIndex = (slotIndex + laneIndex) % slotDifficulties.length;
                const difficulty = slotDifficulties[difficultyIndex];

                // Create tower slot with maths problem
                const towerSlot = new TowerSlot(this, x, y, laneIndex, slotIndex, difficulty);
                const problem = this.mathsManager.generateProblemForDifficulty(difficulty);
                towerSlot.setProblem(problem);

                // Initially hide slots beyond the first column
                if (slotIndex >= this.visibleColumns) {
                    towerSlot.setVisible(false);
                }

                this.towerSlots[laneIndex][slotIndex] = towerSlot;
            }
        }
    }

    /**
     * Calculate how many tower columns should be visible for a given wave
     */
    getVisibleColumnsForWave(waveNumber) {
        const maxColumns = Math.min(TOWER_PROGRESSION.maxColumns, TOWER_SLOTS_X.length);
        // Wave 1 = 1 column, then add one every wavesPerColumn waves
        const columns = 1 + Math.floor((waveNumber - 1) / TOWER_PROGRESSION.wavesPerColumn);
        return Math.min(columns, maxColumns);
    }

    /**
     * Handle wave change event - reveal new tower columns and reset towers
     */
    onWaveChanged(waveNumber) {
        const newVisibleColumns = this.getVisibleColumnsForWave(waveNumber);

        if (newVisibleColumns > this.visibleColumns) {
            // Reveal newly visible columns
            for (let col = this.visibleColumns; col < newVisibleColumns; col++) {
                this.revealTowerColumn(col);
            }
            this.visibleColumns = newVisibleColumns;
        }

        // Reset wrong answer counter at the start of each wave
        this.totalWrongAnswers = 0;

        // Reset all towers to tower slots at the start of each wave
        this.resetAllTowers();
    }

    /**
     * Reset all existing towers back to tower slots (starting state)
     */
    resetAllTowers() {
        // Get all towers and reset them
        const towers = this.towers.getChildren().slice();

        for (const tower of towers) {
            if (tower && tower.active) {
                const laneIndex = tower.lane;
                const slotIndex = tower.slotIndex;
                const difficulty = tower.difficulty;
                const x = TOWER_SLOTS_X[slotIndex];
                const y = LANES[laneIndex];

                // Clear the slot reference
                this.slots[laneIndex][slotIndex] = null;

                // Destroy the tower
                tower.destroy();

                // Create a new tower slot with a fresh problem
                const towerSlot = new TowerSlot(this, x, y, laneIndex, slotIndex, difficulty);
                const problem = this.mathsManager.generateProblemForDifficulty(difficulty);
                towerSlot.setProblem(problem);

                // Only show if within visible columns
                if (slotIndex < this.visibleColumns) {
                    towerSlot.setVisible(true);
                } else {
                    towerSlot.setVisible(false);
                }

                this.towerSlots[laneIndex][slotIndex] = towerSlot;
            }
        }

        console.log('All towers reset to tower slots for new wave');
    }

    /**
     * Reveal a column of tower slots with animation
     */
    revealTowerColumn(columnIndex) {
        for (let laneIndex = 0; laneIndex < LANES.length; laneIndex++) {
            const towerSlot = this.towerSlots[laneIndex][columnIndex];
            if (towerSlot) {
                // Fade in with a slight delay per lane for cascading effect
                towerSlot.setVisible(true);
                towerSlot.setAlpha(0);
                this.tweens.add({
                    targets: towerSlot,
                    alpha: 1,
                    duration: 300,
                    delay: laneIndex * 50,
                    ease: 'Power2'
                });
            }
        }
    }

    drawLaneGrid() {
        const graphics = this.add.graphics();

        // Draw horizontal lane divider lines within game area
        graphics.lineStyle(2, 0x333355, 0.5);
        const laneHeight = GAME_AREA_HEIGHT / LANES.length;

        for (let i = 1; i < LANES.length; i++) {
            const y = i * laneHeight;
            graphics.beginPath();
            graphics.moveTo(0, y);
            graphics.lineTo(CANVAS_WIDTH, y);
            graphics.strokePath();
        }

        // Draw a separator line between game area and input area
        graphics.lineStyle(2, 0x4466aa, 0.8);
        graphics.beginPath();
        graphics.moveTo(0, GAME_AREA_HEIGHT);
        graphics.lineTo(CANVAS_WIDTH, GAME_AREA_HEIGHT);
        graphics.strokePath();
        return graphics;
    }

    update(time, delta) {
        // Update tower cooldowns, check for upgrade expiry, and fire
        const towers = this.towers.getChildren().slice();
        for (const tower of towers) {
            if (tower && tower.active) {
                // Check for expired upgrades
                const shouldRemove = tower.checkUpgradeExpiry(time);
                if (shouldRemove) {
                    this.removeTowerAndCreateSlot(tower);
                    continue; // Skip to next tower
                }

                tower.updateCooldown(delta);

                if (tower.canFire()) {
                    tower.fire(this); // Use polymorphic fire method
                    if (this.registry.get('soundEnabled') && this.cache.audio.exists('turret_fire')) {
                        this.sound.play('turret_fire');
                    }
                    tower.resetCooldown();
                }
            }
        }

        // Collision detection is handled by physics.add.collider (registered in create)

        // Check if any monster reached the left edge
        const monsters = this.monsters.getChildren().slice();
        for (const monster of monsters) {
            if (monster && monster.active && monster.x < 0) {
                this.lives--;
                monster.destroy();
                // Notify wave manager only for regular monsters (wrong monsters are not part of wave count)
                if (monster.difficulty !== 'wrong') {
                    this.waveManager.onMonsterKilled();
                }

                // Check for game over
                if (this.lives <= 0) {
                    this.gameOver();
                    return;
                }
            }
        }

        // Update HUD with wave info
        const waveInfo = this.waveManager ? {
            wave: this.waveManager.waveNumber,
            remaining: this.waveManager.monstersPerWave - this.waveManager.monstersKilled,
            totalKills: this.getTotalKills(),
            questionsAnswered: this.questionsAnswered
        } : null;
        this.hud.update(this.score, this.lives, waveInfo);
    }

    gameOver() {
        // Store final score
        this.registry.set('finalScore', this.score);

        if (this.scene.isActive('PauseScene')) {
            this.scene.stop('PauseScene');
        }

        // Clean up
        if (this.waveManager) {
            this.waveManager.destroy();
        }

        // Transition to game over scene
        this.scene.start('GameOverScene');
    }

    handleShutdown() {
        this.releaseVoice();
        this.events.off('waveChanged', this.onWaveChanged, this);
        this.events.off('clusterAutoExplode', this.handleClusterAutoExplode, this);
        this.events.off('answerSubmitted', this.handleAnswerSubmit, this);
        this.events.off('togglePauseRequested', this.togglePause, this);

        if (this.input && this.input.keyboard) {
            this.input.keyboard.off('keydown-ESC', this.togglePause, this);
        }
    }

    handleProjectileMonsterCollision(projectile, monster) {
        // Safety checks
        if (!projectile.active || !monster.active) return;

        // Check if this is a cluster projectile
        if (projectile.projectileType === 'cluster') {
            // Spawn cluster explosion with particle burst and sub-projectiles
            this.spawnClusterExplosion(projectile, monster);
            projectile.destroy();
            return;
        }

        // Get damage from projectile (reads from config-based damage)
        const damage = projectile.getDamage();

        // Deal damage to monster
        const died = monster.takeDamage(damage);
        if (died) {
            this.score += POINTS[monster.difficulty];
            this.totalMonstersKilled++;
            // Only notify wave manager for regular monsters (wrong monsters don't count toward wave)
            if (monster.difficulty !== 'wrong') {
                this.waveManager.onMonsterKilled();
            }
        }

        // Projectile is destroyed on hit
        projectile.destroy();
    }

    /**
     * Spawn cluster explosion effect and sub-projectiles at the monster's position.
     * @param {ClusterProjectile} clusterProjectile - The cluster projectile that hit
     * @param {Monster} monster - The monster that was hit
     */
    spawnClusterExplosion(clusterProjectile, monster) {
        const clusterConfig = clusterProjectile.getClusterConfig();
        const count = clusterConfig.count;
        const damage = clusterConfig.damage;
        const speed = clusterConfig.speed;

        // Create particle burst effect
        this.createClusterParticles(monster.x, monster.y);

        // Spawn sub-projectiles in a radial pattern
        const angleStep = (Math.PI * 2) / count;

        for (let i = 0; i < count; i++) {
            const angle = i * angleStep;
            const velocityX = Math.cos(angle) * speed;
            const velocityY = Math.sin(angle) * speed;

            // Create sub-projectile using standard bullet type with cluster damage
            const subProjectile = createProjectile(
                this,
                monster.x,
                monster.y,
                {
                    type: 'bullet',
                    damage: damage,
                    projectileSpeed: speed
                },
                'easy', // Sub-projectiles are green like easy turret bullets
                velocityX,
                velocityY
            );

            this.projectiles.add(subProjectile);
        }
    }

    /**
     * Handle cluster projectile auto-explosion when it reaches halfway across the map.
     * @param {ClusterProjectile} clusterProjectile - The cluster projectile that triggered auto-explosion
     */
    handleClusterAutoExplode(clusterProjectile) {
        if (!clusterProjectile.active) return;

        const clusterConfig = clusterProjectile.getClusterConfig();
        const count = clusterConfig.count;
        const damage = clusterConfig.damage;
        const speed = clusterConfig.speed;

        // Use the projectile's current position for explosion
        const explosionX = clusterProjectile.x;
        const explosionY = clusterProjectile.y;

        // Create particle burst effect at projectile position
        this.createClusterParticles(explosionX, explosionY);

        // Spawn sub-projectiles in a radial pattern
        const angleStep = (Math.PI * 2) / count;

        for (let i = 0; i < count; i++) {
            const angle = i * angleStep;
            const velocityX = Math.cos(angle) * speed;
            const velocityY = Math.sin(angle) * speed;

            // Create sub-projectile using standard bullet type with cluster damage
            const subProjectile = createProjectile(
                this,
                explosionX,
                explosionY,
                {
                    type: 'bullet',
                    damage: damage,
                    projectileSpeed: speed
                },
                'easy', // Sub-projectiles are green like easy turret bullets
                velocityX,
                velocityY
            );

            this.projectiles.add(subProjectile);
        }

        // Destroy the cluster projectile
        clusterProjectile.destroy();
    }

    /**
     * Get total monsters killed across all waves
     */
    getTotalKills() {
        return this.totalMonstersKilled;
    }

    /**
     * Create particle burst effect at the cluster explosion location.
     * @param {number} x - X position
     * @param {number} y - Y position
     */
    createClusterParticles(x, y) {
        // Create a simple particle burst using graphics
        const particleCount = 12;
        const colors = [0x9966ff, 0xbb88ff, 0xddaaff]; // Purple variations

        for (let i = 0; i < particleCount; i++) {
            const angle = (i / particleCount) * Math.PI * 2;
            const speed = Phaser.Math.Between(100, 200);
            const color = Phaser.Utils.Array.GetRandom(colors);

            // Create a small circle as a particle
            const particle = this.add.circle(x, y, 4, color);
            particle.setDepth(10);

            // Animate the particle outward and fade
            this.tweens.add({
                targets: particle,
                x: x + Math.cos(angle) * 60,
                y: y + Math.sin(angle) * 60,
                alpha: 0,
                scale: 0.5,
                duration: 300,
                ease: 'Power2',
                onComplete: () => {
                    particle.destroy();
                }
            });
        }

        // Add a central flash
        const flash = this.add.circle(x, y, 20, 0xffffff, 0.8);
        flash.setDepth(9);
        this.tweens.add({
            targets: flash,
            scale: 2,
            alpha: 0,
            duration: 200,
            ease: 'Power2',
            onComplete: () => {
                flash.destroy();
            }
        });
    }

    /**
     * Remove a tower and recreate the tower slot at its position.
     * Called when a tower's upgrades all expire and it downgrades below base level.
     */
    removeTowerAndCreateSlot(tower) {
        const laneIndex = tower.lane;
        const slotIndex = tower.slotIndex;
        const difficulty = tower.difficulty;
        const x = TOWER_SLOTS_X[slotIndex];
        const y = LANES[laneIndex];

        // Clear the slot reference
        this.slots[laneIndex][slotIndex] = null;

        // Destroy the tower
        tower.destroy();

        // Create a new tower slot with a fresh problem
        const towerSlot = new TowerSlot(this, x, y, laneIndex, slotIndex, difficulty);
        const problem = this.mathsManager.generateProblemForDifficulty(difficulty);
        towerSlot.setProblem(problem);

        this.towerSlots[laneIndex][slotIndex] = towerSlot;

        console.log(`Tower removed at lane ${laneIndex}, slot ${slotIndex} - slot recreated`);
    }

    handleAnswerSubmit(answer, confident = false) {
        if (this.isPaused) return;
        console.log('Answer submitted:', answer);

        // Don't process empty answers
        if (answer === null || answer === undefined || answer === '' || String(answer).trim() === '') {
            console.log('Empty answer, ignoring');
            return;
        }

        let anyCorrect = false;
        let anyQuestionsDisplayed = false;
        let penalise = !this.voice || confident;
        const alternative = this.voice ? similarNumber(answer) : null;
        const check = problem => {
            if (alternative !== null && Number(problem.answer) === alternative) penalise = false;
            return this.mathsManager.checkAnswer(problem, answer);
        };
        // One answer can solve multiple visible questions, never the next one
        // assigned to a tower that this same answer just created.
        const towers = this.towers.getChildren().slice();

        // First, check answer against tower slots (to spawn new towers)
        // Only check visible columns
        for (let laneIndex = 0; laneIndex < LANES.length; laneIndex++) {
            for (let slotIndex = 0; slotIndex < this.visibleColumns; slotIndex++) {
                const towerSlot = this.towerSlots[laneIndex][slotIndex];

                if (towerSlot && towerSlot.problem) {
                    anyQuestionsDisplayed = true;
                    const isCorrect = check(towerSlot.problem);

                    if (isCorrect) {
                        anyCorrect = true;

                        const x = TOWER_SLOTS_X[slotIndex];
                        const y = LANES[laneIndex];
                        const difficulty = towerSlot.difficulty;

                        // Destroy the tower slot
                        towerSlot.destroy();
                        this.towerSlots[laneIndex][slotIndex] = null;

                        // Create the actual tower using factory (polymorphic based on difficulty)
                        const tower = createTower(this, x, y, laneIndex, slotIndex, difficulty);
                        tower.activate(); // Tower starts active immediately

                        // Assign a new problem to the tower
                        const newProblem = this.mathsManager.generateProblemForDifficulty(difficulty);
                        tower.setProblem(newProblem);

                        this.towers.add(tower);
                        this.slots[laneIndex][slotIndex] = tower;

                        console.log('Tower spawned at lane', laneIndex, 'slot', slotIndex);

                        // Visual feedback
                        this.tweens.add({
                            targets: tower,
                            scaleX: 1.3,
                            scaleY: 1.3,
                            duration: 100,
                            yoyo: true
                        });
                    }
                }
            }
        }

        // Then, check answer against existing towers (to boost fire rate)
        console.log('Checking against', towers.length, 'towers');

        for (const tower of towers) {
            try {
                if (tower.problem) {
                    anyQuestionsDisplayed = true;
                    console.log('Checking tower problem:', tower.problem.expression, 'answer:', tower.problem.answer);
                    const isCorrect = check(tower.problem);
                    console.log('Is correct:', isCorrect);

                    if (isCorrect) {
                        anyCorrect = true;

                        // Apply upgrade using config-driven upgrade path
                        const upgraded = tower.applyUpgrade();

                        if (upgraded) {
                            console.log(`Tower upgraded! Level: ${tower.upgradeLevel}, Stats:`, tower.stats);
                        } else {
                            console.log('Tower at max level, no upgrade applied');
                        }

                        // Assign new problem
                        const newProblem = this.mathsManager.generateProblemForDifficulty(tower.difficulty);
                        tower.setProblem(newProblem);
                        console.log('New problem assigned:', newProblem.expression);

                        // Visual feedback - pulse effect on the problem text
                        this.tweens.add({
                            targets: tower.problemText,
                            scaleX: 1.3,
                            scaleY: 1.3,
                            duration: 100,
                            yoyo: true
                        });
                    }
                }
            } catch (e) {
                console.error('Error checking answer:', e);
            }
        }

        console.log('Any correct:', anyCorrect, 'Any questions displayed:', anyQuestionsDisplayed);
        // Increment questions answered if any were correct
        if (anyCorrect) {
            this.questionsAnswered++;
            // Note: we do NOT reset wrong answer count - it accumulates globally
        } else if (anyQuestionsDisplayed && penalise) {
            // Only spawn wrong monsters if there were questions to answer
            // and the answer didn't match ANY of them
            this.handleWrongAnswer();
        }
        if (this.voice) this.showHeard(answer, anyCorrect ? '✓' : penalise && anyQuestionsDisplayed ? '✗' : '?');
        else this.inputBox.flash(anyCorrect);
    }

    /**
     * Handle a wrong answer by spawning wrong monsters with escalation.
     * Wrong answers per wave determine the escalation level.
     */
    handleWrongAnswer() {
        this.totalWrongAnswers++;

        // Get escalation config (clamp to max level)
        const escalationIndex = Math.min(
            this.totalWrongAnswers - 1,
            WRONG_MONSTER.escalation.length - 1
        );
        const escalation = WRONG_MONSTER.escalation[escalationIndex];

        console.log(`Wrong answer #${this.totalWrongAnswers}: Spawning ${escalation.count} wrong monsters at ${escalation.speedMultiplier}x speed`);

        // Spawn monsters with configured delays
        for (let i = 0; i < escalation.count; i++) {
            const angle = escalation.angles[i];
            const delay = escalation.delays[i];
            const speedMultiplier = escalation.speedMultiplier;
            const health = escalation.health;

            if (delay === 0) {
                this.spawnWrongMonster(angle, speedMultiplier, health);
            } else {
                this.time.delayedCall(delay, () => {
                    this.spawnWrongMonster(angle, speedMultiplier, health);
                });
            }
        }
    }

    /**
     * Spawn a wrong monster at a random Y position moving at the specified angle.
     * @param {number} angleDegrees - The angle of movement (0 = straight left, positive = downward)
     * @param {number} wrongSpeedMultiplier - The speed multiplier specific to this wrong monster type
     * @param {number} health - The health of this wrong monster
     */
    spawnWrongMonster(angleDegrees, wrongSpeedMultiplier = 2.0, health = 3) {
        // Pick a random Y position within game area, avoiding edges
        const margin = 60;  // Keep away from top/bottom initially
        const y = Phaser.Math.Between(margin, GAME_AREA_HEIGHT - margin);

        // Spawn from right edge
        const x = this.scale.width + 20;

        // Create wrong monster with game difficulty speed multiplier, wrong monster speed multiplier, and health
        const wrongMonster = new WrongMonster(
            this,
            x,
            y,
            angleDegrees,
            this.difficultySettings.speedMultiplier,
            wrongSpeedMultiplier,
            health
        );

        this.monsters.add(wrongMonster);

        console.log(`Wrong monster spawned at y=${y} with angle ${angleDegrees}°`);
    }
}
