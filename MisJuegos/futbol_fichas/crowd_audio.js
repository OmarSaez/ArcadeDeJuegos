// ============================================================================
// FÚTBOL FICHAS - AUDIO PROCEDURAL DE ESTADIO (Web Audio API, sin MP3)
// ============================================================================
(function (global) {
    'use strict';

    let audioCtx = null;

    function isMuted() {
        if (global.ArcadeAudio && typeof global.ArcadeAudio.isMuted === 'function') {
            return global.ArcadeAudio.isMuted();
        }
        return localStorage.getItem('arcade_sound_muted') === 'true';
    }

    function getCtx() {
        if (isMuted()) return null;
        if (!audioCtx) {
            const Ctx = global.AudioContext || global.webkitAudioContext;
            if (Ctx) audioCtx = new Ctx();
        }
        if (audioCtx && audioCtx.state === 'suspended') {
            audioCtx.resume().catch(() => { });
        }
        return audioCtx;
    }

    function createNoiseBuffer(c, durationSec) {
        const len = Math.max(1, Math.floor(c.sampleRate * durationSec));
        const buf = c.createBuffer(1, len, c.sampleRate);
        const data = buf.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < len; i++) {
            const white = Math.random() * 2 - 1;
            // Ligero filtrado rosa para sonar más orgánico en multitud
            b0 = 0.99765 * b0 + white * 0.0990460;
            b1 = 0.96300 * b1 + white * 0.2965164;
            b2 = 0.57000 * b2 + white * 1.0526913;
            data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.1848) * 0.22));
        }
        return buf;
    }

    function createMasterOut(c, gainVal) {
        const comp = c.createDynamicsCompressor();
        comp.threshold.setValueAtTime(-16, c.currentTime);
        comp.knee.setValueAtTime(14, c.currentTime);
        comp.ratio.setValueAtTime(5, c.currentTime);
        comp.attack.setValueAtTime(0.004, c.currentTime);
        comp.release.setValueAtTime(0.18, c.currentTime);
        comp.connect(c.destination);

        const master = c.createGain();
        master.gain.setValueAtTime(gainVal, c.currentTime);
        master.connect(comp);
        return master;
    }

    /**
     * Sonido metálico de impacto contra el palo de la portería.
     */
    function postClang() {
        const c = getCtx();
        if (!c) return;
        const now = c.currentTime;

        const master = createMasterOut(c, 0.34);

        const partials = [
            { freq: 620, amp: 0.55, dur: 0.34, type: 'triangle' },
            { freq: 1190, amp: 0.38, dur: 0.28, type: 'sine' },
            { freq: 1870, amp: 0.24, dur: 0.22, type: 'sine' }
        ];

        partials.forEach(p => {
            const osc = c.createOscillator();
            const g = c.createGain();
            osc.type = p.type;
            osc.frequency.setValueAtTime(p.freq, now);
            osc.frequency.exponentialRampToValueAtTime(p.freq * 0.97, now + p.dur);

            g.gain.setValueAtTime(p.amp, now);
            g.gain.exponentialRampToValueAtTime(0.001, now + p.dur);

            osc.connect(g);
            g.connect(master);
            osc.start(now);
            osc.stop(now + p.dur + 0.02);
        });

        // Clic seco inicial del contacto
        const noise = c.createBufferSource();
        noise.buffer = createNoiseBuffer(c, 0.05);
        const bp = c.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(2200, now);
        bp.Q.setValueAtTime(1.8, now);
        const ng = c.createGain();
        ng.gain.setValueAtTime(0.35, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
        noise.connect(bp);
        bp.connect(ng);
        ng.connect(master);
        noise.start(now);
        noise.stop(now + 0.05);
    }

    /**
     * Coro de estadio con suspiros de casi gol:
     * 0 = "UUUHHH", 1 = "AAAHHH", 2 = "IIIIIIH"
     */
    function nearMiss(variantIndex) {
        const c = getCtx();
        if (!c) return;
        const now = c.currentTime;

        const v = (typeof variantIndex === 'number' && variantIndex >= 0 && variantIndex <= 2)
            ? variantIndex
            : Math.floor(Math.random() * 3);

        const profiles = [
            // 0: UUUHHH (suspiro descendente cálido)
            {
                dur: 1.05,
                formants: [
                    { f: 330, q: 4.5, g: 0.65 },
                    { f: 760, q: 5.5, g: 0.35 },
                    { f: 2300, q: 6.0, g: 0.14 }
                ],
                pitchCurve: [[0, 1.04], [0.22, 1.0], [1.0, 0.85]]
            },
            // 1: AAAHHH (asombro abierto)
            {
                dur: 1.0,
                formants: [
                    { f: 730, q: 4.2, g: 0.58 },
                    { f: 1180, q: 5.0, g: 0.42 },
                    { f: 2550, q: 6.0, g: 0.16 }
                ],
                pitchCurve: [[0, 0.95], [0.18, 1.09], [1.0, 0.86]]
            },
            // 2: IIIIIIH (tensión aguda)
            {
                dur: 0.88,
                formants: [
                    { f: 300, q: 4.8, g: 0.45 },
                    { f: 2250, q: 5.8, g: 0.48 },
                    { f: 3000, q: 6.5, g: 0.22 }
                ],
                pitchCurve: [[0, 1.06], [0.25, 1.15], [1.0, 0.96]]
            }
        ];

        const prof = profiles[v];
        const dur = prof.dur;

        const master = createMasterOut(c, 0.001);
        master.gain.linearRampToValueAtTime(0.46, now + 0.08);
        master.gain.setValueAtTime(0.42, now + dur * 0.45);
        master.gain.exponentialRampToValueAtTime(0.001, now + dur);

        // Bus donde convergen las voces hacia los filtros formantes
        const voiceBus = c.createGain();
        voiceBus.gain.setValueAtTime(0.68, now);

        const baseFreqs = [118, 134, 152, 174, 198, 224, 248];
        baseFreqs.forEach((f0, idx) => {
            const osc = c.createOscillator();
            osc.type = idx % 2 === 0 ? 'sawtooth' : 'triangle';
            const vg = c.createGain();
            vg.gain.setValueAtTime(0.16, now);

            const jitter = 1 + (Math.random() - 0.5) * 0.03;
            prof.pitchCurve.forEach(([tFrac, mult], stepIdx) => {
                const targetF = f0 * mult * jitter;
                if (stepIdx === 0) {
                    osc.frequency.setValueAtTime(targetF, now);
                } else {
                    osc.frequency.linearRampToValueAtTime(targetF, now + dur * tFrac);
                }
            });

            osc.connect(vg);
            vg.connect(voiceBus);
            osc.start(now);
            osc.stop(now + dur + 0.03);
        });

        // Añadir aire/murmullo de multitud dentro del mismo formante
        const crowdAir = c.createBufferSource();
        crowdAir.buffer = createNoiseBuffer(c, dur + 0.05);
        const airGain = c.createGain();
        airGain.gain.setValueAtTime(0.7, now);
        crowdAir.connect(airGain);
        airGain.connect(voiceBus);
        crowdAir.start(now);
        crowdAir.stop(now + dur + 0.04);

        // 3 filtros formantes paralelos (F1, F2, F3)
        prof.formants.forEach(fm => {
            const bp = c.createBiquadFilter();
            bp.type = 'bandpass';
            bp.frequency.setValueAtTime(fm.f, now);
            bp.Q.setValueAtTime(fm.q, now);

            const fg = c.createGain();
            fg.gain.setValueAtTime(fm.g, now);

            voiceBus.connect(bp);
            bp.connect(fg);
            fg.connect(master);
        });
    }

    function spawnBooLayer(c, master, now) {
        const dur = 1.9;

        // 1. Consonante inicial suave "B" (pulso lowpass ~180 Hz de 35ms)
        const bPop = c.createOscillator();
        bPop.type = 'sine';
        bPop.frequency.setValueAtTime(165, now);
        bPop.frequency.exponentialRampToValueAtTime(85, now + 0.035);
        const bLp = c.createBiquadFilter();
        bLp.type = 'lowpass';
        bLp.frequency.setValueAtTime(180, now);
        const bGain = c.createGain();
        bGain.gain.setValueAtTime(0.32, now);
        bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
        bPop.connect(bLp);
        bLp.connect(bGain);
        bGain.connect(master);
        bPop.start(now);
        bPop.stop(now + 0.045);

        // 2. Coro de 7 voces graves + aire pasando por formantes de "U" grave ("BUUUHHH")
        const booEnv = c.createGain();
        booEnv.gain.setValueAtTime(0.001, now);
        booEnv.gain.linearRampToValueAtTime(0.95, now + 0.1);
        booEnv.gain.setValueAtTime(0.85, now + 0.9);
        booEnv.gain.exponentialRampToValueAtTime(0.001, now + dur);
        booEnv.connect(master);

        const booBus = c.createGain();
        booBus.gain.setValueAtTime(0.72, now);

        const booFreqs = [92, 106, 121, 136, 154, 173, 195];
        booFreqs.forEach((f0, idx) => {
            const osc = c.createOscillator();
            osc.type = idx % 2 === 0 ? 'sawtooth' : 'triangle';
            const jitter = 1 + (Math.random() - 0.5) * 0.03;
            osc.frequency.setValueAtTime(f0 * 1.02 * jitter, now);
            osc.frequency.linearRampToValueAtTime(f0 * 0.94 * jitter, now + 0.55);
            osc.frequency.linearRampToValueAtTime(f0 * 0.82 * jitter, now + dur);

            const vg = c.createGain();
            vg.gain.setValueAtTime(0.18, now);
            osc.connect(vg);
            vg.connect(booBus);
            osc.start(now);
            osc.stop(now + dur + 0.03);
        });

        const booAir = c.createBufferSource();
        booAir.buffer = createNoiseBuffer(c, dur + 0.04);
        const airG = c.createGain();
        airG.gain.setValueAtTime(0.75, now);
        booAir.connect(airG);
        airG.connect(booBus);
        booAir.start(now);
        booAir.stop(now + dur + 0.03);

        [
            { f: 310, q: 4.5, g: 0.72 },
            { f: 740, q: 5.2, g: 0.42 },
            { f: 2100, q: 6.0, g: 0.16 }
        ].forEach(fm => {
            const bp = c.createBiquadFilter();
            bp.type = 'bandpass';
            bp.frequency.setValueAtTime(fm.f, now);
            bp.Q.setValueAtTime(fm.q, now);
            const fg = c.createGain();
            fg.gain.setValueAtTime(fm.g, now);
            booBus.connect(bp);
            bp.connect(fg);
            fg.connect(booEnv);
        });

        // 3. Chiflidos / silbidos tenues descendentes de abucheo
        [1680, 1940, 2100].forEach((wf, idx) => {
            const t0 = now + 0.08 + idx * 0.18;
            const osc = c.createOscillator();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(wf, t0);
            osc.frequency.exponentialRampToValueAtTime(wf * 0.78, t0 + 0.42);
            const wg = c.createGain();
            wg.gain.setValueAtTime(0.001, t0);
            wg.gain.linearRampToValueAtTime(0.055, t0 + 0.05);
            wg.gain.exponentialRampToValueAtTime(0.001, t0 + 0.44);
            osc.connect(wg);
            wg.connect(master);
            osc.start(t0);
            osc.stop(t0 + 0.46);
        });
    }

    /**
     * Celebración de gol en estadio (~2.4s):
     * 1) Rugido/ovación de grada, 2) Ráfagas de aplausos, 3) Acorde festivo suave.
     * Si isOwnGoal es true, mezcla celebración rival moderada (~65%) con abucheos "BUUUHHH".
     */
    function goalCelebration(isOwnGoal) {
        const c = getCtx();
        if (!c) return;
        const now = c.currentTime;
        const dur = 2.4;
        const celebScale = isOwnGoal ? 0.65 : 1.0;

        const master = createMasterOut(c, 0.48);

        // 1. Rugido / ovación de grada con barrido bandpass
        const roarSrc = c.createBufferSource();
        roarSrc.buffer = createNoiseBuffer(c, dur);
        const roarBp = c.createBiquadFilter();
        roarBp.type = 'bandpass';
        roarBp.Q.setValueAtTime(0.85, now);
        roarBp.frequency.setValueAtTime(380, now);
        roarBp.frequency.linearRampToValueAtTime(980, now + 0.45);
        roarBp.frequency.linearRampToValueAtTime(520, now + dur);

        const roarGain = c.createGain();
        roarGain.gain.setValueAtTime(0.01, now);
        roarGain.gain.linearRampToValueAtTime(0.88 * celebScale, now + 0.14);
        roarGain.gain.setValueAtTime(0.72 * celebScale, now + 1.1);
        roarGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

        roarSrc.connect(roarBp);
        roarBp.connect(roarGain);
        roarGain.connect(master);
        roarSrc.start(now);
        roarSrc.stop(now + dur + 0.02);

        // Coro vocal ascendente de festejo
        const cheerBus = c.createGain();
        cheerBus.gain.setValueAtTime(0.01, now);
        cheerBus.gain.linearRampToValueAtTime(0.32 * celebScale, now + 0.16);
        cheerBus.gain.exponentialRampToValueAtTime(0.001, now + 1.85);
        const cheerFormant = c.createBiquadFilter();
        cheerFormant.type = 'bandpass';
        cheerFormant.frequency.setValueAtTime(860, now);
        cheerFormant.Q.setValueAtTime(2.6, now);
        cheerBus.connect(cheerFormant);
        cheerFormant.connect(master);

        [146, 184, 220, 261].forEach((f, idx) => {
            const osc = c.createOscillator();
            osc.type = idx % 2 === 0 ? 'sawtooth' : 'triangle';
            osc.frequency.setValueAtTime(f * 0.92, now);
            osc.frequency.linearRampToValueAtTime(f * 1.12, now + 0.4);
            osc.frequency.linearRampToValueAtTime(f * 1.02, now + 1.8);
            const g = c.createGain();
            g.gain.setValueAtTime(0.2, now);
            osc.connect(g);
            g.connect(cheerBus);
            osc.start(now);
            osc.stop(now + 1.9);
        });

        // 2. Aplausos realistas (~32 palmas distribuidas entre 0.18s y 2.25s)
        const clapNoiseBuf = createNoiseBuffer(c, 0.04);
        const clapCount = 32;
        for (let i = 0; i < clapCount; i++) {
            const frac = i / (clapCount - 1);
            const tOffset = 0.18 + frac * 2.07 + (Math.random() - 0.5) * 0.045;
            if (tOffset < 0.1 || tOffset > 2.3) continue;
            const t = now + tOffset;
            const clapDur = 0.014 + Math.random() * 0.014;
            // Curva natural de intensidad (pico en el primer segundo)
            const envScale = Math.sin(Math.min(1, frac) * Math.PI * 0.85 + 0.2);

            const src = c.createBufferSource();
            src.buffer = clapNoiseBuf;
            const bp = c.createBiquadFilter();
            bp.type = 'bandpass';
            bp.frequency.setValueAtTime(1150 + Math.random() * 1250, t);
            bp.Q.setValueAtTime(2.2, t);

            const cg = c.createGain();
            cg.gain.setValueAtTime(0.34 * envScale * celebScale, t);
            cg.gain.exponentialRampToValueAtTime(0.001, t + clapDur);

            src.connect(bp);
            bp.connect(cg);
            cg.connect(master);
            src.start(t);
            src.stop(t + clapDur + 0.01);
        }

        // 3. Acorde festivo cálido de estadio (C mayor sutil)
        [261.63, 329.63, 392.0, 523.25].forEach(freq => {
            const osc = c.createOscillator();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(freq, now);
            const g = c.createGain();
            g.gain.setValueAtTime(0.001, now);
            g.gain.linearRampToValueAtTime(0.085 * celebScale, now + 0.12);
            g.gain.exponentialRampToValueAtTime(0.001, now + 1.4);
            osc.connect(g);
            g.connect(master);
            osc.start(now);
            osc.stop(now + 1.45);
        });

        // 4. Si fue autogol, mezclar capa prominente de abucheos "BUUUHHH"
        if (isOwnGoal) {
            spawnBooLayer(c, master, now);
        }
    }

    global.CrowdAudio = {
        postClang,
        nearMiss,
        goalCelebration
    };
})(window);
