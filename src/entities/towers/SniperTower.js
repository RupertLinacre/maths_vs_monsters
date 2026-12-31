import Tower from '../Tower.js';
import { createProjectile } from '../projectiles/ProjectileFactory.js';

/**
 * SniperTower - fires a single high-speed projectile at the closest enemy.
 * Upgrades increase damage and projectile speed.
 */
export default class SniperTower extends Tower {
    constructor(scene, x, y, lane, slotIndex, difficulty = 'hard') {
        super(scene, x, y, lane, slotIndex, difficulty);
    }

    /**
     * Find the closest active monster to this tower.
     * @param {Phaser.GameObjects.Group} monstersGroup - The monsters group
     * @returns {Monster|null} The closest monster or null if none exist
     */
    findTarget(monstersGroup) {
        if (!monstersGroup) return null;

        const monsters = monstersGroup.getChildren();
        let closestMonster = null;
        let closestDistance = Infinity;

        for (const monster of monsters) {
            if (!monster.active) continue;

            const distance = Math.hypot((monster.x - this.x) / this.scene.laneScale, monster.y - this.y);

            // Check if within range and closer than current closest
            if (distance <= this.stats.range && distance < closestDistance) {
                closestDistance = distance;
                closestMonster = monster;
            }
        }

        return closestMonster;
    }

    /**
     * Fire a high-speed projectile at the closest enemy.
     * If no target, fires straight ahead.
     * @param {Phaser.Scene} scene - The game scene
     */
    fire(scene) {
        const config = this.getProjectileConfig();
        const speed = config.projectileSpeed;

        // Find closest target
        const target = this.findTarget(scene.monsters);

        let velocityX, velocityY;

        if (target) {
            // GameScene scales horizontal velocity when it adds the shot.
            const angle = Math.atan2(target.y - this.y, (target.x - this.x) / scene.laneScale);

            velocityX = Math.cos(angle) * speed;
            velocityY = Math.sin(angle) * speed;
        } else {
            // No target - fire straight to the right
            velocityX = speed;
            velocityY = 0;
        }

        const projectile = createProjectile(
            scene,
            this.x + 30, // Start slightly to the right of tower
            this.y,
            config,
            this.difficulty,
            velocityX,
            velocityY
        );

        scene.projectiles.add(projectile);
        this.head.playShot(projectile.body.velocity.angle());
    }
}
