// Classify the device once per screen, independent of the browser window size.
// iPads can request desktop sites, and an Android tablet can have a keyboard.
export function isPhone(browser = navigator, display = screen,
    coarse = globalThis.matchMedia?.('(pointer: coarse)').matches ?? false) {
    const ua = browser.userAgent;
    if (/iPad|Tablet/i.test(ua)) return false;
    if (/iPhone|iPod|Windows Phone/i.test(ua)) return true;
    if (/Android/i.test(ua)) return /Mobile/i.test(ua);
    return (browser.maxTouchPoints > 0 || coarse) && Math.min(display.width, display.height) < 600;
}

export function needsLandscape() {
    return isPhone() && matchMedia('(orientation: portrait)').matches;
}

// Keep five lanes at their original height. Wider screens get longer lanes.
// The minimum fits the HUD, voice feedback and controls on shorter phones.
export function phoneBoardWidth(width, height, baseWidth, baseHeight) {
    return Math.max(baseWidth, Math.round(baseHeight * width / height));
}

// Stop the mic even if permission or a model download is still pending.
export function onInterruption(callback) {
    const portrait = matchMedia('(orientation: portrait)');
    const check = () => {
        if (document.hidden || needsLandscape()) callback();
    };
    portrait.addEventListener('change', check);
    document.addEventListener('visibilitychange', check);
    return () => {
        portrait.removeEventListener('change', check);
        document.removeEventListener('visibilitychange', check);
    };
}
