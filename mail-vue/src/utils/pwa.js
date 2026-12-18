import { ref, computed } from 'vue';

const DISMISS_STORAGE_KEY = 'pwa-install-dismissed-at';
const DISMISS_DURATION_MS = 30 * 24 * 60 * 60 * 1000;

function detectStandalone() {
    if (typeof window === 'undefined') return false;
    const displayStandalone = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches;
    const iosStandalone = window.navigator && window.navigator.standalone === true;
    return Boolean(displayStandalone || iosStandalone);
}

function detectIos() {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    if (/iPad|iPhone|iPod/i.test(ua)) return true;
    // iPadOS 13+ desktop mode reports MacIntel with touch points
    return navigator.platform === 'MacIntel' && Number(navigator.maxTouchPoints || 0) > 1;
}

function detectIosVersion() {
    if (typeof navigator === 'undefined') return null;
    const ua = navigator.userAgent || '';
    const match = ua.match(/OS (\d+)[._](\d+)/i);
    if (!match) return null;
    const major = parseInt(match[1], 10);
    const minor = parseInt(match[2], 10);
    if (Number.isNaN(major) || Number.isNaN(minor)) return null;
    return major + minor / 10;
}

function isDismissedRecently() {
    try {
        const raw = localStorage.getItem(DISMISS_STORAGE_KEY);
        if (!raw) return false;
        const ts = Number(raw);
        if (!Number.isFinite(ts) || ts <= 0) return false;
        return Date.now() - ts < DISMISS_DURATION_MS;
    } catch {
        return false;
    }
}

export const isStandalone = ref(detectStandalone());
export const isIos = ref(detectIos());
export const iosVersion = ref(detectIosVersion());
export const deferredPrompt = ref(null);
export const installDismissed = ref(isDismissedRecently());
export const needRefresh = ref(false);

export const canPromptInstall = computed(() => Boolean(deferredPrompt.value) && !isStandalone.value);

export const isIosUnsupportedPush = computed(() => {
    return isIos.value && iosVersion.value !== null && iosVersion.value < 16.4;
});

export const isIosNeedsInstallForPush = computed(() => {
    return isIos.value && !isIosUnsupportedPush.value && !isStandalone.value;
});

export const canShowInstallBanner = computed(() => {
    if (isStandalone.value || installDismissed.value) return false;
    return canPromptInstall.value || isIos.value;
});

export const canShowInstallCard = computed(() => {
    if (isStandalone.value) return false;
    return canPromptInstall.value || isIos.value;
});

let initialized = false;
let refreshingOnControllerChange = false;
let waitingRegistration = null;

function trackRegistration(reg) {
    if (!reg) return;
    waitingRegistration = reg;
    if (reg.waiting && navigator.serviceWorker.controller) {
        needRefresh.value = true;
    }
    reg.addEventListener('updatefound', () => {
        const newWorker = reg.installing;
        if (!newWorker) return;
        newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                waitingRegistration = reg;
                needRefresh.value = true;
            }
        });
    });
}

export function initPwa() {
    if (initialized || typeof window === 'undefined') return;
    initialized = true;

    const refreshEnv = () => {
        isStandalone.value = detectStandalone();
        isIos.value = detectIos();
        iosVersion.value = detectIosVersion();
    };
    refreshEnv();

    if (window.matchMedia) {
        const mql = window.matchMedia('(display-mode: standalone)');
        const onChange = () => {
            isStandalone.value = detectStandalone();
        };
        if (mql.addEventListener) {
            mql.addEventListener('change', onChange);
        } else if (mql.addListener) {
            mql.addListener(onChange);
        }
    }

    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferredPrompt.value = e;
    });

    window.addEventListener('appinstalled', () => {
        deferredPrompt.value = null;
        isStandalone.value = true;
    });

    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.addEventListener('controllerchange', () => {
            if (refreshingOnControllerChange) {
                refreshingOnControllerChange = false;
                window.location.reload();
            }
        });

        const checkSw = async () => {
            try {
                const reg = await navigator.serviceWorker.getRegistration();
                if (reg) trackRegistration(reg);
            } catch {
                // ignore SW inspection errors
            }
        };

        if (document.readyState === 'complete') {
            checkSw();
        } else {
            window.addEventListener('load', checkSw, { once: true });
        }
    }
}

export async function triggerInstall() {
    const promptEvent = deferredPrompt.value;
    if (!promptEvent) return false;
    try {
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        deferredPrompt.value = null;
        if (choice?.outcome === 'accepted') {
            isStandalone.value = true;
            return true;
        }
    } catch {
        // ignore user cancellation or unsupported prompt
    }
    return false;
}

export function dismissInstallBanner() {
    installDismissed.value = true;
    try {
        localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now()));
    } catch {
        // ignore storage failures
    }
}

export async function applySwUpdate() {
    needRefresh.value = false;
    if (!('serviceWorker' in navigator)) {
        window.location.reload();
        return;
    }
    try {
        const reg = waitingRegistration || (await navigator.serviceWorker.getRegistration());
        if (reg?.waiting) {
            refreshingOnControllerChange = true;
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
            return;
        }
    } catch {
        // fallback below
    }
    window.location.reload();
}

initPwa();
