import { GAME_AREA_HEIGHT, PROJECTILE } from '../../config.js';

const radius = PROJECTILE.size / 2;

export function updateProjectileBounds(projectile) {
    const hitTop = projectile.y <= radius;
    if (hitTop || projectile.y >= GAME_AREA_HEIGHT - radius) {
        projectile.y = hitTop ? radius : GAME_AREA_HEIGHT - radius;
        const velocity = projectile.body.velocity;
        velocity.y = hitTop ? Math.abs(velocity.y) : -Math.abs(velocity.y);
        projectile.bounceCount++;

        // Phaser clears scene and body during destroy. Stop before reading the board width.
        if (projectile.bounceCount >= projectile.maxBounces) {
            projectile.destroy();
            return;
        }
    }

    if (projectile.x < -50 || projectile.x > projectile.scene.scale.width + 50) {
        projectile.destroy();
    }
}
