/* ============================================================================
 * ROMPE LADRILLOS — Taller de Cerámica y Madera (Arcade de Omar)
 * Modos:
 *   - Solitario (1 Bola, Sin Vidas, Velocidad creciente por nivel)
 *   - Barra Compartida (2-4P Co-op, colisión entre barras, colores por jugador)
 *   - Arena 360° (2-4P Co-op, cámara rotada, bordes translúcidos, mapas con ruido)
 * ============================================================================ */
(() => {
    'use strict';

    // ------------------------------------------------------------------------
    // 1. CONSTANTES Y PALETA DE ESMALTES CERÁMICOS
    // ------------------------------------------------------------------------
    const STORAGE_NICK = 'rompeladrillos_nick';
    const STORAGE_COLOR = 'rompeladrillos_color';
    const STORAGE_BEST = 'rompeladrillos_best_solo';

    const GAME_SLUG = 'ROMPELADRILLOS';
    const MAX_PLAYERS = 4;

    const BOARD_CLASSIC = { w: 540, h: 780 };
    const BOARD_ARENA = { w: 720, h: 720 };
    const MAX_BALLS = 12;
    const FIRE_COLORS = ['', '#ea580c', '#eab308', '#0284c7']; // Nv.1 Naranja, Nv.2 Oro, Nv.3 Azul incandescente
    const FIRE_TRAILS = ['', '#fb923c', '#facc15', '#38bdf8'];

    const COLOR_PALETTE = [
        { id: 'terracotta', label: 'Terracota', h: 10 },
        { id: 'cobalt', label: 'Cobalto', h: 216 },
        { id: 'jade', label: 'Jade', h: 152 },
        { id: 'ochre', label: 'Ocre', h: 40 },
        { id: 'plum', label: 'Ciruela', h: 282 },
        { id: 'teal', label: 'Turquesa', h: 186 },
        { id: 'berry', label: 'Baya', h: 334 },
        { id: 'olive', label: 'Oliva', h: 82 }
    ];

    // En Barra Compartida: mismo tono del jugador, más claro=1 golpe, más oscuro=más golpes
    const HP_LIGHTNESS = { 1: 60, 2: 48, 3: 37, 4: 27 };
    const ARENA_HP_COLORS = {
        1: { h: 152, l: 48 }, // Jade esmaltado
        2: { h: 216, l: 50 }, // Cobalto
        3: { h: 36, l: 50 },  // Ocre cálido
        4: { h: 10, l: 46 }   // Terracota profundo
    };

    const POWERUP_META = {
        M: { label: 'MULTI', color: '#2563eb', text: '#fffaf2' },
        G: { label: 'ANCHO', color: '#d97706', text: '#fffaf2' },
        S: { label: 'LENTO', color: '#15803d', text: '#fffaf2' },
        '+': { label: '+VIDA', color: '#d94f30', text: '#fffaf2' }
    };

    const INK_COLOR = '#231b15';

    // ------------------------------------------------------------------------
    // 2. VARIABLES GLOBALES DE ESTADO (declaradas antes de cualquier init)
    // ------------------------------------------------------------------------
    let currentScreen = 'name';
    let currentMode = 'solo'; // 'solo' | 'shared' | 'arena360'
    let lobbyMode = 'shared'; // 'shared' | 'arena360'

    let myId = '';
    let myNick = '';
    let myColorId = COLOR_PALETTE[0].id;
    let isHost = false;
    let mySeat = 0;

    let peer = null;
    let conn = null;
    let p2pCtrl = null;
    let clientConns = {}; // peerId -> conn
    let lobbyRoster = []; // [{ id, nick, colorId, isHost, seat }]

    let bestSoloScore = Number(localStorage.getItem(STORAGE_BEST) || 0) || 0;

    // Estado de la partida
    let matchActive = false;
    let matchPaused = false;
    let levelTransition = false;
    let level = 1;
    let score = 0;
    let lives = 1;
    let maxLives = 5;
    let activeTemplate = 0; // 1=Cruz/X, 2=Dona, 3=Núcleo+Islas
    let combo = 0;
    let maxCombo = 0;
    let matchElapsedSec = 0;
    let descentTimer = 0;
    let screenShake = 0;

    let boardW = BOARD_CLASSIC.w;
    let boardH = BOARD_CLASSIC.h;

    let paddles = [];      // [{ id, nick, colorId, seat, edge, x, y, w, h, netX, netY, targetNorm, hitFlash, smashTimer, smashCd, smashPop }]
    let bricks = [];       // [{ id, x, y, w, h, hp, maxHp, colorId, hitFlash, special }]
    let balls = [];        // [{ id, x, y, vx, vy, r, ownerId, colorId, stuckToSeat, fireLevel, fireTimer, trail }]
    let powerups = [];     // [{ id, x, y, vx, vy, type, r }]
    let particles = [];    // [{ x, y, vx, vy, life, maxLife, color, size }]
    let floatTexts = [];   // [{ x, y, vy, text, color, life, maxLife }]
    let boltEffects = [];  // [{ x1, y1, x2, y2, color, life, maxLife }]
    let activeEffects = { wideUntil: 0, slowUntil: 0 };

    // Red y timing de baja latencia
    let rafId = null;
    let lastFrameTime = 0;
    let lastStateSendAt = 0;
    let lastInputSendAt = 0;
    let lastSentNorm = -1;
    let nextEntityId = 1;
    let clientBrickMap = new Map();

    // Entrada del jugador
    let keys = { left: false, right: false };
    let localTargetNorm = 0.5;
    let pointerDragging = false;
    let pointerDownMoved = false;
    let pointerDownX = 0;
    let pointerLastY = 0;
    let lastFlickAt = 0;

    // Timers de UI
    let blameTimer = null;
    let sysToastTimer = null;

    // Referencias DOM y cachés offscreen de alto rendimiento
    const dom = {};
    let mainCtx = null;
    const bgCacheCanvas = document.createElement('canvas');
    const bgCacheCtx = bgCacheCanvas.getContext('2d', { alpha: false });
    const bricksCacheCanvas = document.createElement('canvas');
    const bricksCacheCtx = bricksCacheCanvas.getContext('2d');
    let bgCacheKey = '';
    let bricksDirty = true;
    let bricksCacheRot = null;

    const lastHud = {
        score: null,
        level: null,
        speed: null,
        bricks: null,
        mode: null,
        livesLabel: null,
        lives: null,
        hint: null,
        hintHidden: null,
        puHtml: null
    };

    // ------------------------------------------------------------------------
    // 3. UTILIDADES DE AUDIO, COLOR Y BLOQUEO DE ZOOM iOS
    // ------------------------------------------------------------------------
    function sfx(name, arg) {
        try {
            if (window.ArcadeAudio && typeof window.ArcadeAudio[name] === 'function') {
                window.ArcadeAudio[name](arg);
            }
        } catch (_) { /* ignore audio errors */ }
    }

    function getColorDef(colorId) {
        return COLOR_PALETTE.find(c => c.id === colorId) || COLOR_PALETTE[0];
    }

    function getColorIndex(colorId) {
        const idx = COLOR_PALETTE.findIndex(c => c.id === colorId);
        return idx >= 0 ? idx : 0;
    }

    function getColorIdByIndex(idx) {
        const c = COLOR_PALETTE[idx] || COLOR_PALETTE[0];
        return c.id;
    }

    function hsl(h, s, l, a = 1) {
        return a >= 1 ? `hsl(${h}, ${s}%, ${l}%)` : `hsla(${h}, ${s}%, ${l}%, ${a})`;
    }

    function getPaddleHexColor(colorId, alpha = 1) {
        const c = getColorDef(colorId);
        return hsl(c.h, 74, 48, alpha);
    }

    function getBrickColors(brick) {
        if (currentMode === 'shared') {
            const c = getColorDef(brick.colorId);
            const l = HP_LIGHTNESS[Math.max(1, Math.min(4, brick.hp))] || 54;
            return {
                fill: hsl(c.h, 68, l),
                top: hsl(c.h, 72, Math.min(76, l + 11)),
                bottom: hsl(c.h, 66, Math.max(18, l - 11)),
                border: INK_COLOR
            };
        }
        const t = ARENA_HP_COLORS[Math.max(1, Math.min(4, brick.hp))] || ARENA_HP_COLORS[1];
        return {
            fill: hsl(t.h, 68, t.l),
            top: hsl(t.h, 72, Math.min(74, t.l + 12)),
            bottom: hsl(t.h, 66, Math.max(20, t.l - 12)),
            border: INK_COLOR
        };
    }

    function setupIOSZoomBlock() {
        document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
        let lastTouchEndAt = 0;
        document.addEventListener('touchend', (e) => {
            const tag = e.target && e.target.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
            const now = Date.now();
            if (now - lastTouchEndAt <= 300) {
                e.preventDefault();
            }
            lastTouchEndAt = now;
        }, { passive: false });
    }

    // ------------------------------------------------------------------------
    // 4. RUIDO 2D SUAVIZADO (VALUE NOISE)
    // ------------------------------------------------------------------------
    function hash2D(ix, iy, seed) {
        let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
        n = (n ^ (n >>> 13)) >>> 0;
        n = Math.imul(n, 1274126177) >>> 0;
        return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
    }

    function smoothstep(t) {
        return t * t * (3 - 2 * t);
    }

    function valueNoise2D(x, y, seed) {
        const ix = Math.floor(x);
        const iy = Math.floor(y);
        const fx = smoothstep(x - ix);
        const fy = smoothstep(y - iy);
        const v00 = hash2D(ix, iy, seed);
        const v10 = hash2D(ix + 1, iy, seed);
        const v01 = hash2D(ix, iy + 1, seed);
        const v11 = hash2D(ix + 1, iy + 1, seed);
        const a = v00 + (v10 - v00) * fx;
        const b = v01 + (v11 - v01) * fx;
        return a + (b - a) * fy;
    }

    function fbm2D(x, y, seed) {
        return (
            valueNoise2D(x, y, seed) * 0.68 +
            valueNoise2D(x * 2.1, y * 2.1, seed + 17) * 0.32
        );
    }

    // ------------------------------------------------------------------------
    // 5. NAVEGACIÓN DE PANTALLAS Y NOTIFICACIONES
    // ------------------------------------------------------------------------
    function showScreen(name) {
        currentScreen = name;
        const map = {
            name: dom.screenName,
            menu: dom.screenMenu,
            lobby: dom.screenLobby,
            game: dom.screenGame
        };
        Object.keys(map).forEach((k) => {
            if (map[k]) map[k].classList.toggle('active', k === name);
        });
        document.body.classList.toggle('playing', name === 'game');
        if (name === 'game') {
            resizeCanvas();
        }
    }

    function showSysToast(msg, ms = 2600) {
        if (!dom.sysToast) return;
        dom.sysToast.textContent = msg;
        dom.sysToast.hidden = false;
        clearTimeout(sysToastTimer);
        sysToastTimer = setTimeout(() => {
            dom.sysToast.hidden = true;
        }, ms);
    }

    function showBlameToast(msg, isGood = false, ms = 2300) {
        if (!dom.blameToast) return;
        dom.blameToast.textContent = msg;
        dom.blameToast.classList.toggle('good', !!isGood);
        dom.blameToast.hidden = false;
        clearTimeout(blameTimer);
        blameTimer = setTimeout(() => {
            dom.blameToast.hidden = true;
        }, ms);
    }

    function updateMuteButton() {
        const muted = window.ArcadeAudio ? window.ArcadeAudio.isMuted() : false;
        const icon = muted ? '🔇' : '🔊';
        if (dom.btnMute) dom.btnMute.textContent = icon;
        if (dom.btnMuteMobile) dom.btnMuteMobile.textContent = icon;
    }

    // ------------------------------------------------------------------------
    // 6. PANTALLA PREVIA DE NOMBRE Y MENÚ PRINCIPAL
    // ------------------------------------------------------------------------
    function confirmName() {
        const val = (dom.inputNick.value || '').trim();
        if (!val) {
            dom.nameError.textContent = 'Por favor escribe tu nombre para continuar.';
            dom.nameError.hidden = false;
            dom.inputNick.focus();
            sfx('error');
            return;
        }
        dom.nameError.hidden = true;
        myNick = val.slice(0, 14);
        localStorage.setItem(STORAGE_NICK, myNick);
        dom.menuNickLabel.textContent = myNick;
        dom.menuBestScore.textContent = String(bestSoloScore);
        sfx('click');
        showScreen('menu');
    }

    function openNameScreen() {
        dom.inputNick.value = myNick || localStorage.getItem(STORAGE_NICK) || '';
        dom.nameError.hidden = true;
        sfx('back');
        showScreen('name');
        setTimeout(() => dom.inputNick.focus(), 80);
    }

    // ------------------------------------------------------------------------
    // 7. LOBBY Y SELECTOR DE COLOR SINCRONIZADO P2P
    // ------------------------------------------------------------------------
    function pickFirstFreeColor(roster) {
        const used = new Set(roster.map(p => p.colorId));
        const free = COLOR_PALETTE.find(c => !used.has(c.id));
        return free ? free.id : COLOR_PALETTE[0].id;
    }

    function renderColorPicker() {
        if (!dom.lobbyColorGrid) return;
        const otherUsed = new Set(
            lobbyRoster.filter(p => p.id !== myId).map(p => p.colorId)
        );
        dom.lobbyColorGrid.innerHTML = '';
        COLOR_PALETTE.forEach((c) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'color-swatch';
            btn.style.background = hsl(c.h, 74, 48);
            btn.setAttribute('role', 'radio');
            btn.setAttribute('aria-label', c.label);
            btn.setAttribute('aria-checked', c.id === myColorId ? 'true' : 'false');

            if (c.id === myColorId) {
                btn.classList.add('selected');
            }
            if (otherUsed.has(c.id)) {
                btn.classList.add('taken');
                const owners = lobbyRoster
                    .filter(p => p.id !== myId && p.colorId === c.id)
                    .map(p => p.nick)
                    .join(', ');
                btn.title = `${c.label} (en uso por ${owners})`;
            } else {
                btn.title = c.label;
            }

            btn.addEventListener('click', () => {
                onSelectLobbyColor(c.id);
            });
            dom.lobbyColorGrid.appendChild(btn);
        });
    }

    function onSelectLobbyColor(colorId) {
        if (!COLOR_PALETTE.some(c => c.id === colorId)) return;
        myColorId = colorId;
        localStorage.setItem(STORAGE_COLOR, myColorId);
        sfx('click');

        if (isHost) {
            const me = lobbyRoster.find(p => p.id === myId);
            if (me) me.colorId = colorId;
            renderLobby();
            broadcastLobbySync();
        } else if (conn && conn.open) {
            conn.send({ type: 'CHANGE_COLOR', colorId });
            renderColorPicker();
        }
    }

    function renderLobby() {
        dom.lobbyCount.textContent = String(lobbyRoster.length);
        dom.lobbyRoleBadge.textContent = isHost ? 'Anfitrión' : 'Invitado';

        dom.lobbyRoster.innerHTML = '';
        lobbyRoster.forEach((p, idx) => {
            const li = document.createElement('li');
            li.className = 'roster-item';
            const left = document.createElement('div');
            left.className = 'roster-left';

            const dot = document.createElement('span');
            dot.className = 'roster-dot';
            dot.style.background = getPaddleHexColor(p.colorId);

            const nameSpan = document.createElement('span');
            nameSpan.className = 'roster-name';
            nameSpan.textContent = p.nick;

            left.appendChild(dot);
            left.appendChild(nameSpan);

            const tags = document.createElement('div');
            tags.className = 'roster-tags';

            if (lobbyMode === 'arena360') {
                const edgeNames = ['Abajo', 'Arriba', 'Izq', 'Der'];
                const seatTag = document.createElement('span');
                seatTag.className = 'tag';
                seatTag.textContent = edgeNames[idx] || `#${idx + 1}`;
                tags.appendChild(seatTag);
            } else {
                const posTag = document.createElement('span');
                posTag.className = 'tag';
                posTag.textContent = `P${idx + 1}`;
                tags.appendChild(posTag);
            }

            if (p.isHost) {
                const hTag = document.createElement('span');
                hTag.className = 'tag tag-host';
                hTag.textContent = 'HOST';
                tags.appendChild(hTag);
            }
            if (p.id === myId) {
                const mTag = document.createElement('span');
                mTag.className = 'tag tag-me';
                mTag.textContent = 'TÚ';
                tags.appendChild(mTag);
            }

            li.appendChild(left);
            li.appendChild(tags);
            dom.lobbyRoster.appendChild(li);
        });

        const modeCards = dom.hostModeControls.querySelectorAll('.mode-card');
        modeCards.forEach((card) => {
            card.classList.toggle('active', card.dataset.mode === lobbyMode);
        });
        dom.hostModeControls.classList.toggle('readonly', !isHost);
        dom.modeLockHint.textContent = isHost ? 'Toca para cambiar' : 'Elegido por el anfitrión';

        dom.hostStartControls.hidden = !isHost;
        dom.clientWaitControls.hidden = isHost;
        if (isHost) {
            const enough = lobbyRoster.length >= 2;
            dom.btnStartMatch.disabled = !enough;
            dom.lobbyStatusMsg.textContent = enough
                ? `¡Listos! ${lobbyRoster.length} jugadores en sala.`
                : 'Esperando al menos 2 jugadores...';
        }

        renderColorPicker();
    }

    // ------------------------------------------------------------------------
    // 8. CONECTIVIDAD P2P (ArcadeP2P)
    // ------------------------------------------------------------------------
    function cleanupP2P() {
        stopLoop();
        matchActive = false;
        Object.values(clientConns).forEach((c) => {
            try { c.close(); } catch (_) { }
        });
        clientConns = {};
        if (p2pCtrl && typeof p2pCtrl.close === 'function') {
            try { p2pCtrl.close(); } catch (_) { }
        }
        p2pCtrl = null;
        if (conn) {
            try { conn.close(); } catch (_) { }
        }
        conn = null;
        if (peer) {
            try { peer.destroy(); } catch (_) { }
        }
        peer = null;
        isHost = false;
        lastSentNorm = -1;
    }

    function assignSeats() {
        lobbyRoster.forEach((p, idx) => {
            p.seat = idx;
        });
    }

    function broadcast(msg) {
        if (!isHost) return;
        Object.values(clientConns).forEach((c) => {
            if (c && c.open) {
                try { c.send(msg); } catch (_) { }
            }
        });
    }

    function broadcastLobbySync() {
        assignSeats();
        broadcast({
            type: 'LOBBY_SYNC',
            mode: lobbyMode,
            roster: lobbyRoster
        });
    }

    function createOnlineRoom() {
        cleanupP2P();
        dom.menuError.hidden = true;
        dom.btnCreateRoom.disabled = true;

        const savedColor = localStorage.getItem(STORAGE_COLOR);
        myColorId = COLOR_PALETTE.some(c => c.id === savedColor) ? savedColor : COLOR_PALETTE[0].id;
        lobbyMode = 'shared';
        dom.lobbyRoomCode.textContent = '....';

        p2pCtrl = ArcadeP2P.createHost({
            game: GAME_SLUG,
            peer: peer,
            onPeerCreated: (p) => { peer = p; },
            onOpen: (code) => {
                dom.btnCreateRoom.disabled = false;
                isHost = true;
                myId = code;
                lobbyRoster = [{
                    id: myId,
                    nick: myNick,
                    colorId: myColorId,
                    isHost: true,
                    seat: 0
                }];
                dom.lobbyRoomCode.textContent = code;
                showScreen('lobby');
                renderLobby();
                sfx('coin');
            },
            onConnection: (c) => {
                clientConns[c.peer] = c;
            },
            onData: (data, c) => {
                handleHostData(c.peer, data, c);
            },
            onClose: (c) => {
                handleClientDisconnected(c.peer);
            },
            onError: (_err, userMsg) => {
                dom.btnCreateRoom.disabled = false;
                dom.menuError.textContent = 'Error P2P: ' + userMsg;
                dom.menuError.hidden = false;
                sfx('error');
                if (currentScreen !== 'menu') {
                    cleanupP2P();
                    showScreen('menu');
                }
            }
        });
    }

    function joinOnlineRoom() {
        const rawCode = (dom.inputJoinCode.value || '').trim().toUpperCase();
        if (!rawCode) {
            dom.menuError.textContent = 'Ingresa el código de sala de 4 letras.';
            dom.menuError.hidden = false;
            dom.inputJoinCode.focus();
            sfx('error');
            return;
        }
        cleanupP2P();
        dom.menuError.hidden = true;
        dom.btnJoinRoom.disabled = true;

        const savedColor = localStorage.getItem(STORAGE_COLOR);
        myColorId = COLOR_PALETTE.some(c => c.id === savedColor) ? savedColor : COLOR_PALETTE[1].id;

        p2pCtrl = ArcadeP2P.joinRoom(rawCode, {
            game: GAME_SLUG,
            peer: peer,
            onPeerCreated: (p, c) => {
                peer = p;
                if (c) conn = c;
            },
            onOpen: (c, myAssignedId) => {
                dom.btnJoinRoom.disabled = false;
                isHost = false;
                myId = myAssignedId;
                conn = c;
                dom.lobbyRoomCode.textContent = rawCode;
                conn.send({
                    type: 'JOIN',
                    nick: myNick,
                    colorId: myColorId
                });
                showScreen('lobby');
                renderLobby();
                sfx('coin');
            },
            onData: (data) => {
                handleClientData(data);
            },
            onClose: () => {
                if (currentScreen === 'lobby' || currentScreen === 'game') {
                    cleanupP2P();
                    showScreen('menu');
                    showSysToast('El anfitrión cerró la sala.');
                }
            },
            onError: (_err, userMsg) => {
                dom.btnJoinRoom.disabled = false;
                dom.menuError.textContent = 'No se pudo conectar: ' + userMsg;
                dom.menuError.hidden = false;
                sfx('error');
                if (currentScreen !== 'menu') {
                    cleanupP2P();
                    showScreen('menu');
                }
            }
        });
    }

    function handleClientDisconnected(peerId) {
        delete clientConns[peerId];
        const idx = lobbyRoster.findIndex(p => p.id === peerId);
        if (idx === -1) return;
        const leftNick = lobbyRoster[idx].nick;
        lobbyRoster.splice(idx, 1);
        assignSeats();
        showSysToast(`${leftNick} se desconectó.`);

        if (currentScreen === 'lobby') {
            renderLobby();
            broadcastLobbySync();
        } else if (currentScreen === 'game' && matchActive) {
            if (lobbyRoster.length < 2) {
                endMatch(false, `${leftNick} salió de la partida.`);
                broadcast({ type: 'RETURN_LOBBY' });
            } else {
                broadcastLobbySync();
                rebuildPaddlesForMatch();
                broadcastLevelInit();
            }
        }
    }

    function handleHostData(peerId, data, c) {
        if (!data || typeof data !== 'object') return;
        // Fast path: input compacto { t: 'I', n: 0..1 } o acción { t: 'M' }
        if (data.t === 'I') {
            const p = paddles.find(pad => pad.id === peerId);
            if (p && typeof data.n === 'number' && Number.isFinite(data.n)) {
                p.targetNorm = Math.max(0, Math.min(1, data.n));
            }
            return;
        }
        if (data.t === 'M') {
            triggerLaunchOrSmashFor(peerId);
            return;
        }
        switch (data.type) {
            case 'JOIN': {
                if (lobbyRoster.length >= MAX_PLAYERS) {
                    try { c.send({ type: 'ROOM_FULL' }); } catch (_) { }
                    setTimeout(() => { try { c.close(); } catch (_) { } }, 120);
                    return;
                }
                if (matchActive) {
                    try { c.send({ type: 'MATCH_IN_PROGRESS' }); } catch (_) { }
                    setTimeout(() => { try { c.close(); } catch (_) { } }, 120);
                    return;
                }
                const existing = lobbyRoster.find(p => p.id === peerId);
                let chosenColor = data.colorId;
                if (!COLOR_PALETTE.some(col => col.id === chosenColor)) {
                    chosenColor = pickFirstFreeColor(lobbyRoster);
                } else if (lobbyRoster.some(p => p.id !== peerId && p.colorId === chosenColor)) {
                    chosenColor = pickFirstFreeColor(lobbyRoster);
                }
                if (!existing) {
                    lobbyRoster.push({
                        id: peerId,
                        nick: String(data.nick || 'Jugador').trim().slice(0, 14) || 'Jugador',
                        colorId: chosenColor,
                        isHost: false,
                        seat: lobbyRoster.length
                    });
                }
                renderLobby();
                broadcastLobbySync();
                break;
            }
            case 'CHANGE_COLOR': {
                if (!COLOR_PALETTE.some(col => col.id === data.colorId)) return;
                const p = lobbyRoster.find(item => item.id === peerId);
                if (p) {
                    p.colorId = data.colorId;
                    renderLobby();
                    broadcastLobbySync();
                }
                break;
            }
            case 'LAUNCH': {
                launchBallsForPlayer(peerId);
                break;
            }
        }
    }

    function handleClientData(data) {
        if (!data || typeof data !== 'object') return;
        // Fast path: paquete de estado compacto { t: 'S', ... }
        if (data.t === 'S') {
            applyCompactState(data);
            return;
        }
        switch (data.type) {
            case 'ROOM_FULL':
                cleanupP2P();
                showScreen('menu');
                dom.menuError.textContent = 'La sala está llena (máx. 4 jugadores).';
                dom.menuError.hidden = false;
                break;
            case 'MATCH_IN_PROGRESS':
                cleanupP2P();
                showScreen('menu');
                dom.menuError.textContent = 'La partida ya está en curso.';
                dom.menuError.hidden = false;
                break;
            case 'LOBBY_SYNC':
                lobbyMode = data.mode || 'shared';
                lobbyRoster = Array.isArray(data.roster) ? data.roster : [];
                const me = lobbyRoster.find(p => p.id === myId);
                if (me) {
                    myColorId = me.colorId;
                    mySeat = me.seat || 0;
                    localStorage.setItem(STORAGE_COLOR, myColorId);
                }
                if (currentScreen === 'lobby') renderLobby();
                break;
            case 'LEVEL_INIT':
                applyLevelInit(data);
                break;
            case 'BRICK_HIT':
                applyBrickHitEvent(data);
                break;
            case 'BRICKS_SHIFT':
                applyBricksShift(data.dy);
                break;
            case 'FX':
                applyFxEvent(data);
                break;
            case 'SFX':
                sfx(data.name);
                break;
            case 'BLAME':
                showBlameToast(data.msg, !!data.good);
                break;
            case 'LEVEL_CLEAR':
                showLevelClearOverlay(data.level, data.score);
                break;
            case 'GAME_OVER':
                showGameOverOverlay(data.score, data.level, data.reason);
                break;
            case 'RETURN_LOBBY':
                matchActive = false;
                stopLoop();
                dom.gameOverlay.hidden = true;
                showScreen('lobby');
                renderLobby();
                break;
        }
    }

    // ------------------------------------------------------------------------
    // 9. GENERACIÓN PROCEDURAL DE NIVELES (CLÁSICO + ARENA 360° CON RUIDO)
    // ------------------------------------------------------------------------
    function getLifeBrickChance() {
        if (lives <= 1) return 0.20;
        if (lives === 2) return 0.115;
        return 0.03;
    }

    function assignSpecialBricks(list, lvl, seed = 101) {
        if (list.length < 4) return;
        list.forEach((b) => { b.special = null; });

        const picked = new Set();
        const tryPlace = (b, type) => {
            if (!b || picked.has(b.id) || b.special) return false;
            b.special = type;
            picked.add(b.id);
            return true;
        };

        // 1. BOMBAS: controladas por picos de ruido, tope estricto y distancia mínima
        // (8% de probabilidad rara de relajar distancia para una reacción en cadena épica)
        const allowChainEvent = Math.random() < 0.08;
        const maxBombs = Math.min(3, Math.max(1, Math.floor(list.length / 26)));
        const minBombDist = allowChainEvent ? 90 : 180;
        const minBombDistSq = minBombDist * minBombDist;
        const bombCandidates = list
            .map((b) => ({
                b,
                score: fbm2D(b.x * 0.015, b.y * 0.015, seed + 313) + Math.random() * 0.18
            }))
            .sort((a, b) => b.score - a.score);

        const placedBombs = [];
        for (let i = 0; i < bombCandidates.length && placedBombs.length < maxBombs; i++) {
            const cand = bombCandidates[i].b;
            const cx = cand.x + cand.w / 2;
            const cy = cand.y + cand.h / 2;
            const tooClose = placedBombs.some((pb) => {
                const dx = (pb.x + pb.w / 2) - cx;
                const dy = (pb.y + pb.h / 2) - cy;
                return dx * dx + dy * dy < minBombDistSq;
            });
            if (tooClose) continue;
            if (tryPlace(cand, 'bomb')) placedBombs.push(cand);
        }

        // 2. RAYOS: tope moderado y sin repetir en la misma fila
        const maxBolts = Math.min(3, 1 + Math.floor(lvl / 3));
        const boltCandidates = list
            .filter(b => !b.special)
            .sort(() => Math.random() - 0.5);
        const placedBolts = [];
        for (let i = 0; i < boltCandidates.length && placedBolts.length < maxBolts; i++) {
            const cand = boltCandidates[i];
            if (placedBolts.some(pb => Math.abs(pb.y - cand.y) < 24)) continue;
            if (tryPlace(cand, 'bolt')) placedBolts.push(cand);
        }

        // 3. MULTI-BOLA (+2 común, +3 raro, +4 muy raro)
        const maxMultis = Math.min(3, 1 + Math.floor(list.length / 22));
        const multiCandidates = list
            .filter(b => !b.special)
            .sort(() => Math.random() - 0.5);
        let usedMulti3 = false;
        let usedMulti4 = false;
        let placedMultis = 0;
        for (let i = 0; i < multiCandidates.length && placedMultis < maxMultis; i++) {
            const roll = Math.random();
            let type = 'multi';
            if (roll < 0.08 && !usedMulti4) {
                type = 'multi4';
                usedMulti4 = true;
            } else if (roll < 0.30 && !usedMulti3) {
                type = 'multi3';
                usedMulti3 = true;
            }
            if (tryPlace(multiCandidates[i], type)) placedMultis++;
        }

        // 4. BLOQUE DE VIDA: 3% con 3+ corazones, sube hasta 20% con 1 corazón (máx. 1 por nivel)
        if (Math.random() < getLifeBrickChance()) {
            const normals = list.filter(b => !b.special);
            const pool = normals.length > 0 ? normals : list;
            const target = pool[Math.floor(Math.random() * pool.length)];
            target.special = 'life';
        }
    }

    function generateClassicBricks(lvl, mode) {
        const list = [];
        const cols = 8;
        const rows = Math.min(10, 4 + (lvl - 1));
        const marginX = 8;
        const topY = 58;
        const gap = 6;
        const brickW = (boardW - marginX * 2 - gap * (cols - 1)) / cols;
        const brickH = 28;
        const seed = Math.floor(Math.random() * 99999) + lvl * 131;

        const playerColors = mode === 'shared'
            ? lobbyRoster.map(p => p.colorId)
            : [myColorId];

        const halfCols = Math.ceil(cols / 2);

        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < halfCols; c++) {
                const n = fbm2D(c * 0.55, r * 0.6, seed);
                const gapThreshold = Math.max(0.14, 0.28 - lvl * 0.015);
                if (r > 0 && n < gapThreshold) continue;

                const hpNoise = fbm2D(c * 0.7 + 10, r * 0.7 + 10, seed + 55);
                let hp = 1;
                if (lvl >= 2 && hpNoise > 0.56) hp = 2;
                if (lvl >= 3 && hpNoise > 0.68) hp = 3;
                if (lvl >= 5 && hpNoise > 0.78) hp = 4;

                const colorIdx = (r + c + lvl) % playerColors.length;
                const colorId = playerColors[colorIdx];

                const mirrorC = cols - 1 - c;
                const positions = mirrorC === c ? [c] : [c, mirrorC];
                positions.forEach((colIdx, mIdx) => {
                    const finalColor = mode === 'shared'
                        ? playerColors[(r + colIdx + lvl + mIdx) % playerColors.length]
                        : colorId;
                    list.push({
                        id: nextEntityId++,
                        x: marginX + colIdx * (brickW + gap),
                        y: topY + r * (brickH + gap),
                        w: brickW,
                        h: brickH,
                        hp,
                        maxHp: hp,
                        colorId: finalColor,
                        hitFlash: 0,
                        special: null
                    });
                });
            }
        }

        if (mode === 'shared' && list.length > 0) {
            playerColors.forEach((cid, i) => {
                if (!list.some(b => b.colorId === cid)) {
                    list[i % list.length].colorId = cid;
                }
            });
        }

        assignSpecialBricks(list, lvl, seed);
        return list;
    }

    function generateArenaBricks(lvl) {
        const list = [];
        const grid = 9;
        const cellSize = 44;
        const gap = 6;
        const totalSize = grid * cellSize + (grid - 1) * gap;
        const startX = (boardW - totalSize) / 2;
        const startY = (boardH - totalSize) / 2;
        const center = (grid - 1) / 2;

        activeTemplate = 1 + Math.floor(Math.random() * 3);
        const seed = Math.floor(Math.random() * 99999) + lvl * 277;
        const densityThreshold = Math.max(0.14, 0.44 - (lvl - 1) * 0.055);
        const occupied = Array.from({ length: grid }, () => Array(grid).fill(false));

        for (let r = 0; r <= center; r++) {
            for (let c = 0; c <= center; c++) {
                const dx = center - c;
                const dy = center - r;
                const dist = Math.hypot(dx, dy);

                let inTemplate = false;
                if (activeTemplate === 1) {
                    const isCross = (dx === 0 || dy === 0) && dist <= 4.1 && dist >= 0.9;
                    const isDiag = Math.abs(dx - dy) <= 0.6 && dist >= 1.3 && dist <= 4.3;
                    inTemplate = isCross || isDiag;
                } else if (activeTemplate === 2) {
                    const isRing = dist >= 1.9 && dist <= 4.15;
                    const isGate = (dx === 0 || dy === 0) && dist >= 2.9;
                    inTemplate = isRing && !isGate;
                } else {
                    const isCore = dx <= 1 && dy <= 1;
                    const isIsland = dx >= 2.5 && dx <= 4 && dy >= 2.5 && dy <= 4;
                    inTemplate = isCore || isIsland;
                }

                if (!inTemplate) continue;

                const n = fbm2D(c * 0.72, r * 0.72, seed);
                if (n < densityThreshold) continue;

                const hpNoise = fbm2D(c * 0.9 + 5, r * 0.9 + 5, seed + 89);
                let hp = 1;
                if (lvl >= 2 && hpNoise > 0.56) hp = 2;
                if (lvl >= 4 && hpNoise > 0.68) hp = 3;
                if (lvl >= 6 && hpNoise > 0.78) hp = 4;

                const pts = [
                    [r, c],
                    [r, grid - 1 - c],
                    [grid - 1 - r, c],
                    [grid - 1 - r, grid - 1 - c]
                ];
                pts.forEach(([rr, cc]) => {
                    if (occupied[rr][cc]) return;
                    occupied[rr][cc] = true;
                    list.push({
                        id: nextEntityId++,
                        x: startX + cc * (cellSize + gap),
                        y: startY + rr * (cellSize + gap),
                        w: cellSize,
                        h: cellSize,
                        hp,
                        maxHp: hp,
                        colorId: 'terracotta',
                        hitFlash: 0,
                        special: null
                    });
                });
            }
        }

        if (list.length < 10) {
            const fallback = [
                [center - 2, center - 2], [center - 2, center + 2],
                [center + 2, center - 2], [center + 2, center + 2],
                [center - 1, center], [center + 1, center],
                [center, center - 1], [center, center + 1],
                [center - 3, center], [center + 3, center],
                [center, center - 3], [center, center + 3]
            ];
            fallback.forEach(([rr, cc]) => {
                if (!occupied[rr][cc]) {
                    occupied[rr][cc] = true;
                    list.push({
                        id: nextEntityId++,
                        x: startX + cc * (cellSize + gap),
                        y: startY + rr * (cellSize + gap),
                        w: cellSize,
                        h: cellSize,
                        hp: 1,
                        maxHp: 1,
                        colorId: 'terracotta',
                        hitFlash: 0,
                        special: null
                    });
                }
            });
        }

        assignSpecialBricks(list, lvl, seed);
        return list;
    }

    // ------------------------------------------------------------------------
    // 10. INICIO DE PARTIDA, BARRAS, VELOCIDAD, COMBOS Y BOLAS
    // ------------------------------------------------------------------------
    function getComboFireTier() {
        if (combo >= 18) return 3;
        if (combo >= 11) return 2;
        if (combo >= 5) return 1;
        return 0;
    }

    function getEffectiveFireLevel(ball) {
        if (!ball) return getComboFireTier();
        const boost = ball.fireTimer > 0 ? (ball.fireLevel || 0) : 0;
        return Math.max(getComboFireTier(), boost);
    }

    function getSpeedMultiplier(fireLevel = 0) {
        const lvlScale = Math.min(2.2, 1 + (level - 1) * 0.12);
        const timeScale = Math.min(1.38, 1 + matchElapsedSec * 0.0045);
        const comboScale = Math.min(1.35, 1 + combo * 0.025);
        const fireScale = 1 + fireLevel * 0.08;
        const slowFactor = performance.now() < activeEffects.slowUntil ? 0.68 : 1;
        return lvlScale * timeScale * comboScale * fireScale * slowFactor;
    }

    function getLevelSpeedMultiplier() {
        return Math.min(2.4, getSpeedMultiplier(getComboFireTier()));
    }

    function getBaseBallSpeed(fireLevel = 0) {
        const base = currentMode === 'arena360' ? 410 : 460;
        return Math.min(1120, base * getSpeedMultiplier(fireLevel));
    }

    function startSoloMatch() {
        cleanupP2P();
        currentMode = 'solo';
        myId = 'solo';
        mySeat = 0;
        isHost = true;
        const savedColor = localStorage.getItem(STORAGE_COLOR);
        myColorId = COLOR_PALETTE.some(c => c.id === savedColor) ? savedColor : COLOR_PALETTE[0].id;
        lobbyRoster = [{
            id: myId,
            nick: myNick,
            colorId: myColorId,
            isHost: true,
            seat: 0
        }];
        score = 0;
        lives = 3;
        level = 1;
        combo = 0;
        maxCombo = 0;
        matchElapsedSec = 0;
        startLevel(1);
    }

    function startMultiplayerMatch() {
        if (!isHost || lobbyRoster.length < 2) return;
        currentMode = lobbyMode;
        assignSeats();
        score = 0;
        lives = 3;
        level = 1;
        combo = 0;
        maxCombo = 0;
        matchElapsedSec = 0;
        startLevel(1);
    }

    function getBasePaddleWidth() {
        if (currentMode === 'solo') return 78;
        if (currentMode === 'shared') {
            const n = Math.max(1, lobbyRoster.length);
            return Math.max(38, Math.round(148 / n));
        }
        return 112;
    }

    function rebuildPaddlesForMatch() {
        const wideBoost = performance.now() < activeEffects.wideUntil ? 1.38 : 1;
        const baseW = getBasePaddleWidth() * wideBoost;
        const thick = 16;

        if (currentMode === 'arena360') {
            const edges = ['bottom', 'top', 'left', 'right'];
            paddles = lobbyRoster.map((p, idx) => {
                const edge = edges[idx] || 'bottom';
                const prev = paddles.find(old => old.id === p.id);
                const norm = prev ? prev.targetNorm : 0.5;
                if (edge === 'bottom' || edge === 'top') {
                    const x = (boardW - baseW) * 0.5;
                    const y = edge === 'bottom' ? boardH - 34 : 18;
                    return {
                        id: p.id, nick: p.nick, colorId: p.colorId, seat: idx, edge,
                        w: baseW, h: thick, x, y, netX: x, netY: y,
                        targetNorm: norm, hitFlash: 0, smashTimer: 0, smashCd: 0, smashPop: 0
                    };
                }
                const x = edge === 'left' ? 18 : boardW - 34;
                const y = (boardH - baseW) * 0.5;
                return {
                    id: p.id, nick: p.nick, colorId: p.colorId, seat: idx, edge,
                    w: thick, h: baseW, x, y, netX: x, netY: y,
                    targetNorm: norm, hitFlash: 0, smashTimer: 0, smashCd: 0, smashPop: 0
                };
            });
            return;
        }

        const n = lobbyRoster.length;
        const gap = 4;
        const totalSpan = n * baseW + (n - 1) * gap;
        const startX = (boardW - totalSpan) / 2;
        const y = boardH - 54;
        paddles = lobbyRoster.map((p, idx) => {
            const x = startX + idx * (baseW + gap);
            const norm = Math.max(0, Math.min(1, x / Math.max(1, boardW - baseW)));
            return {
                id: p.id, nick: p.nick, colorId: p.colorId, seat: idx, edge: 'bottom',
                w: baseW, h: thick, x, y, netX: x, netY: y,
                targetNorm: norm, hitFlash: 0, smashTimer: 0, smashCd: 0, smashPop: 0
            };
        });
    }

    // En cooperativo, cada jugador SIEMPRE aparece con su propia bola
    function spawnInitialBalls() {
        const speed = getBaseBallSpeed(0);
        balls = paddles.map((p) => {
            const b = {
                id: nextEntityId++,
                x: p.x + p.w / 2,
                y: p.y - 12,
                vx: 0,
                vy: -speed,
                r: 9,
                ownerId: p.id,
                colorId: p.colorId,
                stuckToSeat: p.seat,
                fireLevel: 0,
                fireTimer: 0,
                trail: []
            };
            positionStuckBall(b, p);
            return b;
        });
    }

    function positionStuckBall(ball, p) {
        if (!p) return;
        const offset = ball.r + 4;
        if (p.edge === 'bottom') {
            ball.x = p.x + p.w / 2;
            ball.y = p.y - offset;
        } else if (p.edge === 'top') {
            ball.x = p.x + p.w / 2;
            ball.y = p.y + p.h + offset;
        } else if (p.edge === 'left') {
            ball.x = p.x + p.w + offset;
            ball.y = p.y + p.h / 2;
        } else if (p.edge === 'right') {
            ball.x = p.x - offset;
            ball.y = p.y + p.h / 2;
        }
    }

    function launchBallsForPlayer(playerId) {
        let launched = false;
        const speed = getBaseBallSpeed(0);
        balls.forEach((b) => {
            if (b.stuckToSeat === null) return;
            const p = paddles.find(pad => pad.seat === b.stuckToSeat);
            if (!p) return;
            if (playerId !== null && p.id !== playerId) return;

            const angleSpread = (Math.random() - 0.5) * 0.72;
            if (p.edge === 'bottom') {
                b.vx = Math.sin(angleSpread) * speed;
                b.vy = -Math.cos(angleSpread) * speed;
            } else if (p.edge === 'top') {
                b.vx = Math.sin(angleSpread) * speed;
                b.vy = Math.cos(angleSpread) * speed;
            } else if (p.edge === 'left') {
                b.vx = Math.cos(angleSpread) * speed;
                b.vy = Math.sin(angleSpread) * speed;
            } else {
                b.vx = -Math.cos(angleSpread) * speed;
                b.vy = Math.sin(angleSpread) * speed;
            }
            b.ownerId = p.id;
            b.colorId = p.colorId;
            b.stuckToSeat = null;
            launched = true;
        });
        if (launched) {
            sfx('bounce');
            if (isHost && currentMode !== 'solo') broadcast({ type: 'SFX', name: 'bounce' });
        }
        return launched;
    }

    function triggerPaddleSmash(playerId) {
        const p = paddles.find(pad => pad.id === playerId);
        if (!p || p.smashCd > 0) return;
        p.smashTimer = 0.16;
        p.smashCd = 0.34;
        p.smashPop = 8;
    }

    function triggerLaunchOrSmashFor(playerId) {
        const didLaunch = launchBallsForPlayer(playerId);
        if (!didLaunch) {
            triggerPaddleSmash(playerId);
        }
    }

    function addFloatText(x, y, text, color = '#231b15', broadcastFx = false) {
        if (floatTexts.length >= 14) floatTexts.shift();
        floatTexts.push({
            x, y,
            vy: -42,
            text,
            color,
            life: 0.78,
            maxLife: 0.78
        });
        if (broadcastFx && isHost && currentMode !== 'solo') {
            broadcast({ type: 'FX', kind: 'text', x: Math.round(x), y: Math.round(y), text, color });
        }
    }

    function addBoltEffect(x1, y1, x2, y2, color = '#eab308', broadcastFx = false) {
        boltEffects.push({ x1, y1, x2, y2, color, life: 0.2, maxLife: 0.2 });
        if (broadcastFx && isHost && currentMode !== 'solo') {
            broadcast({
                type: 'FX', kind: 'bolt',
                x1: Math.round(x1), y1: Math.round(y1),
                x2: Math.round(x2), y2: Math.round(y2), color
            });
        }
    }

    function addShake(amount, broadcastFx = false) {
        screenShake = Math.max(screenShake, amount);
        if (broadcastFx && isHost && currentMode !== 'solo') {
            broadcast({ type: 'FX', kind: 'shake', amt: amount });
        }
    }

    function applyFxEvent(data) {
        if (data.kind === 'text') addFloatText(data.x, data.y, data.text, data.color, false);
        else if (data.kind === 'bolt') addBoltEffect(data.x1, data.y1, data.x2, data.y2, data.color, false);
        else if (data.kind === 'shake') addShake(data.amt || 5, false);
    }

    function applyBricksShift(dy) {
        for (let i = 0; i < bricks.length; i++) {
            bricks[i].y += dy;
        }
        bricksDirty = true;
    }

    function startLevel(lvl) {
        level = lvl;
        levelTransition = false;
        matchActive = true;
        matchPaused = false;
        combo = 0;
        descentTimer = 0;
        screenShake = 0;
        powerups = [];
        particles = [];
        floatTexts = [];
        boltEffects = [];
        activeEffects = { wideUntil: 0, slowUntil: 0 };

        if (currentMode === 'arena360') {
            boardW = BOARD_ARENA.w;
            boardH = BOARD_ARENA.h;
            bricks = generateArenaBricks(lvl);
        } else {
            boardW = BOARD_CLASSIC.w;
            boardH = BOARD_CLASSIC.h;
            bricks = generateClassicBricks(lvl, currentMode);
        }

        rebuildPaddlesForMatch();
        spawnInitialBalls();
        bricksDirty = true;
        rebuildBgCache();
        rebuildBricksCache();
        const myPad = paddles.find(p => p.id === myId);
        if (myPad) localTargetNorm = myPad.targetNorm;
        lastSentNorm = -1;

        dom.gameOverlay.hidden = true;
        showScreen('game');
        updateHUD();
        resizeCanvas();

        if (currentMode === 'arena360') {
            const tplNames = ['', 'Cruz / X', 'Dona', 'Núcleo + Islas'];
            showBlameToast(`Nivel ${lvl} — ${tplNames[activeTemplate]} (${balls.length} bolas)`, true, 2200);
        } else if (currentMode === 'shared') {
            showBlameToast(`Nivel ${lvl} — ¡${balls.length} bolas y tu color!`, true, 2200);
        } else if (lvl > 1) {
            showBlameToast(`Nivel ${lvl} — ¡Más rápido y ladrillos especiales!`, true, 1800);
        }

        if (currentMode !== 'solo' && isHost) {
            broadcastLevelInit();
        }

        startLoop();
    }

    function broadcastLevelInit() {
        broadcast({
            type: 'LEVEL_INIT',
            mode: currentMode,
            level,
            score,
            lives,
            boardW,
            boardH,
            activeTemplate,
            roster: lobbyRoster,
            paddles: paddles.map(p => ({ ...p })),
            bricks: bricks.map(b => ({ ...b })),
            balls: balls.map(b => ({
                id: b.id, x: b.x, y: b.y, vx: b.vx, vy: b.vy,
                r: b.r, ownerId: b.ownerId, colorId: b.colorId,
                stuckToSeat: b.stuckToSeat, fireLevel: b.fireLevel || 0
            }))
        });
    }

    function applyLevelInit(data) {
        currentMode = data.mode;
        level = data.level;
        score = data.score;
        lives = data.lives;
        boardW = data.boardW;
        boardH = data.boardH;
        activeTemplate = data.activeTemplate || 0;
        lobbyRoster = data.roster || lobbyRoster;
        const me = lobbyRoster.find(p => p.id === myId);
        if (me) mySeat = me.seat || 0;

        paddles = (data.paddles || []).map(p => ({ ...p, netX: p.x, netY: p.y, smashPop: 0 }));
        const myPad = paddles.find(p => p.id === myId);
        if (myPad) localTargetNorm = myPad.targetNorm;
        lastSentNorm = -1;

        bricks = data.bricks || [];
        clientBrickMap = new Map(bricks.map(b => [b.id, b]));
        bricksDirty = true;
        rebuildBgCache();
        rebuildBricksCache();
        balls = (data.balls || []).map(b => ({ ...b, fireLevel: b.fireLevel || 0, fireTimer: 0, trail: [] }));
        powerups = [];
        particles = [];
        floatTexts = [];
        boltEffects = [];
        combo = 0;
        screenShake = 0;
        matchActive = true;
        levelTransition = false;
        dom.gameOverlay.hidden = true;
        showScreen('game');
        updateHUD();
        resizeCanvas();
        startLoop();
    }

    // Recepción de paquete compacto de alta frecuencia { t: 'S', ... }
    function applyCompactState(data) {
        score = data.sc;
        level = data.lv;
        lives = data.li;
        if (typeof data.co === 'number') combo = data.co;

        const now = performance.now();
        if (Array.isArray(data.e)) {
            activeEffects.wideUntil = data.e[0] > 0 ? now + data.e[0] : 0;
            activeEffects.slowUntil = data.e[1] > 0 ? now + data.e[1] : 0;
        }

        if (Array.isArray(data.p)) {
            for (let i = 0; i < data.p.length && i < paddles.length; i++) {
                const np = data.p[i];
                const lp = paddles[i];
                lp.netX = np[0];
                lp.netY = np[1];
                lp.w = np[2];
                lp.h = np[3];
                lp.hitFlash = np[4] / 100;
                lp.smashPop = np[5] || 0;
                if (lp.id === myId) {
                    const dx = lp.netX - lp.x;
                    const dy = lp.netY - lp.y;
                    if (Math.abs(dx) > 32) lp.x += dx * 0.35;
                    if (Math.abs(dy) > 32) lp.y += dy * 0.35;
                }
            }
        }

        if (Array.isArray(data.b)) {
            const seen = new Set();
            for (let i = 0; i < data.b.length; i++) {
                const nb = data.b[i];
                const bid = nb[0];
                seen.add(bid);
                let lb = balls.find(b => b.id === bid);
                if (!lb) {
                    lb = {
                        id: bid,
                        x: nb[1],
                        y: nb[2],
                        netX: nb[1],
                        netY: nb[2],
                        vx: nb[3],
                        vy: nb[4],
                        r: 9,
                        ownerId: '',
                        colorId: getColorIdByIndex(nb[5]),
                        stuckToSeat: nb[6] >= 0 ? nb[6] : null,
                        fireLevel: nb[7] || 0,
                        fireTimer: 0,
                        trail: []
                    };
                    balls.push(lb);
                } else {
                    lb.netX = nb[1];
                    lb.netY = nb[2];
                    lb.vx = nb[3];
                    lb.vy = nb[4];
                    lb.colorId = getColorIdByIndex(nb[5]);
                    lb.stuckToSeat = nb[6] >= 0 ? nb[6] : null;
                    lb.fireLevel = nb[7] || 0;
                    const dist = Math.hypot(lb.netX - lb.x, lb.netY - lb.y);
                    if (dist > 120 || lb.stuckToSeat !== null) {
                        lb.x = lb.netX;
                        lb.y = lb.netY;
                    }
                }
            }
            balls = balls.filter(b => seen.has(b.id));
        }

        if (Array.isArray(data.u)) {
            const seenPu = new Set();
            const nextPowerups = [];
            for (let i = 0; i < data.u.length; i++) {
                const u = data.u[i];
                const uid = u[0];
                seenPu.add(uid);
                let lp = powerups.find(item => item.id === uid);
                if (!lp) {
                    lp = { id: uid, x: u[1], y: u[2], netX: u[1], netY: u[2], type: u[3], r: 14, vx: 0, vy: 0 };
                } else {
                    lp.netX = u[1];
                    lp.netY = u[2];
                    lp.type = u[3];
                    if (Math.hypot(lp.netX - lp.x, lp.netY - lp.y) > 120) {
                        lp.x = lp.netX;
                        lp.y = lp.netY;
                    }
                }
                nextPowerups.push(lp);
            }
            powerups = nextPowerups;
        }

        updateHUD();
    }

    function applyBrickHitEvent(data) {
        const b = clientBrickMap.get(data.id);
        if (!b) return;
        b.hp = data.hp;
        b.hitFlash = 1;
        bricksDirty = true;
        spawnParticles(b.x + b.w / 2, b.y + b.h / 2, data.color || '#d94f30', data.hp <= 0 ? 6 : 3);
        if (data.hp <= 0) {
            bricks = bricks.filter(item => item.id !== data.id);
            clientBrickMap.delete(data.id);
        }
        updateHUD();
    }

    // ------------------------------------------------------------------------
    // 11. FÍSICA Y SIMULACIÓN (AUToritativa en Solo/Host + Predicción en Cliente)
    // ------------------------------------------------------------------------
    function spawnParticles(x, y, color, count) {
        const MAX_PARTICLES = 40;
        const allowed = Math.min(count, MAX_PARTICLES - particles.length);
        if (allowed <= 0) return;
        for (let i = 0; i < allowed; i++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 70 + Math.random() * 185;
            const maxLife = 0.24 + Math.random() * 0.28;
            particles.push({
                x, y,
                vx: Math.cos(ang) * spd,
                vy: Math.sin(ang) * spd,
                life: maxLife,
                maxLife,
                color,
                size: 3.5 + Math.random() * 3.5
            });
        }
    }

    function maybeSpawnPowerup(brick) {
        if (Math.random() > 0.16) return;
        // Las vidas extra ahora salen exclusivamente del bloque especial de vida
        const types = ['M', 'G', 'S'];
        const type = types[Math.floor(Math.random() * types.length)];
        const speed = 140;
        let vx = 0;
        let vy = speed;
        if (currentMode === 'arena360') {
            const target = paddles[Math.floor(Math.random() * paddles.length)];
            if (target) {
                const tx = target.x + target.w / 2;
                const ty = target.y + target.h / 2;
                const ang = Math.atan2(ty - (brick.y + brick.h / 2), tx - (brick.x + brick.w / 2));
                vx = Math.cos(ang) * speed;
                vy = Math.sin(ang) * speed;
            }
        }
        powerups.push({
            id: nextEntityId++,
            x: brick.x + brick.w / 2,
            y: brick.y + brick.h / 2,
            vx,
            vy,
            type,
            r: 14
        });
    }

    function applyPowerup(type) {
        sfx('coin');
        if (currentMode !== 'solo' && isHost) broadcast({ type: 'SFX', name: 'coin' });

        if (type === 'M') {
            const extras = [];
            balls.forEach((b) => {
                if (balls.length + extras.length >= MAX_BALLS) return;
                const spd = Math.hypot(b.vx, b.vy) || getBaseBallSpeed(getEffectiveFireLevel(b));
                const ang = Math.atan2(b.vy, b.vx);
                extras.push({
                    id: nextEntityId++,
                    x: b.x,
                    y: b.y,
                    vx: Math.cos(ang + 0.35) * spd,
                    vy: Math.sin(ang + 0.35) * spd,
                    r: b.r,
                    ownerId: b.ownerId,
                    colorId: b.colorId,
                    stuckToSeat: null,
                    fireLevel: b.fireLevel || 0,
                    fireTimer: b.fireTimer || 0,
                    trail: []
                });
            });
            balls.push(...extras);
            notifyGood('¡MULTI-BOLA!');
        } else if (type === 'G') {
            activeEffects.wideUntil = performance.now() + 9500;
            updatePaddleWidths();
            notifyGood('¡Barras Gigantes!');
        } else if (type === 'S') {
            activeEffects.slowUntil = performance.now() + 8000;
            notifyGood('¡Bola Lenta!');
        } else if (type === '+' && currentMode !== 'solo') {
            lives = Math.min(maxLives, lives + 1);
            notifyGood('¡+1 Vida Compartida!');
        }
    }

    function notifyGood(msg) {
        showBlameToast(msg, true, 1700);
        if (currentMode !== 'solo' && isHost) {
            broadcast({ type: 'BLAME', msg, good: true });
        }
    }

    function notifyBlame(msg) {
        showBlameToast(msg, false, 2600);
        if (currentMode !== 'solo' && isHost) {
            broadcast({ type: 'BLAME', msg, good: false });
        }
    }

    function updatePaddleWidths() {
        const wideBoost = performance.now() < activeEffects.wideUntil ? 1.38 : 1;
        const targetW = getBasePaddleWidth() * wideBoost;
        paddles.forEach((p) => {
            if (p.edge === 'bottom' || p.edge === 'top') {
                const cx = p.x + p.w / 2;
                p.w = targetW;
                p.x = Math.max(0, Math.min(boardW - p.w, cx - p.w / 2));
            } else {
                const cy = p.y + p.h / 2;
                p.h = targetW;
                p.y = Math.max(0, Math.min(boardH - p.h, cy - p.h / 2));
            }
        });
    }

    function normToCanonicalPos(p, norm) {
        if (p.edge === 'bottom') return norm * (boardW - p.w);
        if (p.edge === 'top') return (1 - norm) * (boardW - p.w);
        if (p.edge === 'left') return norm * (boardH - p.h);
        return (1 - norm) * (boardH - p.h);
    }

    function updatePaddles(dt) {
        const moveDir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
        if (moveDir !== 0) {
            localTargetNorm = Math.max(0, Math.min(1, localTargetNorm + moveDir * dt * 1.25));
        }

        const myPad = paddles.find(p => p.id === myId);
        if (myPad) {
            myPad.targetNorm = localTargetNorm;
        }

        // --- MODO CLIENTE: Predicción local instantánea (0ms lag percibido) ---
        if (!isHost && currentMode !== 'solo') {
            const otherLerp = 1 - Math.exp(-26 * dt);
            const gap = 3;
            paddles.forEach((p, idx) => {
                p.hitFlash = Math.max(0, p.hitFlash - dt * 4);
                if (p.id === myId) {
                    const desired = normToCanonicalPos(p, localTargetNorm);
                    if (p.edge === 'bottom' || p.edge === 'top') {
                        let nx = desired;
                        if (currentMode === 'shared') {
                            const minX = idx === 0 ? 0 : paddles[idx - 1].x + paddles[idx - 1].w + gap;
                            const maxX = idx === paddles.length - 1 ? boardW - p.w : paddles[idx + 1].x - p.w - gap;
                            nx = Math.max(minX, Math.min(maxX, nx));
                        }
                        p.x = nx;
                    } else {
                        p.y = desired;
                    }
                } else {
                    if (typeof p.netX === 'number') p.x += (p.netX - p.x) * otherLerp;
                    if (typeof p.netY === 'number') p.y += (p.netY - p.y) * otherLerp;
                }
            });

            // Enviar input compacto solo cuando cambia (>= 16ms)
            const now = performance.now();
            const qNorm = Math.round(localTargetNorm * 1000) / 1000;
            if (now - lastInputSendAt >= 16 && Math.abs(qNorm - lastSentNorm) > 0.001 && conn && conn.open) {
                lastInputSendAt = now;
                lastSentNorm = qNorm;
                conn.send({ t: 'I', n: qNorm });
            }
            return;
        }

        // --- MODO HOST / SOLO: Respuesta rápida (34) ---
        const maxLerp = 1 - Math.exp(-34 * dt);

        if (currentMode === 'arena360') {
            paddles.forEach((p) => {
                p.hitFlash = Math.max(0, p.hitFlash - dt * 4);
                const desired = normToCanonicalPos(p, p.targetNorm);
                if (p.edge === 'bottom' || p.edge === 'top') {
                    p.x += (desired - p.x) * maxLerp;
                } else {
                    p.y += (desired - p.y) * maxLerp;
                }
            });
            return;
        }

        // 'solo' y 'shared' — barras en la misma fila que CHOCAN entre sí
        const gap = 3;
        paddles.forEach((p) => {
            p.hitFlash = Math.max(0, p.hitFlash - dt * 4);
            const desired = p.targetNorm * (boardW - p.w);
            p.x += (desired - p.x) * maxLerp;
        });

        for (let iter = 0; iter < 4; iter++) {
            for (let i = 0; i < paddles.length; i++) {
                const p = paddles[i];
                const minX = i === 0 ? 0 : paddles[i - 1].x + paddles[i - 1].w + gap;
                const maxX = i === paddles.length - 1
                    ? boardW - p.w
                    : paddles[i + 1].x - p.w - gap;
                if (p.x < minX) {
                    const overlap = minX - p.x;
                    if (i > 0) {
                        p.x = minX - overlap * 0.5;
                        paddles[i - 1].x = Math.max(0, paddles[i - 1].x - overlap * 0.5);
                    } else {
                        p.x = 0;
                    }
                }
                if (p.x > maxX) {
                    const overlap = p.x - maxX;
                    if (i < paddles.length - 1) {
                        p.x = maxX + overlap * 0.5;
                        paddles[i + 1].x = Math.min(boardW - paddles[i + 1].w, paddles[i + 1].x + overlap * 0.5);
                    } else {
                        p.x = boardW - p.w;
                    }
                }
            }
            for (let i = 0; i < paddles.length; i++) {
                if (i === 0) paddles[i].x = Math.max(0, paddles[i].x);
                else paddles[i].x = Math.max(paddles[i - 1].x + paddles[i - 1].w + gap, paddles[i].x);
            }
            for (let i = paddles.length - 1; i >= 0; i--) {
                if (i === paddles.length - 1) paddles[i].x = Math.min(boardW - paddles[i].w, paddles[i].x);
                else paddles[i].x = Math.min(paddles[i + 1].x - paddles[i].w - gap, paddles[i].x);
            }
        }
    }

    function damageBrickAtIndex(k, dmg, sourceBall, ignoreChain = false) {
        const br = bricks[k];
        if (!br) return false;
        const oldHp = br.hp;
        br.hp -= dmg;
        br.hitFlash = 1;
        bricksDirty = true;
        const col = getBrickColors(br).fill;
        const cx = br.x + br.w / 2;
        const cy = br.y + br.h / 2;
        const destroyed = br.hp <= 0;

        spawnParticles(cx, cy, col, destroyed ? 6 : 3);
        if (destroyed) {
            const special = br.special;
            bricks.splice(k, 1);

            const prevTier = getComboFireTier();
            combo += 1;
            if (combo > maxCombo) maxCombo = combo;
            const newTier = getComboFireTier();
            const pts = 10 * br.maxHp * (1 + Math.floor(combo / 4));
            score += pts;
            maybeSpawnPowerup(br);

            if (combo >= 3 && (combo % 3 === 0 || newTier > prevTier)) {
                const label = newTier > prevTier ? `🔥 FUEGO NV.${newTier}!` : `x${combo}!`;
                addFloatText(cx, cy - 6, label, newTier > prevTier ? FIRE_COLORS[newTier] : '#231b15', true);
            }

            sfx('hit');
            if (currentMode !== 'solo' && isHost) {
                broadcast({ type: 'SFX', name: 'hit' });
                broadcast({ type: 'BRICK_HIT', id: br.id, hp: 0, color: col });
            }

            // Efectos de ladrillos especiales
            if (special && !ignoreChain) {
                triggerSpecialBrick(special, cx, cy, br, sourceBall);
            }
        } else {
            score += 5;
            sfx('bounce');
            if (currentMode !== 'solo' && isHost) {
                broadcast({ type: 'SFX', name: 'bounce' });
                broadcast({ type: 'BRICK_HIT', id: br.id, hp: br.hp, color: col });
            }
        }
        return destroyed && oldHp <= (sourceBall ? getEffectiveFireLevel(sourceBall) : 0);
    }

    function triggerSpecialBrick(special, cx, cy, originBrick, sourceBall) {
        if (special === 'bomb') {
            addShake(9, true);
            addFloatText(cx, cy, '¡BOOM!', '#b91c1c', true);
            spawnParticles(cx, cy, '#d94f30', 10);
            const radiusSq = 98 * 98;
            const targets = [];
            for (let i = 0; i < bricks.length; i++) {
                const tb = bricks[i];
                const ddx = (tb.x + tb.w / 2) - cx;
                const ddy = (tb.y + tb.h / 2) - cy;
                if (ddx * ddx + ddy * ddy <= radiusSq) targets.push(tb.id);
            }
            targets.forEach((tid) => {
                const idx = bricks.findIndex(b => b.id === tid);
                if (idx >= 0) damageBrickAtIndex(idx, 2, sourceBall, false);
            });
        } else if (special === 'multi' || special === 'multi3' || special === 'multi4') {
            const spawnCount = special === 'multi4' ? 4 : (special === 'multi3' ? 3 : 2);
            const label = spawnCount === 4 ? '+4 BOLAS!!' : (spawnCount === 3 ? '+3 BOLAS!' : '+2 BOLAS');
            const color = spawnCount === 4 ? '#6d28d9' : (spawnCount === 3 ? '#c2410c' : '#b45309');
            addFloatText(cx, cy, label, color, true);
            if (spawnCount >= 3) addShake(spawnCount === 4 ? 7 : 4, true);
            const spd = getBaseBallSpeed(sourceBall ? getEffectiveFireLevel(sourceBall) : 0);
            const colorId = sourceBall ? sourceBall.colorId : myColorId;
            const ownerId = sourceBall ? sourceBall.ownerId : myId;
            for (let m = 0; m < spawnCount; m++) {
                if (balls.length >= MAX_BALLS) break;
                const ang = (Math.PI * 2 * m) / spawnCount + Math.random() * 0.6;
                balls.push({
                    id: nextEntityId++,
                    x: cx,
                    y: cy,
                    vx: Math.cos(ang) * spd,
                    vy: Math.sin(ang) * spd,
                    r: 9,
                    ownerId,
                    colorId,
                    stuckToSeat: null,
                    fireLevel: sourceBall ? sourceBall.fireLevel : 0,
                    fireTimer: sourceBall ? sourceBall.fireTimer : 0,
                    trail: []
                });
            }
            sfx('coin');
            if (currentMode !== 'solo' && isHost) broadcast({ type: 'SFX', name: 'coin' });
        } else if (special === 'bolt') {
            addShake(6, true);
            addFloatText(cx, cy, '¡RAYO!', '#1d4ed8', true);
            const targets = [];
            if (currentMode === 'arena360') {
                addBoltEffect(cx - 170, cy, cx + 170, cy, '#2563eb', true);
                addBoltEffect(cx, cy - 170, cx, cy + 170, '#2563eb', true);
                for (let i = 0; i < bricks.length; i++) {
                    const tb = bricks[i];
                    const tcx = tb.x + tb.w / 2;
                    const tcy = tb.y + tb.h / 2;
                    const inRow = Math.abs(tcy - cy) < 18 && Math.abs(tcx - cx) < 175;
                    const inCol = Math.abs(tcx - cx) < 18 && Math.abs(tcy - cy) < 175;
                    if (inRow || inCol) targets.push(tb.id);
                }
            } else {
                addBoltEffect(0, cy, boardW, cy, '#2563eb', true);
                for (let i = 0; i < bricks.length; i++) {
                    const tb = bricks[i];
                    if (Math.abs((tb.y + tb.h / 2) - cy) < 18) targets.push(tb.id);
                }
            }
            targets.forEach((tid) => {
                const idx = bricks.findIndex(b => b.id === tid);
                if (idx >= 0) damageBrickAtIndex(idx, 2, sourceBall, false);
            });
        } else if (special === 'life') {
            lives = Math.min(maxLives, lives + 1);
            addFloatText(cx, cy, '+1 ❤️', '#be123c', true);
            notifyGood('¡+1 Vida!');
            sfx('coin');
            if (currentMode !== 'solo' && isHost) broadcast({ type: 'SFX', name: 'coin' });
        }
    }

    function normalizeBallSpeed(b) {
        const target = getBaseBallSpeed(getEffectiveFireLevel(b));
        const cur = Math.hypot(b.vx, b.vy);
        if (cur > 0.001) {
            const next = cur + (target - cur) * 0.12;
            b.vx = (b.vx / cur) * next;
            b.vy = (b.vy / cur) * next;
        }
    }

    function stepSimulation(dt) {
        updatePaddleWidths();
        updatePaddles(dt);

        // Decaimiento de screen shake, textos y rayos
        if (screenShake > 0) screenShake = Math.max(0, screenShake - dt * 28);
        for (let i = floatTexts.length - 1; i >= 0; i--) {
            const ft = floatTexts[i];
            ft.y += ft.vy * dt;
            ft.life -= dt;
            if (ft.life <= 0) floatTexts.splice(i, 1);
        }
        for (let i = boltEffects.length - 1; i >= 0; i--) {
            boltEffects[i].life -= dt;
            if (boltEffects[i].life <= 0) boltEffects.splice(i, 1);
        }

        // Partículas y flashes
        for (let i = particles.length - 1; i >= 0; i--) {
            const pt = particles[i];
            pt.x += pt.vx * dt;
            pt.y += pt.vy * dt;
            pt.vy += 240 * dt;
            pt.life -= dt;
            if (pt.life <= 0) particles.splice(i, 1);
        }
        bricks.forEach((b) => {
            if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt * 5);
        });
        paddles.forEach((p) => {
            if (p.smashTimer > 0) p.smashTimer = Math.max(0, p.smashTimer - dt);
            if (p.smashCd > 0) p.smashCd = Math.max(0, p.smashCd - dt);
            if (isHost || currentMode === 'solo') {
                p.smashPop = p.smashTimer > 0 ? Math.round((p.smashTimer / 0.16) * 8) : 0;
            }
        });

        // Estelas ligeras
        balls.forEach((b) => {
            if (b.fireTimer > 0) b.fireTimer = Math.max(0, b.fireTimer - dt);
            b.trail.push({ x: b.x, y: b.y });
            if (b.trail.length > 6) b.trail.shift();
        });

        // --- MODO CLIENTE: Extrapolación continua 60/120fps + suavizado exponencial ---
        if (!isHost && currentMode !== 'solo') {
            const activeEdges = new Set(paddles.map(p => p.edge));
            const pull = 1 - Math.exp(-16 * dt);
            const puLerp = 1 - Math.exp(-18 * dt);

            for (let i = 0; i < powerups.length; i++) {
                const pu = powerups[i];
                if (typeof pu.netX === 'number') pu.x += (pu.netX - pu.x) * puLerp;
                if (typeof pu.netY === 'number') pu.y += (pu.netY - pu.y) * puLerp;
            }

            balls.forEach((b) => {
                if (b.stuckToSeat !== null) {
                    const ownerPad = paddles.find(p => p.seat === b.stuckToSeat);
                    if (ownerPad) positionStuckBall(b, ownerPad);
                    b.netX = b.x;
                    b.netY = b.y;
                    return;
                }

                // Avanzar tanto el ancla autoritativa como la posición visual entre paquetes
                if (typeof b.netX !== 'number') b.netX = b.x;
                if (typeof b.netY !== 'number') b.netY = b.y;
                b.netX += b.vx * dt;
                b.netY += b.vy * dt;
                b.x += b.vx * dt;
                b.y += b.vy * dt;

                // Rebote predictivo contra paredes sólidas
                if (b.x - b.r < 0 && !(currentMode === 'arena360' && activeEdges.has('left'))) {
                    b.x = b.r;
                    b.netX = Math.max(b.r, b.netX);
                    b.vx = Math.abs(b.vx);
                }
                if (b.x + b.r > boardW && !(currentMode === 'arena360' && activeEdges.has('right'))) {
                    b.x = boardW - b.r;
                    b.netX = Math.min(boardW - b.r, b.netX);
                    b.vx = -Math.abs(b.vx);
                }
                if (b.y - b.r < 0 && !(currentMode === 'arena360' && activeEdges.has('top'))) {
                    b.y = b.r;
                    b.netY = Math.max(b.r, b.netY);
                    b.vy = Math.abs(b.vy);
                }

                // Rebote predictivo contra barras (evita atravesar la paleta antes del paquete del host)
                for (let pi = 0; pi < paddles.length; pi++) {
                    const p = paddles[pi];
                    const cx = Math.max(p.x, Math.min(b.x, p.x + p.w));
                    const cy = Math.max(p.y, Math.min(b.y, p.y + p.h));
                    const dx = b.x - cx;
                    const dy = b.y - cy;
                    if (dx * dx + dy * dy <= b.r * b.r) {
                        if (p.edge === 'bottom' && b.vy > 0) {
                            b.y = p.y - b.r - 1;
                            b.netY = b.y;
                            b.vy = -Math.abs(b.vy);
                        } else if (p.edge === 'top' && b.vy < 0) {
                            b.y = p.y + p.h + b.r + 1;
                            b.netY = b.y;
                            b.vy = Math.abs(b.vy);
                        } else if (p.edge === 'left' && b.vx < 0) {
                            b.x = p.x + p.w + b.r + 1;
                            b.netX = b.x;
                            b.vx = Math.abs(b.vx);
                        } else if (p.edge === 'right' && b.vx > 0) {
                            b.x = p.x - b.r - 1;
                            b.netX = b.x;
                            b.vx = -Math.abs(b.vx);
                        }
                        break;
                    }
                }

                // Corrección continua e independiente de los FPS hacia el ancla autoritativa
                b.x += (b.netX - b.x) * pull;
                b.y += (b.netY - b.y) * pull;
            });
            return;
        }

        // Aceleración gradual + descenso de ladrillos mientras haya al menos una bola en juego
        const anyMoving = balls.some(b => b.stuckToSeat === null);
        if (anyMoving) {
            matchElapsedSec += dt;
            if (currentMode !== 'arena360' && bricks.length > 0) {
                descentTimer += dt;
                const descentInterval = Math.max(9, 14 - (level - 1) * 0.7);
                if (descentTimer >= descentInterval) {
                    descentTimer = 0;
                    const dy = 16;
                    applyBricksShift(dy);
                    sfx('tick');
                    if (currentMode !== 'solo' && isHost) {
                        broadcast({ type: 'BRICKS_SHIFT', dy });
                        broadcast({ type: 'SFX', name: 'tick' });
                    }
                    const padY = paddles[0] ? paddles[0].y : boardH - 54;
                    if (bricks.some(br => br.y + br.h >= padY - 14)) {
                        endMatch(false, '¡Los ladrillos llegaron abajo!');
                        return;
                    }
                }
            }
        }

        // Power-ups
        for (let i = powerups.length - 1; i >= 0; i--) {
            const pu = powerups[i];
            pu.x += pu.vx * dt;
            pu.y += pu.vy * dt;

            let caught = false;
            for (const p of paddles) {
                if (
                    pu.x + pu.r >= p.x && pu.x - pu.r <= p.x + p.w &&
                    pu.y + pu.r >= p.y && pu.y - pu.r <= p.y + p.h
                ) {
                    applyPowerup(pu.type);
                    caught = true;
                    break;
                }
            }
            if (caught || pu.x < -30 || pu.x > boardW + 30 || pu.y < -30 || pu.y > boardH + 30) {
                powerups.splice(i, 1);
            }
        }

        const activeEdges = new Set(paddles.map(p => p.edge));
        const subSteps = 3;
        const sdt = dt / subSteps;

        for (let bi = balls.length - 1; bi >= 0; bi--) {
            const b = balls[bi];

            if (b.stuckToSeat !== null) {
                const ownerPad = paddles.find(p => p.seat === b.stuckToSeat) || paddles[0];
                positionStuckBall(b, ownerPad);
                continue;
            }

            normalizeBallSpeed(b);

            let lostEdge = null;
            for (let s = 0; s < subSteps; s++) {
                b.x += b.vx * sdt;
                b.y += b.vy * sdt;

                if (b.x - b.r <= 0) {
                    if (currentMode === 'arena360' && activeEdges.has('left')) {
                        if (b.x + b.r < 0) { lostEdge = 'left'; break; }
                    } else {
                        b.x = b.r;
                        b.vx = Math.abs(b.vx);
                        sfx('tick');
                    }
                }
                if (b.x + b.r >= boardW) {
                    if (currentMode === 'arena360' && activeEdges.has('right')) {
                        if (b.x - b.r > boardW) { lostEdge = 'right'; break; }
                    } else {
                        b.x = boardW - b.r;
                        b.vx = -Math.abs(b.vx);
                        sfx('tick');
                    }
                }
                if (b.y - b.r <= 0) {
                    if (currentMode === 'arena360' && activeEdges.has('top')) {
                        if (b.y + b.r < 0) { lostEdge = 'top'; break; }
                    } else {
                        b.y = b.r;
                        b.vy = Math.abs(b.vy);
                        sfx('tick');
                    }
                }
                if (b.y + b.r >= boardH) {
                    if (b.y - b.r > boardH) { lostEdge = 'bottom'; break; }
                }

                // Colisión con barras
                for (const p of paddles) {
                    const cx = Math.max(p.x, Math.min(b.x, p.x + p.w));
                    const cy = Math.max(p.y, Math.min(b.y, p.y + p.h));
                    const dx = b.x - cx;
                    const dy = b.y - cy;
                    if (dx * dx + dy * dy <= b.r * b.r) {
                        const spd = Math.hypot(b.vx, b.vy) || getBaseBallSpeed(getEffectiveFireLevel(b));
                        if (p.edge === 'bottom' && b.vy > 0) {
                            const hit = ((b.x - (p.x + p.w / 2)) / (p.w / 2));
                            const ang = Math.max(-1.12, Math.min(1.12, hit * 1.05));
                            b.vx = Math.sin(ang) * spd;
                            b.vy = -Math.cos(ang) * spd;
                            b.y = p.y - b.r - 1;
                            onBallHitPaddle(b, p);
                        } else if (p.edge === 'top' && b.vy < 0) {
                            const hit = ((b.x - (p.x + p.w / 2)) / (p.w / 2));
                            const ang = Math.max(-1.12, Math.min(1.12, hit * 1.05));
                            b.vx = Math.sin(ang) * spd;
                            b.vy = Math.cos(ang) * spd;
                            b.y = p.y + p.h + b.r + 1;
                            onBallHitPaddle(b, p);
                        } else if (p.edge === 'left' && b.vx < 0) {
                            const hit = ((b.y - (p.y + p.h / 2)) / (p.h / 2));
                            const ang = Math.max(-1.12, Math.min(1.12, hit * 1.05));
                            b.vx = Math.cos(ang) * spd;
                            b.vy = Math.sin(ang) * spd;
                            b.x = p.x + p.w + b.r + 1;
                            onBallHitPaddle(b, p);
                        } else if (p.edge === 'right' && b.vx > 0) {
                            const hit = ((b.y - (p.y + p.h / 2)) / (p.h / 2));
                            const ang = Math.max(-1.12, Math.min(1.12, hit * 1.05));
                            b.vx = -Math.cos(ang) * spd;
                            b.vy = Math.sin(ang) * spd;
                            b.x = p.x - b.r - 1;
                            onBallHitPaddle(b, p);
                        }
                        break;
                    }
                }

                // Colisión con ladrillos (con niveles de fuego y perforación)
                for (let k = bricks.length - 1; k >= 0; k--) {
                    const br = bricks[k];
                    const cx = Math.max(br.x, Math.min(b.x, br.x + br.w));
                    const cy = Math.max(br.y, Math.min(b.y, br.y + br.h));
                    const dx = b.x - cx;
                    const dy = b.y - cy;
                    if (dx * dx + dy * dy <= b.r * b.r) {
                        const fireLvl = getEffectiveFireLevel(b);
                        const dmg = 1 + fireLvl; // Nv.0=1, Nv.1=2, Nv.2=3, Nv.3=4
                        // Fuego Nv.3 puede romper cualquier color incluso en Barra Compartida
                        const canDamage = currentMode !== 'shared' || b.colorId === br.colorId || fireLvl >= 3;

                        const bounceOff = () => {
                            const overlapX = (b.r + br.w / 2) - Math.abs(b.x - (br.x + br.w / 2));
                            const overlapY = (b.r + br.h / 2) - Math.abs(b.y - (br.y + br.h / 2));
                            if (overlapX < overlapY) {
                                b.vx = -b.vx;
                                b.x += b.x < br.x + br.w / 2 ? -overlapX : overlapX;
                            } else {
                                b.vy = -b.vy;
                                b.y += b.y < br.y + br.h / 2 ? -overlapY : overlapY;
                            }
                        };

                        if (canDamage) {
                            const pierced = damageBrickAtIndex(k, dmg, b, false);
                            if (!pierced) bounceOff();
                        } else {
                            bounceOff();
                            br.hitFlash = 0.4;
                            spawnParticles(cx, cy, '#fffaf2', 3);
                            sfx('tick');
                            if (currentMode !== 'solo' && isHost) broadcast({ type: 'SFX', name: 'tick' });
                        }
                        break;
                    }
                }
            }

            if (lostEdge) {
                balls.splice(bi, 1);
                if (balls.length === 0) {
                    handleBallLost(b.x, lostEdge);
                }
            }
        }

        // Nivel completado
        if (matchActive && !levelTransition && bricks.length === 0) {
            levelTransition = true;
            score += 100 * level;
            sfx('victory');
            if (currentMode === 'solo') {
                saveBestSolo();
                showLevelClearOverlay(level, score);
            } else if (isHost) {
                broadcast({ type: 'SFX', name: 'victory' });
                broadcast({ type: 'LEVEL_CLEAR', level, score });
                showLevelClearOverlay(level, score);
            }
        }

        updateHUD();

        // Broadcast compacto a ~35Hz (cada 28ms) para evitar congestión/ráfagas en WebRTC
        if (currentMode !== 'solo' && isHost && matchActive) {
            const now = performance.now();
            if (now - lastStateSendAt >= 28) {
                lastStateSendAt = now;
                const wideRem = Math.max(0, Math.round(activeEffects.wideUntil - now));
                const slowRem = Math.max(0, Math.round(activeEffects.slowUntil - now));
                broadcast({
                    t: 'S',
                    sc: score,
                    lv: level,
                    li: lives,
                    co: combo,
                    e: [wideRem, slowRem],
                    p: paddles.map(p => [
                        Math.round(p.x),
                        Math.round(p.y),
                        Math.round(p.w),
                        Math.round(p.h),
                        Math.round(p.hitFlash * 100),
                        p.smashPop || 0
                    ]),
                    b: balls.map(b => [
                        b.id,
                        Math.round(b.x),
                        Math.round(b.y),
                        Math.round(b.vx),
                        Math.round(b.vy),
                        getColorIndex(b.colorId),
                        b.stuckToSeat === null ? -1 : b.stuckToSeat,
                        getEffectiveFireLevel(b)
                    ]),
                    u: powerups.map(pu => [
                        pu.id,
                        Math.round(pu.x),
                        Math.round(pu.y),
                        pu.type
                    ])
                });
            }
        }
    }

    function onBallHitPaddle(ball, paddle) {
        ball.ownerId = paddle.id;
        ball.colorId = paddle.colorId;
        paddle.hitFlash = 1;
        if (currentMode !== 'arena360' && Math.abs(ball.vy) < 95) {
            ball.vy = ball.vy >= 0 ? 115 : -115;
        }
        // ¿Parry / Remate activo?
        if (paddle.smashTimer > 0) {
            combo += 2;
            if (combo > maxCombo) maxCombo = combo;
            ball.fireLevel = Math.min(3, Math.max(getComboFireTier(), ball.fireLevel || 0) + 1);
            ball.fireTimer = 6.5;
            addShake(6, true);
            addFloatText(ball.x, ball.y - 18, `¡REMATE! 🔥 NV.${ball.fireLevel}`, FIRE_COLORS[ball.fireLevel], true);
            sfx('shoot');
            if (currentMode !== 'solo' && isHost) broadcast({ type: 'SFX', name: 'shoot' });
        } else {
            // Sin remate se reinicia el combo (mantiene incentivo activo)
            combo = 0;
            sfx('bounce');
            if (currentMode !== 'solo' && isHost) broadcast({ type: 'SFX', name: 'bounce' });
        }
    }

    function handleBallLost(lastX, lostEdge) {
        lives -= 1;
        combo = 0;
        sfx('defeat');
        if (currentMode !== 'solo' && isHost) broadcast({ type: 'SFX', name: 'defeat' });

        if (currentMode === 'solo') {
            if (lives <= 0) {
                saveBestSolo();
                endMatch(false, 'Te quedaste sin vidas.');
                return;
            }
            showBlameToast('¡Perdiste una vida!', false, 1800);
            spawnInitialBalls();
            return;
        }

        if (currentMode === 'shared') {
            let closest = paddles[0];
            let bestDist = Infinity;
            paddles.forEach((p) => {
                const d = Math.abs(p.x + p.w / 2 - lastX);
                if (d < bestDist) {
                    bestDist = d;
                    closest = p;
                }
            });
            if (closest) notifyBlame(`¡Se escapó por el hueco de ${closest.nick}!`);
        } else if (currentMode === 'arena360') {
            const p = paddles.find(pad => pad.edge === lostEdge);
            if (p) notifyBlame(`¡Pasó por el lado de ${p.nick}!`);
        }

        if (lives <= 0) {
            endMatch(false, 'Se quedaron sin vidas compartidas.');
            return;
        }

        spawnInitialBalls();
    }

    function saveBestSolo() {
        if (score > bestSoloScore) {
            bestSoloScore = score;
            localStorage.setItem(STORAGE_BEST, String(bestSoloScore));
            if (dom.menuBestScore) dom.menuBestScore.textContent = String(bestSoloScore);
        }
    }

    function endMatch(_won, reason) {
        matchActive = false;
        stopLoop();
        if (currentMode !== 'solo' && isHost) {
            broadcast({ type: 'GAME_OVER', score, level, reason });
        }
        showGameOverOverlay(score, level, reason);
    }

    function showLevelClearOverlay(lvl, sc) {
        dom.overlayEmoji.textContent = '🎉';
        dom.overlayTitle.textContent = `¡Nivel ${lvl} Completado!`;
        const nextMult = Math.min(2.25, 1 + lvl * 0.12).toFixed(1);
        dom.overlaySubtitle.textContent = `Siguiente nivel a velocidad ${nextMult}x`;
        dom.overlayScore.textContent = String(sc);
        dom.overlayLevel.textContent = String(lvl);
        dom.overlayBestWrap.hidden = currentMode !== 'solo';
        dom.overlayBest.textContent = String(bestSoloScore);

        dom.btnOverlayPrimary.textContent = 'Siguiente Nivel';
        dom.btnOverlayPrimary.hidden = currentMode !== 'solo' && !isHost;
        dom.btnOverlayPrimary.onclick = () => {
            sfx('click');
            startLevel(level + 1);
        };
        dom.btnOverlayLobby.hidden = currentMode === 'solo' || !isHost;
        dom.gameOverlay.hidden = false;
    }

    function showGameOverOverlay(sc, lvl, reason) {
        dom.overlayEmoji.textContent = '💥';
        dom.overlayTitle.textContent = 'Fin de la Partida';
        dom.overlaySubtitle.textContent = reason || '¡Buen intento!';
        dom.overlayScore.textContent = String(sc);
        dom.overlayLevel.textContent = String(lvl);
        dom.overlayBestWrap.hidden = currentMode !== 'solo';
        dom.overlayBest.textContent = String(bestSoloScore);

        dom.btnOverlayPrimary.textContent = 'Jugar de nuevo';
        dom.btnOverlayPrimary.hidden = currentMode !== 'solo' && !isHost;
        dom.btnOverlayPrimary.onclick = () => {
            sfx('click');
            if (currentMode === 'solo') startSoloMatch();
            else startMultiplayerMatch();
        };
        dom.btnOverlayLobby.hidden = currentMode === 'solo' || !isHost;
        dom.gameOverlay.hidden = false;
    }

    // ------------------------------------------------------------------------
    // 12. HUD Y RENDERIZADO ARTESANAL (CERÁMICA Y MADERA)
    // ------------------------------------------------------------------------
    function updateHUD() {
        const scStr = String(score);
        if (lastHud.score !== scStr) {
            dom.hudScore.textContent = scStr;
            lastHud.score = scStr;
        }
        const lvStr = String(level);
        if (lastHud.level !== lvStr) {
            dom.hudLevel.textContent = lvStr;
            lastHud.level = lvStr;
        }
        const spdStr = `${getLevelSpeedMultiplier().toFixed(1)}x`;
        if (lastHud.speed !== spdStr) {
            dom.hudSpeed.textContent = spdStr;
            lastHud.speed = spdStr;
        }
        const brStr = String(bricks.length);
        if (lastHud.bricks !== brStr) {
            dom.hudBricks.textContent = brStr;
            lastHud.bricks = brStr;
        }
        const modeLabels = {
            solo: 'SOLITARIO',
            shared: 'BARRA COMPARTIDA',
            arena360: 'ARENA 360°'
        };
        const modeStr = modeLabels[currentMode] || 'JUEGO';
        if (lastHud.mode !== modeStr) {
            dom.hudModeTag.textContent = modeStr;
            lastHud.mode = modeStr;
        }

        const livesLabel = 'VIDAS';
        const livesStr = lives > 0 ? '❤️'.repeat(Math.min(5, lives)) : '🖤';
        if (lastHud.livesLabel !== livesLabel) {
            dom.hudLivesLabel.textContent = livesLabel;
            lastHud.livesLabel = livesLabel;
        }
        if (lastHud.lives !== livesStr) {
            dom.hudLives.textContent = livesStr;
            lastHud.lives = livesStr;
        }

        const stuck = balls.find(b => b.stuckToSeat !== null);
        const showHint = !!(stuck && matchActive && dom.gameOverlay.hidden);
        if (showHint) {
            const p = paddles.find(pad => pad.seat === stuck.stuckToSeat);
            const isMine = p && p.id === myId;
            const hintText = isMine
                ? 'Toca o pulsa Espacio para lanzar'
                : `Esperando a que ${p ? p.nick : 'el jugador'} lance...`;
            if (lastHud.hint !== hintText) {
                dom.launchHint.textContent = hintText;
                lastHud.hint = hintText;
            }
        }
        if (lastHud.hintHidden !== !showHint) {
            dom.launchHint.hidden = !showHint;
            lastHud.hintHidden = !showHint;
        }

        const now = performance.now();
        let puHtml = '';
        if (combo >= 2) {
            const ft = getComboFireTier();
            puHtml += `<span class="pu-chip">x${combo}${ft > 0 ? ` 🔥${ft}` : ''}</span>`;
        }
        if (activeEffects.wideUntil > now) {
            puHtml += `<span class="pu-chip">ANCHO ${Math.ceil((activeEffects.wideUntil - now) / 1000)}s</span>`;
        }
        if (activeEffects.slowUntil > now) {
            puHtml += `<span class="pu-chip">LENTO ${Math.ceil((activeEffects.slowUntil - now) / 1000)}s</span>`;
        }
        if (lastHud.puHtml !== puHtml) {
            dom.powerupBar.innerHTML = puHtml;
            lastHud.puHtml = puHtml;
        }
    }

    function getClientViewRotation() {
        if (currentMode !== 'arena360') return 0;
        const me = paddles.find(p => p.id === myId);
        if (!me) return 0;
        if (me.edge === 'top') return Math.PI;
        if (me.edge === 'left') return -Math.PI / 2;
        if (me.edge === 'right') return Math.PI / 2;
        return 0;
    }

    function roundRect(ctx, x, y, w, h, r) {
        const rr = Math.min(r, w / 2, h / 2);
        ctx.beginPath();
        ctx.moveTo(x + rr, y);
        ctx.arcTo(x + w, y, x + w, y + h, rr);
        ctx.arcTo(x + w, y + h, x, y + h, rr);
        ctx.arcTo(x, y + h, x, y, rr);
        ctx.arcTo(x, y, x + w, y, rr);
        ctx.closePath();
    }

    function drawCeramicCracks(ctx, b) {
        const dmg = b.maxHp - b.hp;
        if (dmg <= 0) return;
        ctx.save();
        ctx.strokeStyle = 'rgba(35, 27, 21, 0.65)';
        ctx.lineWidth = 1.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(b.x + b.w * 0.28, b.y + b.h * 0.2);
        ctx.lineTo(b.x + b.w * 0.42, b.y + b.h * 0.52);
        ctx.lineTo(b.x + b.w * 0.34, b.y + b.h * 0.8);
        if (dmg >= 2) {
            ctx.moveTo(b.x + b.w * 0.72, b.y + b.h * 0.22);
            ctx.lineTo(b.x + b.w * 0.56, b.y + b.h * 0.55);
            ctx.lineTo(b.x + b.w * 0.68, b.y + b.h * 0.82);
        }
        ctx.stroke();
        ctx.restore();
    }

    function rebuildBgCache() {
        const key = `${boardW}x${boardH}:${currentMode}`;
        if (bgCacheKey === key && bgCacheCanvas.width === boardW && bgCacheCanvas.height === boardH) {
            return;
        }
        bgCacheKey = key;
        bgCacheCanvas.width = boardW;
        bgCacheCanvas.height = boardH;

        const c = bgCacheCtx;
        const bgGrad = c.createRadialGradient(boardW / 2, boardH * 0.4, 40, boardW / 2, boardH / 2, boardW * 0.88);
        bgGrad.addColorStop(0, '#f6eee0');
        bgGrad.addColorStop(1, '#dfd0b8');
        c.fillStyle = bgGrad;
        c.fillRect(0, 0, boardW, boardH);

        c.strokeStyle = 'rgba(102, 77, 52, 0.08)';
        c.lineWidth = 1;
        c.beginPath();
        for (let x = 60; x < boardW; x += 60) {
            c.moveTo(x, 0);
            c.lineTo(x, boardH);
        }
        for (let y = 60; y < boardH; y += 60) {
            c.moveTo(0, y);
            c.lineTo(boardW, y);
        }
        c.stroke();
    }

    function rebuildBricksCache() {
        if (bricksCacheCanvas.width !== boardW || bricksCacheCanvas.height !== boardH) {
            bricksCacheCanvas.width = boardW;
            bricksCacheCanvas.height = boardH;
        }
        const rot = getClientViewRotation();
        bricksCacheRot = rot;
        const c = bricksCacheCtx;
        c.clearRect(0, 0, boardW, boardH);

        for (let i = 0; i < bricks.length; i++) {
            const b = bricks[i];
            let col = getBrickColors(b);
            if (b.special === 'bomb') {
                col = { fill: '#b91c1c', top: '#ef4444', bottom: '#7f1d1d', border: INK_COLOR };
            } else if (b.special === 'multi') {
                col = { fill: '#d97706', top: '#fbbf24', bottom: '#92400e', border: INK_COLOR };
            } else if (b.special === 'multi3') {
                col = { fill: '#ea580c', top: '#fb923c', bottom: '#9a3412', border: INK_COLOR };
            } else if (b.special === 'multi4') {
                col = { fill: '#7c3aed', top: '#a78bfa', bottom: '#4c1d95', border: INK_COLOR };
            } else if (b.special === 'bolt') {
                col = { fill: '#1d4ed8', top: '#3b82f6', bottom: '#1e3a8a', border: INK_COLOR };
            } else if (b.special === 'life') {
                col = { fill: '#fffdf9', top: '#ffffff', bottom: '#e5ddd0', border: INK_COLOR };
            }

            // Contrarrotar cada ladrillo alrededor de su centro para que TODOS los jugadores en 360° vean íconos, brillos y sombras derechos
            const lx = -b.w / 2;
            const ly = -b.h / 2;
            c.save();
            c.translate(b.x + b.w / 2, b.y + b.h / 2);
            if (rot !== 0) c.rotate(-rot);

            // Sombra proyectada sobre la mesa
            roundRect(c, lx + 2, ly + 4, b.w, b.h, 6);
            c.fillStyle = 'rgba(35, 27, 21, 0.22)';
            c.fill();

            // Cuerpo esmaltado con bisel
            const g = c.createLinearGradient(lx, ly, lx, ly + b.h);
            g.addColorStop(0, col.top);
            g.addColorStop(0.6, col.fill);
            g.addColorStop(1, col.bottom);

            roundRect(c, lx, ly, b.w, b.h, 6);
            c.fillStyle = g;
            c.fill();

            c.lineWidth = 2;
            c.strokeStyle = col.border;
            c.stroke();

            // Brillo cerámico superior izquierdo
            roundRect(c, lx + 4, ly + 3, b.w - 8, Math.max(4, b.h * 0.24), 3);
            c.fillStyle = 'rgba(255, 252, 245, 0.34)';
            c.fill();

            // Grietas visibles al estar dañado
            drawCeramicCracks(c, { x: lx, y: ly, w: b.w, h: b.h, hp: b.hp, maxHp: b.maxHp });

            if (b.special) {
                const iconSize = Math.round(Math.min(b.w, b.h) * 0.54);
                c.fillStyle = b.special === 'life' ? '#be123c' : '#fffaf2';
                c.font = `800 ${iconSize}px "Plus Jakarta Sans", sans-serif`;
                c.textAlign = 'center';
                c.textBaseline = 'middle';
                const icon = b.special === 'bomb'
                    ? '💣'
                    : (b.special === 'multi'
                        ? '+2'
                        : (b.special === 'multi3'
                            ? '+3'
                            : (b.special === 'multi4'
                                ? '+4'
                                : (b.special === 'life' ? '❤️' : '↔'))));
                c.fillText(icon, 0, 1);
            } else if (b.hp > 1) {
                const dotGap = b.h >= 38 ? 9 : 7;
                const dotR = b.h >= 38 ? 3.2 : 2.3;
                const totalW = (b.hp - 1) * dotGap;
                const startX = -totalW / 2;
                const dy = ly + b.h - (b.h >= 38 ? 9 : 7);
                for (let j = 0; j < b.hp; j++) {
                    c.beginPath();
                    c.arc(startX + j * dotGap, dy, dotR, 0, Math.PI * 2);
                    c.fillStyle = '#fffaf2';
                    c.fill();
                    c.lineWidth = 1;
                    c.strokeStyle = 'rgba(35, 27, 21, 0.55)';
                    c.stroke();
                }
            }

            c.restore();
        }
        bricksDirty = false;
    }

    function render() {
        const canvas = dom.canvas;
        const ctx = mainCtx;
        if (!canvas || !ctx) return;
        const rot = getClientViewRotation();

        if (bgCacheCanvas.width !== boardW || bgCacheCanvas.height !== boardH) {
            rebuildBgCache();
        }
        if (bricksDirty || bricksCacheRot !== rot) {
            rebuildBricksCache();
        }

        ctx.save();
        const scaleX = canvas.width / boardW;
        const scaleY = canvas.height / boardH;
        ctx.scale(scaleX, scaleY);

        // Micro screen-shake en remates, bombas y rayos
        if (screenShake > 0.2) {
            const sx = (Math.random() - 0.5) * screenShake;
            const sy = (Math.random() - 0.5) * screenShake;
            ctx.translate(sx, sy);
        }

        // 1. Fondo cacheado en un solo blit
        ctx.drawImage(bgCacheCanvas, 0, 0);

        // Rotación de cámara por jugador en Arena 360° (mi barra SIEMPRE abajo)
        if (rot !== 0) {
            ctx.translate(boardW / 2, boardH / 2);
            ctx.rotate(rot);
            ctx.translate(-boardW / 2, -boardH / 2);
        }

        // En Arena 360°, paredes sólidas de madera y latón en lados vacíos
        if (currentMode === 'arena360') {
            const activeEdges = new Set(paddles.map(p => p.edge));
            const drawRail = (x, y, w, h) => {
                ctx.fillStyle = '#8b6845';
                ctx.fillRect(x, y, w, h);
                ctx.strokeStyle = INK_COLOR;
                ctx.lineWidth = 2;
                ctx.strokeRect(x, y, w, h);
            };
            if (!activeEdges.has('top')) drawRail(0, 0, boardW, 10);
            if (!activeEdges.has('left')) drawRail(0, 0, 10, boardH);
            if (!activeEdges.has('right')) drawRail(boardW - 10, 0, 10, boardH);
        }

        // 2. Todos los azulejos cacheados en un solo drawImage
        ctx.drawImage(bricksCacheCanvas, 0, 0);

        // Flash ligero solo sobre ladrillos golpeados recientemente
        for (let i = 0; i < bricks.length; i++) {
            const b = bricks[i];
            if (b.hitFlash > 0.15) {
                ctx.globalAlpha = Math.min(0.65, b.hitFlash * 0.65);
                ctx.fillStyle = '#fffaf2';
                ctx.fillRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2);
            }
        }
        ctx.globalAlpha = 1;

        // 3. Fichas de poder (esmaltadas)
        for (let i = 0; i < powerups.length; i++) {
            const pu = powerups[i];
            const meta = POWERUP_META[pu.type] || POWERUP_META.M;
            roundRect(ctx, pu.x - 16, pu.y - 9, 36, 22, 11);
            ctx.fillStyle = 'rgba(35, 27, 21, 0.25)';
            ctx.fill();

            roundRect(ctx, pu.x - 18, pu.y - 11, 36, 22, 11);
            ctx.fillStyle = meta.color;
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = INK_COLOR;
            ctx.stroke();

            ctx.save();
            ctx.translate(pu.x, pu.y);
            if (rot !== 0) ctx.rotate(-rot);
            ctx.fillStyle = meta.text;
            ctx.font = '800 12px "Plus Jakarta Sans", sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(pu.type, 0, 1);
            ctx.restore();
        }

        // 4. Estelas y canicas / bolas (con aura de Fuego Nv.1..3 sin shadowBlur)
        for (let i = 0; i < balls.length; i++) {
            const b = balls[i];
            const flv = getEffectiveFireLevel(b);
            const ownerColor = getPaddleHexColor(b.colorId);
            const trailCol = flv > 0 ? FIRE_TRAILS[flv] : ownerColor;
            const tLen = b.trail.length;

            for (let j = 0; j < tLen; j++) {
                const pt = b.trail[j];
                const ratio = (j + 1) / tLen;
                ctx.globalAlpha = ratio * (flv > 0 ? 0.58 : 0.34);
                ctx.fillStyle = trailCol;
                ctx.beginPath();
                ctx.arc(pt.x, pt.y, b.r * (flv > 0 ? 0.65 : 0.44) * ratio, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.globalAlpha = 1;

            // Sombra proyectada en la mesa
            ctx.beginPath();
            ctx.arc(b.x + 2, b.y + 4, b.r, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(35, 27, 21, 0.24)';
            ctx.fill();

            // Halo exterior de fuego si está encendida
            if (flv > 0) {
                ctx.beginPath();
                ctx.arc(b.x, b.y, b.r + 3.5 + flv * 1.2, 0, Math.PI * 2);
                ctx.fillStyle = FIRE_COLORS[flv];
                ctx.globalAlpha = 0.45;
                ctx.fill();
                ctx.globalAlpha = 1;
            }

            // Aro exterior del color dueño
            ctx.beginPath();
            ctx.arc(b.x, b.y, b.r + (currentMode === 'shared' ? 2.5 : 1), 0, Math.PI * 2);
            ctx.fillStyle = flv > 0 ? FIRE_COLORS[flv] : ownerColor;
            ctx.fill();
            ctx.lineWidth = 1.8;
            ctx.strokeStyle = INK_COLOR;
            ctx.stroke();

            // Núcleo marfil + reflejo
            ctx.beginPath();
            ctx.arc(b.x, b.y, Math.max(4, b.r - 2.6), 0, Math.PI * 2);
            ctx.fillStyle = flv >= 3 ? '#e0f2fe' : '#fffaf2';
            ctx.fill();

            ctx.beginPath();
            ctx.arc(b.x - 2.3, b.y - 2.4, 2.2, 0, Math.PI * 2);
            ctx.fillStyle = '#ffffff';
            ctx.fill();
        }

        // 5. Barras artesanales de jugadores (con impulso de Remate / Parry)
        for (let i = 0; i < paddles.length; i++) {
            const p = paddles[i];
            const isOtherArena = currentMode === 'arena360' && p.id !== myId;
            const alpha = isOtherArena ? 0.55 : 1;
            const col = getPaddleHexColor(p.colorId);
            const pop = p.smashPop || 0;
            let px = p.x;
            let py = p.y;
            if (pop > 0) {
                if (p.edge === 'bottom') py -= pop;
                else if (p.edge === 'top') py += pop;
                else if (p.edge === 'left') px += pop;
                else if (p.edge === 'right') px -= pop;
            }

            ctx.globalAlpha = alpha;

            roundRect(ctx, px + 2, py + 4, p.w, p.h, 8);
            ctx.fillStyle = 'rgba(35, 27, 21, 0.26)';
            ctx.fill();

            roundRect(ctx, px, py, p.w, p.h, 8);
            ctx.fillStyle = (p.hitFlash > 0.35 || pop > 2) ? '#fef3c7' : col;
            ctx.fill();
            ctx.lineWidth = pop > 0 ? 3 : 2.4;
            ctx.strokeStyle = pop > 0 ? '#ea580c' : INK_COLOR;
            ctx.stroke();

            if (p.w > p.h) {
                roundRect(ctx, px + 6, py + 3, Math.max(4, p.w - 12), 4, 2);
            } else {
                roundRect(ctx, px + 3, py + 6, 4, Math.max(4, p.h - 12), 2);
            }
            ctx.fillStyle = 'rgba(255, 252, 245, 0.48)';
            ctx.fill();
            ctx.globalAlpha = 1;

            if (currentMode !== 'solo') {
                ctx.save();
                let lx = px + p.w / 2;
                let ly = py + p.h + 15;
                if (currentMode === 'arena360') {
                    if (p.edge === 'top') ly = Math.max(9, py - 9);
                    else if (p.edge === 'bottom') ly = Math.min(boardH - 8, py + p.h + 9);
                    else if (p.edge === 'left') { lx = Math.max(36, px + p.w + 18); ly = Math.min(boardH - 20, py + p.h + 12); }
                    else if (p.edge === 'right') { lx = Math.min(boardW - 36, px - 18); ly = Math.min(boardH - 20, py + p.h + 12); }
                }
                ctx.translate(lx, ly);
                if (rot !== 0) ctx.rotate(-rot);
                ctx.font = '800 12px "Plus Jakarta Sans", sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillStyle = isOtherArena ? 'rgba(35, 27, 21, 0.72)' : INK_COLOR;
                ctx.fillText(p.nick, 0, 0);
                ctx.restore();
            }
        }

        // 6. Rayos de ladrillos relámpago
        for (let i = 0; i < boltEffects.length; i++) {
            const be = boltEffects[i];
            ctx.globalAlpha = Math.max(0, be.life / be.maxLife);
            ctx.strokeStyle = be.color;
            ctx.lineWidth = 6;
            ctx.beginPath();
            ctx.moveTo(be.x1, be.y1);
            ctx.lineTo(be.x2, be.y2);
            ctx.stroke();
            ctx.strokeStyle = '#fffaf2';
            ctx.lineWidth = 2;
            ctx.stroke();
        }
        ctx.globalAlpha = 1;

        // 7. Esquirlas de cerámica
        for (let i = 0; i < particles.length; i++) {
            const pt = particles[i];
            const a = Math.max(0, pt.life / pt.maxLife);
            const s = pt.size * (0.4 + 0.6 * a);
            ctx.globalAlpha = a;
            ctx.fillStyle = pt.color;
            ctx.fillRect(pt.x - s / 2, pt.y - s / 2, s, s);
        }
        ctx.globalAlpha = 1;

        // 8. Textos flotantes (combos, remates, explosiones)
        for (let i = 0; i < floatTexts.length; i++) {
            const ft = floatTexts[i];
            const a = Math.max(0, ft.life / ft.maxLife);
            ctx.save();
            ctx.globalAlpha = a;
            ctx.translate(ft.x, ft.y);
            if (rot !== 0) ctx.rotate(-rot);
            ctx.font = '700 15px "Fredoka", sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.strokeStyle = '#fffaf2';
            ctx.lineWidth = 3.5;
            ctx.strokeText(ft.text, 0, 0);
            ctx.fillStyle = ft.color;
            ctx.fillText(ft.text, 0, 0);
            ctx.restore();
        }

        // Sincronizar indicador del carril táctil en móvil vertical
        if (dom.touchpadThumb && dom.mobileTouchpad && dom.mobileTouchpad.offsetParent !== null) {
            const pct = `${(localTargetNorm * 100).toFixed(1)}%`;
            if (dom.touchpadThumb.style.left !== pct) {
                dom.touchpadThumb.style.left = pct;
            }
        }

        ctx.restore();
    }

    // ------------------------------------------------------------------------
    // 13. LOOP PRINCIPAL Y REDIMENSIONADO RESPONSIVO
    // ------------------------------------------------------------------------
    function loop(now) {
        if (!matchActive && currentScreen !== 'game') {
            rafId = null;
            return;
        }
        const dt = Math.min(0.033, Math.max(0.001, (now - lastFrameTime) / 1000));
        lastFrameTime = now;

        if (matchActive && !matchPaused && !levelTransition) {
            stepSimulation(dt);
        }
        render();
        rafId = requestAnimationFrame(loop);
    }

    function startLoop() {
        if (rafId !== null) return;
        lastFrameTime = performance.now();
        rafId = requestAnimationFrame(loop);
    }

    function stopLoop() {
        if (rafId !== null) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }
    }

    function resizeCanvas() {
        const area = dom.gameArea;
        const canvas = dom.canvas;
        if (!area || !canvas) return;
        const rect = area.getBoundingClientRect();
        const isMobilePortrait = window.innerWidth <= 680 && window.innerHeight > window.innerWidth;
        const availW = Math.max(180, isMobilePortrait ? rect.width : (rect.width - 14));
        const availH = Math.max(180, isMobilePortrait ? (rect.height - 150) : (rect.height - 14));
        const aspect = boardW / boardH;

        let cssW = availW;
        let cssH = cssW / aspect;
        if (cssH > availH) {
            cssH = availH;
            cssW = cssH * aspect;
        }

        const dpr = Math.min(1.5, window.devicePixelRatio || 1);
        canvas.style.width = `${Math.floor(cssW)}px`;
        canvas.style.height = `${Math.floor(cssH)}px`;
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
    }

    // ------------------------------------------------------------------------
    // 14. CONTROLES (TECLADO, RATÓN Y TÁCTIL)
    // ------------------------------------------------------------------------
    function pointerClientXToNorm(clientX, targetEl = null) {
        const useTouchpad = targetEl && dom.mobileTouchpad && dom.mobileTouchpad.contains(targetEl) && dom.mobileTouchpad.offsetParent !== null;
        if (useTouchpad && dom.touchpadTrack) {
            const tRect = dom.touchpadTrack.getBoundingClientRect();
            const pad = 12;
            const usable = Math.max(20, tRect.width - pad * 2);
            return Math.max(0, Math.min(1, (clientX - tRect.left - pad) / usable));
        }
        const rect = dom.canvas.getBoundingClientRect();
        if (rect.width <= 0) return 0.5;
        const rel = (clientX - rect.left) / rect.width;
        const myPad = paddles.find(p => p.id === myId);
        const padFrac = myPad
            ? ((myPad.edge === 'left' || myPad.edge === 'right' ? myPad.h : myPad.w) / boardW)
            : 0.16;
        const usable = Math.max(0.1, 1 - padFrac);
        return Math.max(0, Math.min(1, (rel - padFrac / 2) / usable));
    }

    function triggerLaunch() {
        if (!matchActive || !dom.gameOverlay.hidden) return;
        if (currentMode === 'solo' || isHost) {
            triggerLaunchOrSmashFor(myId);
        } else if (conn && conn.open) {
            // Predicción visual rápida del impulso local
            const myPad = paddles.find(p => p.id === myId);
            if (myPad && !balls.some(b => b.stuckToSeat === myPad.seat) && myPad.smashCd <= 0) {
                myPad.smashCd = 0.34;
                myPad.smashTimer = 0.16;
                myPad.smashPop = 8;
            }
            conn.send({ t: 'M' });
        }
    }

    function bindInputEvents() {
        window.addEventListener('keydown', (e) => {
            if (currentScreen === 'name' && e.key === 'Enter') {
                e.preventDefault();
                confirmName();
                return;
            }
            if (currentScreen !== 'game') return;
            if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = true;
            if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = true;
            if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault();
                triggerLaunch();
            }
        });

        window.addEventListener('keyup', (e) => {
            if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = false;
            if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = false;
        });

        const area = dom.gameArea;
        area.addEventListener('pointerdown', (e) => {
            if (currentScreen !== 'game' || !dom.gameOverlay.hidden) return;
            if (dom.touchpadActions && dom.touchpadActions.contains(e.target)) return;
            pointerDragging = true;
            pointerDownMoved = false;
            pointerDownX = e.clientX;
            pointerLastY = e.clientY;
            localTargetNorm = pointerClientXToNorm(e.clientX, e.target);
        });

        area.addEventListener('pointermove', (e) => {
            if (currentScreen !== 'game' || !dom.gameOverlay.hidden) return;
            if (e.pointerType === 'mouse' || pointerDragging) {
                if (pointerDragging) {
                    if (Math.abs(e.clientX - pointerDownX) > 6) {
                        pointerDownMoved = true;
                    }
                    // Deslizamiento rápido hacia arriba en móvil/táctil = Remate / Lanzar
                    if (e.pointerType !== 'mouse') {
                        const dy = e.clientY - pointerLastY;
                        const now = performance.now();
                        if (dy < -24 && now - lastFlickAt > 260) {
                            lastFlickAt = now;
                            pointerDownMoved = true;
                            triggerLaunch();
                        }
                        pointerLastY = e.clientY;
                    }
                }
                localTargetNorm = pointerClientXToNorm(e.clientX, e.target);
            }
        });

        window.addEventListener('pointerup', (e) => {
            if (!pointerDragging) return;
            pointerDragging = false;
            if (currentScreen === 'game' && !pointerDownMoved && dom.gameOverlay.hidden) {
                if (dom.touchpadActions && dom.touchpadActions.contains(e.target)) return;
                if (dom.gameArea.contains(e.target)) {
                    triggerLaunch();
                }
            }
        });

        window.addEventListener('resize', resizeCanvas);
        window.addEventListener('orientationchange', () => setTimeout(resizeCanvas, 120));
        if (window.visualViewport) {
            window.visualViewport.addEventListener('resize', resizeCanvas);
        }
    }

    // ------------------------------------------------------------------------
    // 15. INICIALIZACIÓN
    // ------------------------------------------------------------------------
    function cacheDOM() {
        dom.btnMute = document.getElementById('btn-mute');
        dom.sysToast = document.getElementById('sys-toast');

        dom.screenName = document.getElementById('screen-name');
        dom.inputNick = document.getElementById('input-nick');
        dom.nameError = document.getElementById('name-error');
        dom.btnNameContinue = document.getElementById('btn-name-continue');

        dom.screenMenu = document.getElementById('screen-menu');
        dom.menuNickLabel = document.getElementById('menu-nick-label');
        dom.btnChangeNick = document.getElementById('btn-change-nick');
        dom.btnSolo = document.getElementById('btn-solo');
        dom.menuBestScore = document.getElementById('menu-best-score');
        dom.btnCreateRoom = document.getElementById('btn-create-room');
        dom.inputJoinCode = document.getElementById('input-join-code');
        dom.btnJoinRoom = document.getElementById('btn-join-room');
        dom.menuError = document.getElementById('menu-error');

        dom.screenLobby = document.getElementById('screen-lobby');
        dom.lobbyRoomCode = document.getElementById('lobby-room-code');
        dom.btnCopyCode = document.getElementById('btn-copy-code');
        dom.btnLeaveLobby = document.getElementById('btn-leave-lobby');
        dom.lobbyColorGrid = document.getElementById('lobby-color-grid');
        dom.lobbyCount = document.getElementById('lobby-count');
        dom.lobbyRoleBadge = document.getElementById('lobby-role-badge');
        dom.lobbyRoster = document.getElementById('lobby-roster');
        dom.hostModeControls = document.getElementById('host-mode-controls');
        dom.modeLockHint = document.getElementById('mode-lock-hint');
        dom.hostStartControls = document.getElementById('host-start-controls');
        dom.clientWaitControls = document.getElementById('client-wait-controls');
        dom.lobbyStatusMsg = document.getElementById('lobby-status-msg');
        dom.btnStartMatch = document.getElementById('btn-start-match');

        dom.screenGame = document.getElementById('screen-game');
        dom.btnGameExit = document.getElementById('btn-game-exit');
        dom.hudScore = document.getElementById('hud-score');
        dom.hudLevel = document.getElementById('hud-level');
        dom.hudSpeed = document.getElementById('hud-speed');
        dom.hudBricks = document.getElementById('hud-bricks');
        dom.hudModeTag = document.getElementById('hud-mode-tag');
        dom.hudLivesLabel = document.getElementById('hud-lives-label');
        dom.hudLives = document.getElementById('hud-lives');
        dom.gameArea = document.getElementById('game-area');
        dom.canvas = document.getElementById('game-canvas');
        dom.mobileTouchpad = document.getElementById('mobile-touchpad');
        dom.touchpadTrack = document.getElementById('touchpad-track');
        dom.touchpadThumb = document.getElementById('touchpad-thumb');
        dom.touchpadActions = document.getElementById('touchpad-actions');
        dom.btnGameExitMobile = document.getElementById('btn-game-exit-mobile');
        dom.btnRemateMobile = document.getElementById('btn-remate-mobile');
        dom.btnMuteMobile = document.getElementById('btn-mute-mobile');
        mainCtx = dom.canvas ? dom.canvas.getContext('2d', { alpha: false }) : null;
        dom.blameToast = document.getElementById('blame-toast');
        dom.launchHint = document.getElementById('launch-hint');
        dom.powerupBar = document.getElementById('powerup-bar');
        dom.btnRemate = document.getElementById('btn-remate');

        dom.gameOverlay = document.getElementById('game-overlay');
        dom.overlayEmoji = document.getElementById('overlay-emoji');
        dom.overlayTitle = document.getElementById('overlay-title');
        dom.overlaySubtitle = document.getElementById('overlay-subtitle');
        dom.overlayScore = document.getElementById('overlay-score');
        dom.overlayLevel = document.getElementById('overlay-level');
        dom.overlayBestWrap = document.getElementById('overlay-best-wrap');
        dom.overlayBest = document.getElementById('overlay-best');
        dom.btnOverlayPrimary = document.getElementById('btn-overlay-primary');
        dom.btnOverlayLobby = document.getElementById('btn-overlay-lobby');
        dom.btnOverlayMenu = document.getElementById('btn-overlay-menu');
    }

    function bindUIEvents() {
        dom.btnMute.addEventListener('click', () => {
            if (window.ArcadeAudio) window.ArcadeAudio.toggleMute();
            updateMuteButton();
        });

        dom.btnNameContinue.addEventListener('click', confirmName);
        dom.btnChangeNick.addEventListener('click', openNameScreen);

        dom.btnSolo.addEventListener('click', () => {
            sfx('click');
            startSoloMatch();
        });

        dom.btnCreateRoom.addEventListener('click', () => {
            sfx('click');
            createOnlineRoom();
        });

        dom.btnJoinRoom.addEventListener('click', () => {
            sfx('click');
            joinOnlineRoom();
        });

        dom.inputJoinCode.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') joinOnlineRoom();
        });

        dom.btnCopyCode.addEventListener('click', async () => {
            const code = dom.lobbyRoomCode.textContent.trim();
            if (!code || code === '----' || code === '....') return;
            try {
                await navigator.clipboard.writeText(code);
                showSysToast(`Código ${code} copiado`);
                sfx('coin');
            } catch (_) {
                showSysToast(`Código: ${code}`);
            }
        });

        dom.btnLeaveLobby.addEventListener('click', () => {
            sfx('back');
            cleanupP2P();
            showScreen('menu');
        });

        dom.hostModeControls.querySelectorAll('.mode-card').forEach((card) => {
            card.addEventListener('click', () => {
                if (!isHost) return;
                lobbyMode = card.dataset.mode === 'arena360' ? 'arena360' : 'shared';
                sfx('click');
                renderLobby();
                broadcastLobbySync();
            });
        });

        dom.btnStartMatch.addEventListener('click', () => {
            sfx('click');
            startMultiplayerMatch();
        });

        const handleGameExit = () => {
            sfx('back');
            if (currentMode === 'solo') {
                matchActive = false;
                stopLoop();
                showScreen('menu');
            } else if (isHost) {
                matchActive = false;
                stopLoop();
                broadcast({ type: 'RETURN_LOBBY' });
                showScreen('lobby');
                renderLobby();
            } else {
                cleanupP2P();
                showScreen('menu');
            }
        };
        dom.btnGameExit.addEventListener('click', handleGameExit);
        if (dom.btnGameExitMobile) {
            dom.btnGameExitMobile.addEventListener('click', handleGameExit);
        }

        dom.btnOverlayLobby.addEventListener('click', () => {
            sfx('back');
            if (isHost) {
                matchActive = false;
                stopLoop();
                broadcast({ type: 'RETURN_LOBBY' });
                dom.gameOverlay.hidden = true;
                showScreen('lobby');
                renderLobby();
            }
        });

        dom.btnOverlayMenu.addEventListener('click', () => {
            sfx('back');
            cleanupP2P();
            dom.gameOverlay.hidden = true;
            showScreen('menu');
        });

        if (dom.btnRemate) {
            dom.btnRemate.addEventListener('pointerdown', (e) => {
                e.preventDefault();
                e.stopPropagation();
                triggerLaunch();
            });
        }

        if (dom.btnRemateMobile) {
            dom.btnRemateMobile.addEventListener('pointerdown', (e) => {
                e.preventDefault();
                e.stopPropagation();
                triggerLaunch();
            });
        }

        if (dom.btnMuteMobile) {
            dom.btnMuteMobile.addEventListener('click', () => {
                if (window.ArcadeAudio) window.ArcadeAudio.toggleMute();
                updateMuteButton();
            });
        }
    }

    function init() {
        setupIOSZoomBlock();
        cacheDOM();

        if (window.ArcadeAudio && typeof window.ArcadeAudio.bindUI === 'function') {
            window.ArcadeAudio.bindUI();
        }
        updateMuteButton();

        // Pantalla previa de nombre: SIEMPRE primera pantalla; pre-llenar solo si existe en localStorage
        const savedNick = localStorage.getItem(STORAGE_NICK) || '';
        dom.inputNick.value = savedNick;
        myNick = savedNick;

        const savedColor = localStorage.getItem(STORAGE_COLOR);
        if (COLOR_PALETTE.some(c => c.id === savedColor)) {
            myColorId = savedColor;
        }

        dom.menuBestScore.textContent = String(bestSoloScore);

        bindUIEvents();
        bindInputEvents();
        showScreen('name');
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
