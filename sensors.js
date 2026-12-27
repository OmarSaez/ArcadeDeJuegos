/**
 * ARCADE DE OMAR - MÓDULO UNIVERSAL DE SENSORES MÓVILES (iOS & Android)
 * Sin dependencias externas.
 * Uso en cualquier juego:
 *   <script src="../../sensors.js"></script> (o "sensors.js" en la raíz)
 *
 * Capacidades:
 *   - Detección de soporte y contexto seguro (HTTPS)
 *   - Permisos unificados para iOS 13+ y Android (orientación y movimiento)
 *   - Giroscopio / Inclinación calibrable (tilt) con zona muerta y suavizado
 *   - Acelerómetro / Detección de sacudida (shake) con filtro de gravedad
 *   - Brújula / Rumbo (compass)
 *   - Vibración háptica segura (presets y patrones)
 *   - Screen Wake Lock con reactivación automática al volver a la pestaña
 */
(function (global) {
    // --- ESTADO INTERNO ---
    let tiltActive = false;
    let tiltListenerBound = false;
    let tiltCalibrated = false;
    let baseBeta = 45;
    let baseGamma = 0;
    let tiltConfig = {
        maxAngle: 45,
        deadzone: 2.5,
        smoothing: 1,
        adaptOrientation: false,
        onTilt: null
    };
    let tiltState = {
        x: 0,
        y: 0,
        nx: 0,
        ny: 0,
        rawBeta: null,
        rawGamma: null,
        alpha: null,
        calibrated: false,
        active: false
    };

    let shakeActive = false;
    let shakeListenerBound = false;
    let shakeConfig = {
        threshold: 13,
        cooldownMs: 700,
        minPeaks: 2,
        windowMs: 600,
        onMotion: null,
        onShake: null
    };
    let gravity = { x: 0, y: 0, z: 0, initialized: false };
    let shakePeaks = [];
    let lastShakeAt = 0;
    let smoothedEnergy = 0;

    let compassActive = false;
    let compassEventName = null;
    let compassCallback = null;

    let wakeLockSentinel = null;
    let wakeLockWanted = false;
    let wakeLockVisibilityBound = false;

    const VIBRATE_PRESETS = {
        tap: 12,
        light: 20,
        medium: 40,
        heavy: 75,
        double: [25, 45, 25],
        success: [25, 40, 50],
        error: [60, 40, 60],
        dice: [15, 25, 18, 30, 12]
    };

    // --- UTILIDADES ---
    function clamp(val, min, max) {
        return Math.max(min, Math.min(max, val));
    }

    function getScreenAngle() {
        if (global.screen && global.screen.orientation && typeof global.screen.orientation.angle === 'number') {
            return global.screen.orientation.angle;
        }
        if (typeof global.orientation === 'number') {
            return global.orientation;
        }
        return 0;
    }

    function normalizeTypes(types) {
        if (types === undefined || types === null || types === 'all') {
            return ['orientation', 'motion'];
        }
        if (typeof types === 'string') {
            return [types];
        }
        if (Array.isArray(types)) {
            return types;
        }
        return ['orientation', 'motion'];
    }

    function handleDeviceOrientation(event) {
        if (!tiltActive) return;
        if (typeof event.gamma !== 'number' || typeof event.beta !== 'number') return;

        // Calibrar ángulo base la primera vez (se adapta a cómo sostiene el teléfono el jugador)
        if (!tiltCalibrated) {
            baseGamma = event.gamma;
            baseBeta = event.beta;
            tiltCalibrated = true;
        }

        let dx = event.gamma - baseGamma;
        let dy = event.beta - baseBeta;

        if (tiltConfig.adaptOrientation) {
            const angle = ((getScreenAngle() % 360) + 360) % 360;
            const origX = dx;
            const origY = dy;
            if (angle === 90) {
                dx = -origY;
                dy = origX;
            } else if (angle === 270) {
                dx = origY;
                dy = -origX;
            } else if (angle === 180) {
                dx = -origX;
                dy = -origY;
            }
        }

        const maxA = tiltConfig.maxAngle;
        dx = clamp(dx, -maxA, maxA);
        dy = clamp(dy, -maxA, maxA);

        const dz = tiltConfig.deadzone;
        const targetX = Math.abs(dx) > dz ? dx : 0;
        const targetY = Math.abs(dy) > dz ? dy : 0;

        const s = clamp(tiltConfig.smoothing, 0.01, 1);
        tiltState.x = tiltState.x + (targetX - tiltState.x) * s;
        tiltState.y = tiltState.y + (targetY - tiltState.y) * s;
        tiltState.nx = maxA > 0 ? clamp(tiltState.x / maxA, -1, 1) : 0;
        tiltState.ny = maxA > 0 ? clamp(tiltState.y / maxA, -1, 1) : 0;
        tiltState.rawBeta = event.beta;
        tiltState.rawGamma = event.gamma;
        tiltState.alpha = typeof event.alpha === 'number' ? event.alpha : null;
        tiltState.calibrated = true;
        tiltState.active = true;

        if (typeof tiltConfig.onTilt === 'function') {
            tiltConfig.onTilt(Object.assign({}, tiltState));
        }
    }

    function handleDeviceMotion(event) {
        if (!shakeActive) return;

        let ax = 0;
        let ay = 0;
        let az = 0;
        const acc = event.acceleration;
        const accG = event.accelerationIncludingGravity;

        if (acc && typeof acc.x === 'number' && typeof acc.y === 'number' && typeof acc.z === 'number') {
            ax = acc.x;
            ay = acc.y;
            az = acc.z;
        } else if (accG && typeof accG.x === 'number' && typeof accG.y === 'number' && typeof accG.z === 'number') {
            // Filtro paso-bajo simple para aislar la gravedad en dispositivos sin aceleración lineal
            if (!gravity.initialized) {
                gravity.x = accG.x;
                gravity.y = accG.y;
                gravity.z = accG.z;
                gravity.initialized = true;
            } else {
                gravity.x = 0.8 * gravity.x + 0.2 * accG.x;
                gravity.y = 0.8 * gravity.y + 0.2 * accG.y;
                gravity.z = 0.8 * gravity.z + 0.2 * accG.z;
            }
            ax = accG.x - gravity.x;
            ay = accG.y - gravity.y;
            az = accG.z - gravity.z;
        } else {
            return;
        }

        const magnitude = Math.sqrt(ax * ax + ay * ay + az * az);
        const now = Date.now();
        const rawEnergy = shakeConfig.threshold > 0 ? clamp(magnitude / (shakeConfig.threshold * 1.4), 0, 1) : 0;
        smoothedEnergy = smoothedEnergy * 0.65 + rawEnergy * 0.35;
        const shaking = magnitude >= shakeConfig.threshold;

        if (typeof shakeConfig.onMotion === 'function') {
            shakeConfig.onMotion({
                magnitude,
                energy: smoothedEnergy,
                shaking,
                ax,
                ay,
                az
            });
        }

        // Limpiar picos fuera de la ventana temporal
        const cutoff = now - shakeConfig.windowMs;
        while (shakePeaks.length > 0 && shakePeaks[0] < cutoff) {
            shakePeaks.shift();
        }

        if (shaking) {
            shakePeaks.push(now);
            if (shakePeaks.length >= shakeConfig.minPeaks && now - lastShakeAt >= shakeConfig.cooldownMs) {
                const peaks = shakePeaks.length;
                lastShakeAt = now;
                shakePeaks = [];
                if (typeof shakeConfig.onShake === 'function') {
                    shakeConfig.onShake({
                        magnitude,
                        peaks,
                        timestamp: now
                    });
                }
            }
        }
    }

    function handleCompassEvent(event) {
        if (!compassActive || typeof compassCallback !== 'function') return;

        let heading = null;
        let accuracy = null;

        if (typeof event.webkitCompassHeading === 'number' && !isNaN(event.webkitCompassHeading)) {
            heading = event.webkitCompassHeading;
            accuracy = typeof event.webkitCompassAccuracy === 'number' ? event.webkitCompassAccuracy : null;
        } else if (typeof event.alpha === 'number' && !isNaN(event.alpha)) {
            heading = (360 - event.alpha) % 360;
        }

        if (heading !== null) {
            heading = ((heading % 360) + 360) % 360;
            compassCallback({ heading, accuracy });
        }
    }

    function handleVisibilityForWakeLock() {
        if (wakeLockWanted && global.document && global.document.visibilityState === 'visible') {
            acquireWakeLockSentinel();
        }
    }

    async function acquireWakeLockSentinel() {
        if (!ArcadeSensors.supportsWakeLock()) return false;
        try {
            const sentinel = await global.navigator.wakeLock.request('screen');
            wakeLockSentinel = sentinel;
            if (sentinel && typeof sentinel.addEventListener === 'function') {
                sentinel.addEventListener('release', () => {
                    if (wakeLockSentinel === sentinel) {
                        wakeLockSentinel = null;
                    }
                });
            }
            return true;
        } catch (err) {
            return false;
        }
    }

    const ArcadeSensors = {
        // --- 1. DETECCIÓN Y CAPACIDADES ---
        isMobile() {
            const hasTouch = 'ontouchstart' in global;
            const maxTouch = global.navigator && typeof global.navigator.maxTouchPoints === 'number'
                ? global.navigator.maxTouchPoints
                : 0;
            return hasTouch || maxTouch > 0;
        },

        isSecureContext() {
            return !!global.isSecureContext;
        },

        supportsOrientation() {
            return typeof global.DeviceOrientationEvent !== 'undefined';
        },

        supportsMotion() {
            return typeof global.DeviceMotionEvent !== 'undefined';
        },

        supportsVibration() {
            return !!(global.navigator && typeof global.navigator.vibrate === 'function');
        },

        supportsWakeLock() {
            return !!(global.navigator && 'wakeLock' in global.navigator && global.navigator.wakeLock && typeof global.navigator.wakeLock.request === 'function');
        },

        needsPermission() {
            const oriReq = this.supportsOrientation() && typeof global.DeviceOrientationEvent.requestPermission === 'function';
            const motReq = this.supportsMotion() && typeof global.DeviceMotionEvent.requestPermission === 'function';
            return oriReq || motReq;
        },

        getCapabilities() {
            return {
                mobile: this.isMobile(),
                secureContext: this.isSecureContext(),
                orientation: this.supportsOrientation(),
                motion: this.supportsMotion(),
                vibration: this.supportsVibration(),
                wakeLock: this.supportsWakeLock(),
                needsPermission: this.needsPermission()
            };
        },

        // --- 2. PERMISOS UNIFICADOS (iOS 13+ / Android) ---
        async requestPermission(types = 'all') {
            if (!this.isSecureContext()) {
                return {
                    ok: false,
                    orientation: 'insecure',
                    motion: 'insecure',
                    message: 'Requiere HTTPS para usar los sensores.'
                };
            }

            const requested = normalizeTypes(types);
            const result = {
                ok: true,
                orientation: this.supportsOrientation() ? 'skipped' : 'unsupported',
                motion: this.supportsMotion() ? 'skipped' : 'unsupported',
                message: ''
            };

            const requestSingle = async (key, EventClass, label) => {
                if (typeof EventClass === 'undefined') {
                    result[key] = 'unsupported';
                    result.ok = false;
                    if (!result.message) {
                        result.message = `Este dispositivo no soporta ${label}.`;
                    }
                    return;
                }

                if (typeof EventClass.requestPermission === 'function') {
                    try {
                        const state = await EventClass.requestPermission();
                        if (state === 'granted') {
                            result[key] = 'granted';
                        } else {
                            result[key] = 'denied';
                            result.ok = false;
                            if (!result.message) {
                                result.message = 'Permiso denegado. Puedes jugar en modo táctil.';
                            }
                        }
                    } catch (err) {
                        result[key] = 'denied';
                        result.ok = false;
                        if (!result.message) {
                            result.message = 'No se pudo activar el sensor en iOS.';
                        }
                    }
                } else {
                    result[key] = 'granted';
                }
            };

            if (requested.includes('orientation')) {
                await requestSingle('orientation', global.DeviceOrientationEvent, 'giroscopio');
            }
            if (requested.includes('motion')) {
                await requestSingle('motion', global.DeviceMotionEvent, 'sensor de movimiento');
            }

            return result;
        },

        // --- 3. GIROSCOPIO / INCLINACIÓN ---
        startTilt(options = {}) {
            tiltConfig = {
                maxAngle: typeof options.maxAngle === 'number' && options.maxAngle > 0 ? options.maxAngle : 45,
                deadzone: typeof options.deadzone === 'number' && options.deadzone >= 0 ? options.deadzone : 2.5,
                smoothing: typeof options.smoothing === 'number' ? clamp(options.smoothing, 0.01, 1) : 1,
                adaptOrientation: !!options.adaptOrientation,
                onTilt: typeof options.onTilt === 'function' ? options.onTilt : null
            };

            tiltCalibrated = false;
            tiltActive = true;
            tiltState = {
                x: 0,
                y: 0,
                nx: 0,
                ny: 0,
                rawBeta: null,
                rawGamma: null,
                alpha: null,
                calibrated: false,
                active: true
            };

            if (!tiltListenerBound && typeof global.addEventListener === 'function') {
                global.addEventListener('deviceorientation', handleDeviceOrientation);
                tiltListenerBound = true;
            }
            return this.getTilt();
        },

        stopTilt() {
            tiltActive = false;
            tiltCalibrated = false;
            if (tiltListenerBound && typeof global.removeEventListener === 'function') {
                global.removeEventListener('deviceorientation', handleDeviceOrientation);
                tiltListenerBound = false;
            }
            tiltState = {
                x: 0,
                y: 0,
                nx: 0,
                ny: 0,
                rawBeta: null,
                rawGamma: null,
                alpha: null,
                calibrated: false,
                active: false
            };
        },

        recalibrateTilt() {
            tiltCalibrated = false;
            tiltState.calibrated = false;
            tiltState.x = 0;
            tiltState.y = 0;
            tiltState.nx = 0;
            tiltState.ny = 0;
        },

        isTiltActive() {
            return tiltActive;
        },

        getTilt() {
            return Object.assign({}, tiltState);
        },

        // --- 4. ACELERÓMETRO / DETECCIÓN DE SACUDIDA ---
        startShake(options = {}) {
            shakeConfig = {
                threshold: typeof options.threshold === 'number' && options.threshold > 0 ? options.threshold : 13,
                cooldownMs: typeof options.cooldownMs === 'number' && options.cooldownMs >= 0 ? options.cooldownMs : 700,
                minPeaks: typeof options.minPeaks === 'number' && options.minPeaks >= 1 ? options.minPeaks : 2,
                windowMs: typeof options.windowMs === 'number' && options.windowMs > 0 ? options.windowMs : 600,
                onMotion: typeof options.onMotion === 'function' ? options.onMotion : null,
                onShake: typeof options.onShake === 'function' ? options.onShake : null
            };

            gravity = { x: 0, y: 0, z: 0, initialized: false };
            shakePeaks = [];
            lastShakeAt = 0;
            smoothedEnergy = 0;
            shakeActive = true;

            if (!shakeListenerBound && typeof global.addEventListener === 'function') {
                global.addEventListener('devicemotion', handleDeviceMotion);
                shakeListenerBound = true;
            }
            return true;
        },

        stopShake() {
            shakeActive = false;
            if (shakeListenerBound && typeof global.removeEventListener === 'function') {
                global.removeEventListener('devicemotion', handleDeviceMotion);
                shakeListenerBound = false;
            }
            gravity = { x: 0, y: 0, z: 0, initialized: false };
            shakePeaks = [];
            lastShakeAt = 0;
            smoothedEnergy = 0;
        },

        isShakeActive() {
            return shakeActive;
        },

        // --- 5. BRÚJULA / RUMBO ---
        startCompass(onHeading) {
            this.stopCompass();
            compassCallback = typeof onHeading === 'function' ? onHeading : null;
            compassEventName = 'ondeviceorientationabsolute' in global
                ? 'deviceorientationabsolute'
                : 'deviceorientation';
            compassActive = true;
            if (typeof global.addEventListener === 'function') {
                global.addEventListener(compassEventName, handleCompassEvent);
            }
            return true;
        },

        stopCompass() {
            compassActive = false;
            if (compassEventName && typeof global.removeEventListener === 'function') {
                global.removeEventListener(compassEventName, handleCompassEvent);
            }
            compassEventName = null;
            compassCallback = null;
        },

        // --- 6. VIBRACIÓN HÁPTICA ---
        vibrate(pattern) {
            if (!this.supportsVibration()) return false;
            try {
                return global.navigator.vibrate(pattern) !== false;
            } catch (err) {
                return false;
            }
        },

        vibratePreset(name) {
            if (!Object.prototype.hasOwnProperty.call(VIBRATE_PRESETS, name)) {
                return false;
            }
            return this.vibrate(VIBRATE_PRESETS[name]);
        },

        // --- 7. WAKE LOCK (EVITAR QUE SE APAGUE LA PANTALLA) ---
        async requestWakeLock() {
            if (!this.supportsWakeLock()) return false;
            wakeLockWanted = true;
            if (!wakeLockVisibilityBound && global.document && typeof global.document.addEventListener === 'function') {
                global.document.addEventListener('visibilitychange', handleVisibilityForWakeLock);
                wakeLockVisibilityBound = true;
            }
            if (wakeLockSentinel) return true;
            return await acquireWakeLockSentinel();
        },

        async releaseWakeLock() {
            wakeLockWanted = false;
            if (wakeLockVisibilityBound && global.document && typeof global.document.removeEventListener === 'function') {
                global.document.removeEventListener('visibilitychange', handleVisibilityForWakeLock);
                wakeLockVisibilityBound = false;
            }
            const sentinel = wakeLockSentinel;
            wakeLockSentinel = null;
            if (sentinel && typeof sentinel.release === 'function') {
                try {
                    await sentinel.release();
                } catch (err) {
                    // Ignorar si ya fue liberado por el navegador
                }
            }
        },

        // --- 8. LIMPIEZA GLOBAL ---
        stopAll() {
            this.stopTilt();
            this.stopShake();
            this.stopCompass();
            this.releaseWakeLock();
        }
    };

    global.ArcadeSensors = ArcadeSensors;
})(typeof window !== 'undefined' ? window : this);
