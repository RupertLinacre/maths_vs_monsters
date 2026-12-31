import Phaser from 'phaser';
import { TOWER } from '../config.js';

// Each row of the turret sheet is a base, resting head and firing head.
// The same row in bursts contains twelve frames anchored at the muzzle.
export const GUNS = {
    easy:    { row: 0, barrel: 25, recoil: 5 },
    medium:  { row: 1, barrel: 26, recoil: 6 },
    hard:    { row: 2, barrel: 26, recoil: 8 },
    cluster: { row: 3, barrel: 18, recoil: 4 }
};

const BURST_FRAMES = 12;
const FRAME_MS = 36;

export default class TurretHead extends Phaser.GameObjects.Image {
    constructor(scene, x, y, gun) {
        super(scene, x, y - 5, 'turrets', gun.row * 3 + 1);
        this.gun = gun;
        this.pivotX = x;
        this.pivotY = this.y;
        this.age = 0;
        this.setDisplaySize(TOWER.size, TOWER.size).setOrigin(0.375, 0.5);
        scene.add.existing(this);
        this.burst = scene.add.image(0, 0, 'bursts')
            .setOrigin(0.25, 0.5).setDisplaySize(64, 64).setVisible(false);
    }

    // Angle is measured on the visible board, after scaling horizontal speeds.
    fire(angle = 0) {
        const dx = Math.cos(angle);
        const dy = Math.sin(angle);
        const x = this.pivotX + this.gun.barrel * dx;
        const y = this.pivotY + this.gun.barrel * dy;

        // A fully upgraded sprout can shoot every frame. Let the recoil finish
        // between visual bursts without ever throttling its projectiles.
        if (!this.burst.visible || this.age >= 145) {
            this.age = 0;
            this.setRotation(angle).setFlipY(dx < 0);
            this.burst.setPosition(x, y).setRotation(angle).setVisible(true);
            this.renderShot();
        }
        return { x: x + 5 * dx, y: y + 5 * dy };
    }

    preUpdate(time, delta) {
        if (!this.burst.visible) return;
        this.age += delta;
        this.renderShot();
    }

    renderShot() {
        const frame = Math.floor(this.age / FRAME_MS);
        if (frame < BURST_FRAMES) this.burst.setFrame(this.gun.row * BURST_FRAMES + frame);
        else this.burst.setVisible(false);

        this.setFrame(this.gun.row * 3 + (frame < 3 ? 2 : 1));
        // Fast kick followed by a slower spring return. Only the head moves.
        const t = Math.min(this.age / 180, 1);
        const kick = this.gun.recoil * Math.sin(Math.PI * Math.sqrt(t)) * (1 - t);
        this.setPosition(this.pivotX - kick * Math.cos(this.rotation),
            this.pivotY - kick * Math.sin(this.rotation));
    }

    destroy(fromScene) {
        this.burst.destroy();
        super.destroy(fromScene);
    }
}
