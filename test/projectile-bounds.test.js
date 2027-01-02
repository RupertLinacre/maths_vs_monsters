import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_AREA_HEIGHT, PROJECTILE } from '../src/config.js';
import { updateProjectileBounds } from '../src/entities/projectiles/bounds.js';

function makeProjectile() {
    return {
        x: 300,
        y: 100,
        body: { velocity: { x: 15, y: -300 } },
        scene: { scale: { width: 1200 } },
        bounceCount: 0,
        maxBounces: PROJECTILE.maxBounces,
        destroy() {
            // Match Phaser's synchronous cleanup on the final bounce.
            assert.ok(this.scene, 'projectile destroyed twice');
            this.scene = undefined;
            this.body = undefined;
        }
    };
}

for (const edge of ['top', 'bottom']) {
    test('projectile stops updating on its final bounce at the ' + edge, () => {
        const shot = makeProjectile();
        const top = edge === 'top';
        shot.bounceCount = shot.maxBounces - 1;
        shot.y = top ? 0 : GAME_AREA_HEIGHT;
        updateProjectileBounds(shot);
        assert.equal(shot.bounceCount, shot.maxBounces);
        assert.equal(shot.scene, undefined);
    });
}

test('earlier bounces reflect only vertical velocity at the play area edges', () => {
    const shot = makeProjectile();
    const radius = PROJECTILE.size / 2;
    shot.y = radius;
    updateProjectileBounds(shot);
    assert.deepEqual(shot.body.velocity, { x: 15, y: 300 });
    shot.y = GAME_AREA_HEIGHT + 1;
    updateProjectileBounds(shot);
    assert.equal(shot.y, GAME_AREA_HEIGHT - radius);
    assert.deepEqual(shot.body.velocity, { x: 15, y: -300 });
    assert.equal(shot.bounceCount, 2);
});

test('horizontal cleanup uses the current board width and the 50 pixel margin', () => {
    const shot = makeProjectile();
    shot.scene.scale.width = 1500;
    shot.x = 1550;
    updateProjectileBounds(shot);
    assert.ok(shot.scene);
    shot.scene.scale.width = 1200;
    updateProjectileBounds(shot);
    assert.equal(shot.scene, undefined);
});
