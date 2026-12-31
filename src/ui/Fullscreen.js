// Fullscreen the whole document so menus, voice prompts and the keyboard
// overlay stay visible when Phaser switches scenes.
export function setupFullscreen(button, report) {
    const root = document.documentElement;
    const active = () => document.fullscreenElement || document.webkitFullscreenElement;
    const update = () => {
        button.textContent = active() ? 'Exit full screen' : 'Full screen';
    };
    button.onclick = async () => {
        const enter = root.requestFullscreen || root.webkitRequestFullscreen;
        if (!enter) {
            report(/iPhone|iPod/.test(navigator.userAgent)
                ? 'For full screen, use Safari’s Share menu, then Add to Home Screen and open as a web app.'
                : 'Full screen is unavailable in this browser.');
            return;
        }
        try {
            if (active()) await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
            else await enter.call(root);
        } catch {
            report('Full screen was blocked. Try opening the game directly in your browser.');
        }
    };
    update();
    button.hidden = false;
    document.addEventListener('fullscreenchange', update);
    document.addEventListener('webkitfullscreenchange', update);
    return () => {
        button.hidden = true;
        button.onclick = null;
        document.removeEventListener('fullscreenchange', update);
        document.removeEventListener('webkitfullscreenchange', update);
    };
}
