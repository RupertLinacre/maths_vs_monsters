import { CANVAS_WIDTH, CANVAS_HEIGHT } from '../config.js';

// Keep the original menu coordinates centered over a variable-width board.
export function centerOverlay(scene, color, alpha, depth) {
    const x = CANVAS_WIDTH / 2;
    const y = CANVAS_HEIGHT / 2;
    const overlay = scene.add.rectangle(x, y, CANVAS_WIDTH, CANVAS_HEIGHT, color, alpha).setDepth(depth);
    const center = () => {
        scene.cameras.main.centerOn(x, y);
        overlay.displayWidth = scene.scale.width;
    };
    center();
    scene.scale.on('resize', center);
    scene.events.once('shutdown', () => scene.scale.off('resize', center));
    return overlay;
}
