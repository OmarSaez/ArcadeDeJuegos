// ============================================================================
// FÚTBOL FICHAS ARCADE - FÍSICAS SUB-STEP, POR TURNOS / SIMULTÁNEO 15s Y P2P
// ============================================================================
(function () {
    'use strict';

    // --- CONSTANTES DEL MUNDO LÓGICO (SIEMPRE VERTICAL INTERNAMENTE) ---
    const LOGICAL_W = 800;
    const LOGICAL_H = 1240;

    const GOAL_X_MIN = 262;
    const GOAL_X_MAX = 538;
    const GOAL_DEPTH = 68;
    const GOAL_POST_RADIUS = 10;

    const PAD_X = 28;
    const PAD_Y = 86;
    const WORLD_FULL_W = LOGICAL_W + PAD_X * 2;
    const WORLD_FULL_H = LOGICAL_H + PAD_Y * 2;

    const TOKEN_RADIUS = 36;
    const BALL_RADIUS = 22;
    const TOKEN_MASS = 3.2;
    const BALL_MASS = 1.0;

    // Resortera y físicas sub-stepped
    const MIN_PULL_DIST = 16;
    const MAX_PULL_DIST = 195;
    const MAX_SHOT_SPEED = 1680;
    const MAX_TOKEN_SPEED = 2000;
    const MAX_BALL_SPEED = 2600;

    const FIXED_DT = 1 / 60;
    const PHYSICS_SUBSTEPS = 6; // 360 Hz efectivos
    const TOKEN_DAMPING_60HZ = 0.968;
    const BALL_DAMPING_60HZ = 0.978;
    const LINEAR_DRAG_TOKEN = 95;
    const LINEAR_DRAG_BALL = 55;
    const STOP_SPEED_EPS = 12;

    const RESTITUTION_TOKEN_BALL = 0.88;
    const RESTITUTION_TOKEN_TOKEN = 0.86;
    const RESTITUTION_WALL_BALL = 0.82;
    const RESTITUTION_WALL_TOKEN = 0.78;
    const RESTITUTION_POST = 0.85;
    const RESTITUTION_NET_BACK = 0.25;

    // Tiempos, pases y red
    const TURN_DURATION_MS = 15000;
    const SIM_DURATION_MS = 15000;
    const GOAL_CELEBRATION_MS = 1800;
    const PASS_ALIGN_MS = 340;
    const PASS_GAP = 10;
    const MIN_PASS_TRAVEL = 35;
    const MAX_PASS_CHAIN = 3;
    const PASS_TRAP_RESTITUTION = 0.06;
    const PASS_MAX_FINAL_DIST = TOKEN_RADIUS + BALL_RADIUS + 200;
    const CROWD_REACTION_COOLDOWN_MS = 2200;
    const CROWD_VARIANTS = ['¡UUUHHH!', '¡AAAHHH!', '¡IIIIIIH!'];
    const SIM_MAX_DURATION_SEC = 6.5;
    const MAX_PLAYERS = 10;
    const SYNC_INTERVAL_MS = 16;
    const MAX_SYNC_BUFFER_BYTES = 8192;

    const GOAL_POSTS = [
        { x: GOAL_X_MIN, y: 0 },
        { x: GOAL_X_MAX, y: 0 },
        { x: GOAL_X_MIN, y: LOGICAL_H },
        { x: GOAL_X_MAX, y: LOGICAL_H }
    ];

    // Formaciones normalizadas para la mitad superior (Equipo A: ny <= 0.42)
    // Equipo B usa espejo (1 - nx, 1 - ny).
    const FORMATIONS = {
        1: [[0.50, 0.26]],
        2: [[0.34, 0.22], [0.66, 0.34]],
        3: [[0.50, 0.14], [0.30, 0.32], [0.70, 0.32]],
        4: [[0.50, 0.12], [0.28, 0.26], [0.72, 0.26], [0.50, 0.38]],
        5: [[0.50, 0.10], [0.26, 0.23], [0.74, 0.23], [0.34, 0.38], [0.66, 0.38]],
        6: [[0.50, 0.10], [0.24, 0.22], [0.76, 0.22], [0.50, 0.27], [0.30, 0.39], [0.70, 0.39]],
        7: [[0.50, 0.09], [0.24, 0.20], [0.76, 0.20], [0.50, 0.24], [0.22, 0.36], [0.50, 0.39], [0.78, 0.36]],
        8: [[0.50, 0.09], [0.22, 0.19], [0.78, 0.19], [0.38, 0.26], [0.62, 0.26], [0.20, 0.38], [0.50, 0.39], [0.80, 0.38]],
        9: [[0.50, 0.08], [0.22, 0.16], [0.78, 0.16], [0.35, 0.26], [0.65, 0.26], [0.18, 0.36], [0.40, 0.39], [0.60, 0.39], [0.82, 0.36]],
        10: [[0.50, 0.08], [0.22, 0.15], [0.78, 0.15], [0.50, 0.20], [0.26, 0.28], [0.74, 0.28], [0.18, 0.38], [0.40, 0.40], [0.60, 0.40], [0.82, 0.38]]
    };

    // --- ELEMENTOS DOM ---
    const canvas = document.getElementById('game-canvas');
    const ctx = canvas.getContext('2d', { alpha: false });
    if (window.ArcadeAudio) ArcadeAudio.bindUI();

    // --- ESTADO GENERAL ---
    let myNick = (localStorage.getItem('futbol_fichas_nick') || '').trim();
    document.getElementById('input-nick').value = myNick;
    document.getElementById('welcome-nick').innerText = myNick;

    window.confirmNickname = function () {
        const input = document.getElementById('input-nick');
        const errEl = document.getElementById('nick-error');
        const val = (input.value || '').trim();
        if (!val) {
            errEl.classList.remove('hidden');
            input.focus();
            return;
        }
        errEl.classList.add('hidden');
        myNick = val;
        localStorage.setItem('futbol_fichas_nick', myNick);
        document.getElementById('welcome-nick').innerText = myNick;
        showScreen('screen-menu');
    };

    window.openNicknameScreen = function () {
        const input = document.getElementById('input-nick');
        document.getElementById('nick-error').classList.add('hidden');
        input.value = myNick;
        showScreen('screen-nickname');
        setTimeout(() => input.focus(), 40);
    };

    document.getElementById('input-nick').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') window.confirmNickname();
    });

    let sessionKind = 'ONLINE'; // 'ONLINE' | 'SOLO_AI' | 'LOCAL_2P'
    let myId = 'HOST';
    let isHost = true;
    let peer = null;
    let p2pHostCtrl = null;
    let p2pClientCtrl = null;
    let clientConns = {}; // peerId -> conn

    let players = {}; // id -> { id, nick, team: 'A'|'B', isAI: boolean }
    let playerOrder = []; // Orden estable de ingreso
    let myTeam = 'A';

    let teamStyles = {
        A: { type: 'country', code: 'AR', name: 'Argentina', color: '#38bdf8', dataUrl: '' },
        B: { type: 'country', code: 'BR', name: 'Brasil', color: '#22c55e', dataUrl: '' }
    };

    let config = {
        mode: 'TURN', // 'TURN' | 'SIMULTANEOUS'
        maxScore: 5,
        squadMode: 'AUTO', // 'AUTO' | 'FIVE_PLUS' | 'ONE_EACH'
        aiDifficulty: 'NORMAL' // 'NORMAL' | 'PRO'
    };

    // --- ESTADO DE PARTIDA ---
    let gameState = 'MENU'; // MENU | LOBBY | PLAYING | GAMEOVER
    let phase = 'AIMING'; // AIMING | SIMULATING | PASS_ALIGN | GOAL_CELEBRATION | GAMEOVER
    let scores = { A: 0, B: 0 };
    let tokens = []; // [{ id, team, ownerId, nick, x, y, vx, vy, radius, mass, serverX, serverY, serverVx, serverVy }]
    let ball = { x: LOGICAL_W / 2, y: LOGICAL_H / 2, vx: 0, vy: 0, rollX: 0, rollY: 0, spinAngle: 0 };

    let currentTurnTeam = 'A';
    let activeTurnPlayerId = null;
    let teamTurnIndex = { A: 0, B: 0 };

    // Mecánica de Pases
    let roundPassState = null;
    let turnPassChain = 0;
    let passAlignAnim = null;
    let passHighlightTokenId = null;
    let passBannerTimer = null;

    let phaseEndsAt = 0; // timestamp local performance.now()
    let phaseTotalMs = TURN_DURATION_MS;
    let simElapsedSec = 0;
    let lastTickBeepSec = -1;

    // Modo simultáneo
    let armedShots = {}; // playerId -> { tokenId, vx, vy, locked }
    let visibleTeamArrows = {}; // playerId -> { tokenId, vx, vy, locked } (solo compañeros)
    let readyFlags = {}; // playerId -> boolean

    // Estadísticas de partida
    let matchStartTime = 0;
    let lastBallTouch = null; // { tokenId, ownerId, team, nick }
    let matchStats = { durationStr: '00:00', playerStats: {}, timeline: [] };

    // Red en juego
    let syncSeq = 0;
    let lastRecvSyncSeq = 0;
    let lastSyncSentAt = 0;
    let lastBounceSfxAt = 0;

    // IA
    let aiTimeoutId = null;

    // Input Resortera
    let dragState = null; // { tokenId, pointerId, currentX, currentY }

    // Cámara y caché de cancha
    let viewWidth = window.innerWidth;
    let viewHeight = window.innerHeight;
    let viewDpr = Math.min(window.devicePixelRatio || 1, 2);
    let hudTopH = 58;
    let isLandscape = true;
    let renderScale = 1;
    let pitchCenterX = viewWidth * 0.5;
    let pitchCenterY = viewHeight * 0.5;
    let canvasRect = null;

    const pitchCacheCanvas = document.createElement('canvas');
    pitchCacheCanvas.width = WORLD_FULL_W;
    pitchCacheCanvas.height = WORLD_FULL_H;
    const pitchCacheCtx = pitchCacheCanvas.getContext('2d');
    let pitchCacheDirty = true;

    // Efectos visuales y reacciones del público
    let particles = []; // [{ x, y, vx, vy, life, maxLife, size, color, confetti }]
    let floatingTexts = []; // [{ text, x, y, life, maxLife, color }]
    let lastCrowdReactionAt = 0;
    let roundNearMissTriggered = false;
    let pendingCrowdReaction = null; // { type, x, y, fireAt }
    let ballTrail = []; // [{ x, y }]
    let netPulse = { A: 0, B: 0 };
    let cameraShake = 0;
    let goalBannerTimer = null;
    let pendingUploadTeam = 'A';
    let modalTargetTeam = 'A';

    // Bucle
    let rafId = null;
    let lastFrameTime = 0;
    let physicsAccumulator = 0;

    // ========================================================================
    // UTILIDADES GENERALES Y RED
    // ========================================================================
    function round1(n) {
        return Math.round(n * 10) / 10;
    }

    function clamp(v, min, max) {
        return v < min ? min : (v > max ? max : v);
    }

    function showScreen(id) {
        document.querySelectorAll('.screen').forEach(s => s.classList.add('hidden'));
        document.getElementById(id).classList.remove('hidden');
        if (id === 'screen-game') {
            resizeGameCanvas();
        }
    }

    function showLobbyNotice(msg) {
        const el = document.getElementById('lobby-status-msg');
        if (!msg) {
            el.classList.add('hidden');
            el.innerText = '';
            return;
        }
        el.innerText = msg;
        el.classList.remove('hidden');
        setTimeout(() => {
            if (el.innerText === msg) el.classList.add('hidden');
        }, 3200);
    }

    function getBufferedAmount(conn) {
        try {
            if (conn && conn.dataChannel && typeof conn.dataChannel.bufferedAmount === 'number') {
                return conn.dataChannel.bufferedAmount;
            }
        } catch (e) { }
        return 0;
    }

    function safeSend(conn, payload, maxBufferBytes) {
        if (!conn || !conn.open) return false;
        if (maxBufferBytes !== undefined && getBufferedAmount(conn) > maxBufferBytes) {
            return false;
        }
        try {
            conn.send(payload);
            return true;
        } catch (e) {
            return false;
        }
    }

    function broadcastAll(payload, maxBufferBytes) {
        const conns = Object.values(clientConns);
        for (let i = 0; i < conns.length; i++) {
            safeSend(conns[i], payload, maxBufferBytes);
        }
    }

    function closeP2P() {
        if (p2pHostCtrl) {
            try { p2pHostCtrl.close(); } catch (e) { }
            p2pHostCtrl = null;
        }
        if (p2pClientCtrl) {
            try { p2pClientCtrl.close(); } catch (e) { }
            p2pClientCtrl = null;
        }
        if (peer) {
            try { if (!peer.destroyed) peer.destroy(); } catch (e) { }
            peer = null;
        }
        clientConns = {};
    }

    function getShortTeamName(team) {
        const st = teamStyles[team];
        if (!st) return team;
        if (st.type === 'country') {
            return FutbolFlags.getCountryById(st.code).short;
        }
        return (st.name || ('EQ ' + team)).slice(0, 8).toUpperCase();
    }

    // ========================================================================
    // INICIALIZACIÓN DE MENÚ Y MODOS DE SESIÓN
    // ========================================================================
    function saveNickInput() {
        const val = (document.getElementById('input-nick').value || '').trim();
        if (val) myNick = val;
        if (!myNick) {
            window.openNicknameScreen();
            return false;
        }
        localStorage.setItem('futbol_fichas_nick', myNick);
        return true;
    }

    function resetDefaultTeamStyles() {
        teamStyles = {
            A: { type: 'country', code: 'AR', name: 'Argentina', color: '#38bdf8', dataUrl: '' },
            B: { type: 'country', code: 'BR', name: 'Brasil', color: '#22c55e', dataUrl: '' }
        };
        pitchCacheDirty = true;
    }

    window.createRoom = function () {
        if (!saveNickInput()) return;
        closeP2P();
        sessionKind = 'ONLINE';
        isHost = true;
        resetDefaultTeamStyles();
        config.mode = 'TURN';
        config.maxScore = 5;
        config.squadMode = 'AUTO';

        ArcadeP2P.createHost({
            game: 'FUTBOLFICHAS',
            peer: peer,
            onPeerCreated: (p) => { peer = p; },
            onOpen: (code) => {
                myId = code;
                players = {};
                playerOrder = [];
                clientConns = {};
                myTeam = 'A';
                addLobbyPlayer(myId, myNick, 'A', false);
                gameState = 'LOBBY';
                document.getElementById('lobby-code-badge').innerHTML = `SALA: <strong id="lobby-code">${code}</strong>`;
                showScreen('screen-lobby');
                broadcastLobby();
            },
            onConnection: (conn) => {
                if (Object.keys(players).length >= MAX_PLAYERS) {
                    safeSend(conn, { type: 'ROOM_FULL' });
                    setTimeout(() => { try { conn.close(); } catch (e) { } }, 150);
                    return;
                }
                clientConns[conn.peer] = conn;
            },
            onData: (data, conn) => handleHostData(conn.peer, data),
            onClose: (conn) => handleHostDisconnect(conn.peer),
            onError: (err, msg) => {
                alert('Error de red: ' + msg);
            }
        });
    };

    window.joinRoom = function () {
        if (!saveNickInput()) return;
        const code = (document.getElementById('input-code').value || '').trim().toUpperCase();
        if (!code) {
            alert('Ingresa el código de sala.');
            return;
        }
        closeP2P();
        sessionKind = 'ONLINE';
        isHost = false;

        p2pClientCtrl = ArcadeP2P.joinRoom(code, {
            game: 'FUTBOLFICHAS',
            peer: peer,
            onPeerCreated: (p) => { peer = p; },
            onOpen: (conn, id) => {
                myId = id;
                players = {};
                playerOrder = [];
                gameState = 'LOBBY';
                document.getElementById('lobby-code-badge').innerHTML = `SALA: <strong id="lobby-code">${code}</strong>`;
                showScreen('screen-lobby');
                safeSend(conn, { type: 'JOIN', nick: myNick });
            },
            onData: handleClientData,
            onClose: () => {
                if (gameState !== 'MENU') {
                    stopGameLoop();
                    clearAITimer();
                    gameState = 'MENU';
                    alert('Se cerró la conexión con la sala.');
                    showScreen('screen-menu');
                }
            },
            onError: (err, msg) => {
                alert('No se pudo conectar: ' + msg);
            }
        });
    };

    window.startSoloMode = function () {
        if (!saveNickInput()) return;
        closeP2P();
        sessionKind = 'SOLO_AI';
        isHost = true;
        myId = 'LOCAL_P1';
        myTeam = 'A';
        resetDefaultTeamStyles();
        config.mode = 'TURN';
        config.maxScore = 5;
        config.squadMode = 'AUTO';
        players = {};
        playerOrder = [];
        addLobbyPlayer('LOCAL_P1', myNick, 'A', false);
        addLobbyPlayer('CPU_BOT', 'CPU Pro', 'B', true);
        gameState = 'LOBBY';
        document.getElementById('lobby-code-badge').innerHTML = `MODO: <strong>SOLO vs IA</strong>`;
        showScreen('screen-lobby');
        updateLobbyUI();
    };

    window.startLocal2PMode = function () {
        if (!saveNickInput()) return;
        closeP2P();
        sessionKind = 'LOCAL_2P';
        isHost = true;
        myId = 'LOCAL_P1';
        myTeam = 'A';
        resetDefaultTeamStyles();
        config.mode = 'TURN';
        config.maxScore = 5;
        config.squadMode = 'AUTO';
        players = {};
        playerOrder = [];
        addLobbyPlayer('LOCAL_P1', myNick || 'Jugador 1', 'A', false);
        addLobbyPlayer('LOCAL_P2', 'Jugador 2', 'B', false);
        gameState = 'LOBBY';
        document.getElementById('lobby-code-badge').innerHTML = `MODO: <strong>2P LOCAL</strong>`;
        showScreen('screen-lobby');
        updateLobbyUI();
    };

    window.leaveLobby = function () {
        stopGameLoop();
        clearAITimer();
        closeP2P();
        gameState = 'MENU';
        showScreen('screen-menu');
    };

    function addLobbyPlayer(id, nick, team, isAI) {
        if (!players[id]) {
            playerOrder.push(id);
        }
        players[id] = {
            id: id,
            nick: nick,
            team: team === 'B' ? 'B' : 'A',
            isAI: !!isAI
        };
    }

    function getTeamPlayers(team) {
        const res = [];
        for (let i = 0; i < playerOrder.length; i++) {
            const id = playerOrder[i];
            if (players[id] && players[id].team === team) {
                res.push(players[id]);
            }
        }
        return res;
    }

    // ========================================================================
    // LOBBY: EQUIPOS, PAÍSES, FOTOS Y CONFIGURACIÓN
    // ========================================================================
    function canEditTeamStyle(team) {
        if (sessionKind !== 'ONLINE') return true;
        if (isHost) return true;
        return myTeam === team;
    }

    window.setTeam = function (team) {
        if (sessionKind !== 'ONLINE') {
            if (sessionKind === 'SOLO_AI') {
                const other = team === 'A' ? 'B' : 'A';
                if (players['LOCAL_P1']) players['LOCAL_P1'].team = team;
                if (players['CPU_BOT']) players['CPU_BOT'].team = other;
                myTeam = team;
                updateLobbyUI();
            }
            return;
        }
        myTeam = team;
        if (players[myId]) players[myId].team = team;
        if (isHost) {
            broadcastLobby();
        } else if (p2pClientCtrl) {
            p2pClientCtrl.send({ type: 'LOBBY_TEAM', team: team });
        }
    };

    window.setTeamName = function (team, name) {
        if (!canEditTeamStyle(team)) return;
        const clean = (name || '').trim().slice(0, 16) || ('Equipo ' + team);
        teamStyles[team].name = clean;
        syncTeamStyleChange(team);
    };

    window.setTeamColor = function (team, color) {
        if (!canEditTeamStyle(team)) return;
        teamStyles[team].color = color || '#38bdf8';
        syncTeamStyleChange(team);
    };

    function syncTeamStyleChange(team) {
        renderTeamPreview(team);
        if (sessionKind !== 'ONLINE') {
            updateLobbyUI();
            return;
        }
        if (isHost) {
            broadcastLobby();
        } else if (p2pClientCtrl) {
            p2pClientCtrl.send({ type: 'LOBBY_STYLE', team: team, style: teamStyles[team] });
        }
    }

    window.openCountryModal = function (team) {
        if (!canEditTeamStyle(team)) {
            showLobbyNotice('Únete al Equipo ' + team + ' para personalizar su escudo.');
            return;
        }
        modalTargetTeam = team;
        document.getElementById('modal-team-label').innerText = 'EQUIPO ' + team;
        renderCountryModalGrid();
        document.getElementById('country-modal').classList.remove('hidden');
    };

    window.closeCountryModal = function () {
        document.getElementById('country-modal').classList.add('hidden');
    };

    function renderCountryModalGrid() {
        const grid = document.getElementById('country-grid');
        grid.innerHTML = '';
        FutbolFlags.COUNTRIES.forEach(c => {
            const btn = document.createElement('button');
            btn.className = 'country-item';
            btn.type = 'button';

            const cvs = document.createElement('canvas');
            cvs.width = 56;
            cvs.height = 56;
            const cctx = cvs.getContext('2d');
            cctx.save();
            cctx.translate(28, 28);
            FutbolFlags.drawTokenEmblem(cctx, { type: 'country', code: c.id, color: c.color }, 25);
            cctx.restore();

            const lbl = document.createElement('span');
            lbl.innerText = c.name;

            btn.appendChild(cvs);
            btn.appendChild(lbl);
            btn.onclick = function () {
                teamStyles[modalTargetTeam] = {
                    type: 'country',
                    code: c.id,
                    name: c.name,
                    color: c.color,
                    dataUrl: ''
                };
                closeCountryModal();
                syncTeamStyleChange(modalTargetTeam);
            };
            grid.appendChild(btn);
        });
    }

    window.triggerPhotoUpload = function (team) {
        if (!canEditTeamStyle(team)) {
            showLobbyNotice('Únete al Equipo ' + team + ' para subir una foto.');
            return;
        }
        pendingUploadTeam = team;
        const input = document.getElementById('team-photo-input');
        input.value = '';
        input.click();
    };

    window.handlePhotoUpload = function (event) {
        const file = event.target.files && event.target.files[0];
        if (!file) return;
        const targetTeam = pendingUploadTeam;
        FutbolFlags.compressPhotoFile(file, (dataUrl) => {
            const currentName = teamStyles[targetTeam].type === 'photo'
                ? teamStyles[targetTeam].name
                : ('Club ' + targetTeam);
            teamStyles[targetTeam] = {
                type: 'photo',
                code: '',
                name: currentName,
                color: teamStyles[targetTeam].color || (targetTeam === 'A' ? '#38bdf8' : '#22c55e'),
                dataUrl: dataUrl
            };
            syncTeamStyleChange(targetTeam);
        });
    };

    window.setGameMode = function (mode) {
        if (!isHost) return;
        if (sessionKind === 'LOCAL_2P' && mode === 'SIMULTANEOUS') {
            showLobbyNotice('El modo 2 Jugadores en un solo dispositivo es Por Turnos.');
            return;
        }
        config.mode = mode === 'SIMULTANEOUS' ? 'SIMULTANEOUS' : 'TURN';
        if (sessionKind === 'ONLINE') broadcastLobby();
        else updateLobbyUI();
    };

    window.setMaxScore = function (val) {
        if (!isHost) return;
        config.maxScore = clamp(parseInt(val, 10) || 5, 1, 20);
        if (sessionKind === 'ONLINE') broadcastLobby();
        else updateLobbyUI();
    };

    window.setSquadMode = function (mode) {
        if (!isHost) return;
        if (mode === 'FIVE_PLUS' || mode === 'ONE_EACH' || mode === 'AUTO') {
            config.squadMode = mode;
        }
        if (sessionKind === 'ONLINE') broadcastLobby();
        else updateLobbyUI();
    };

    window.setAIDifficulty = function (diff) {
        config.aiDifficulty = diff === 'PRO' ? 'PRO' : 'NORMAL';
        updateLobbyUI();
    };

    function renderTeamPreview(team) {
        const cvs = document.getElementById(team === 'A' ? 'preview-team-a' : 'preview-team-b');
        if (!cvs) return;
        const c = cvs.getContext('2d');
        c.clearRect(0, 0, cvs.width, cvs.height);
        c.save();
        c.translate(cvs.width / 2, cvs.height / 2);
        FutbolFlags.drawTokenEmblem(c, teamStyles[team], 34, () => renderTeamPreview(team));
        c.restore();
    }

    function updateLobbyUI() {
        const total = playerOrder.length;
        document.getElementById('lobby-player-count').innerText = `${total} / ${MAX_PLAYERS}`;

        ['A', 'B'].forEach(team => {
            const lower = team.toLowerCase();
            const style = teamStyles[team];
            renderTeamPreview(team);

            const nameInput = document.getElementById(`name-team-${lower}`);
            if (document.activeElement !== nameInput) {
                nameInput.value = style.name || ('Equipo ' + team);
            }
            nameInput.disabled = !canEditTeamStyle(team);

            const colorPicker = document.getElementById(`color-team-${lower}`);
            colorPicker.value = style.color || '#38bdf8';

            const customRow = document.getElementById(`custom-controls-${lower}`);
            customRow.style.opacity = canEditTeamStyle(team) ? '1' : '0.45';

            const card = document.getElementById(`card-team-${lower}`);
            const joinBtn = document.getElementById(`btn-join-${lower}`);
            if (sessionKind === 'LOCAL_2P') {
                joinBtn.classList.add('hidden');
                card.classList.remove('my-team');
            } else {
                joinBtn.classList.remove('hidden');
                const isMine = myTeam === team;
                card.classList.toggle('my-team', isMine);
                joinBtn.innerText = isMine ? 'TU EQUIPO ✓' : 'UNIRSE';
                joinBtn.classList.toggle('joined', isMine);
            }

            const teamList = getTeamPlayers(team);
            document.getElementById(`count-team-${lower}`).innerText = teamList.length;
            const listEl = document.getElementById(`list-team-${lower}`);
            if (teamList.length === 0) {
                listEl.innerHTML = '<span class="empty-team-hint">Sin jugadores aún...</span>';
            } else {
                listEl.innerHTML = teamList.map(p => {
                    const cls = p.isAI ? 'player-chip ai' : (p.id === myId ? 'player-chip me' : 'player-chip');
                    const tag = p.isAI ? ' 🤖' : (p.id === myId && sessionKind !== 'LOCAL_2P' ? ' (Tú)' : '');
                    return `<span class="${cls}">${escapeHtml(p.nick)}${tag}</span>`;
                }).join('');
            }
        });

        // Configuración
        const turnBtn = document.getElementById('btn-mode-turn');
        const simBtn = document.getElementById('btn-mode-sim');
        turnBtn.classList.toggle('active', config.mode === 'TURN');
        simBtn.classList.toggle('active', config.mode === 'SIMULTANEOUS');
        turnBtn.disabled = !isHost;
        simBtn.disabled = !isHost || sessionKind === 'LOCAL_2P';

        document.getElementById('mode-hint').innerText = config.mode === 'SIMULTANEOUS'
            ? 'Todos apuntan durante 15s y las fichas se lanzan todas a la vez.'
            : (sessionKind === 'LOCAL_2P'
                ? 'Por turnos alternados en el mismo dispositivo (15s por turno).'
                : 'Un equipo dispara por turno (15s por turno).');

        document.querySelectorAll('#goals-selector .seg-btn').forEach(b => {
            b.classList.toggle('active', parseInt(b.dataset.goals, 10) === config.maxScore);
            b.disabled = !isHost;
        });

        document.querySelectorAll('#squad-selector .seg-btn').forEach(b => {
            b.classList.toggle('active', b.dataset.squad === config.squadMode);
            b.disabled = !isHost;
        });

        const squadHints = {
            AUTO: '5v5 en duelos 1v1, o 1 ficha por jugador cuando juegan 3 o más.',
            FIVE_PLUS: 'Al menos 5 fichas por equipo repartidas entre los integrantes.',
            ONE_EACH: 'Exactamente 1 ficha propia para cada jugador conectado.'
        };
        document.getElementById('squad-hint').innerText = squadHints[config.squadMode] || '';

        const aiBlock = document.getElementById('ai-diff-block');
        if (sessionKind === 'SOLO_AI') {
            aiBlock.classList.remove('hidden');
            document.getElementById('btn-ai-normal').classList.toggle('active', config.aiDifficulty === 'NORMAL');
            document.getElementById('btn-ai-pro').classList.toggle('active', config.aiDifficulty === 'PRO');
        } else {
            aiBlock.classList.add('hidden');
        }

        document.getElementById('host-start-wrap').classList.toggle('hidden', !isHost);
        document.getElementById('wait-msg').classList.toggle('hidden', isHost);
    }

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    // ========================================================================
    // SINCRONIZACIÓN DE RED (HOST Y CLIENTE)
    // ========================================================================
    function broadcastLobby() {
        const list = playerOrder
            .filter(id => players[id])
            .map(id => ({ id, nick: players[id].nick, team: players[id].team, isAI: players[id].isAI }));
        updateLobbyUI();
        broadcastAll({
            type: 'LOBBY_SYNC',
            list: list,
            teamStyles: teamStyles,
            config: config
        });
    }

    function handleHostData(peerId, data) {
        if (!data) return;

        if (data.type === 'JOIN') {
            if (Object.keys(players).length >= MAX_PLAYERS && !players[peerId]) {
                const c = clientConns[peerId];
                if (c) safeSend(c, { type: 'ROOM_FULL' });
                return;
            }
            const countA = getTeamPlayers('A').length;
            const countB = getTeamPlayers('B').length;
            const autoTeam = countA <= countB ? 'A' : 'B';
            addLobbyPlayer(peerId, (data.nick || 'Jugador').slice(0, 16), autoTeam, false);
            broadcastLobby();
            return;
        }

        if (data.type === 'LOBBY_TEAM') {
            if (players[peerId] && gameState === 'LOBBY') {
                players[peerId].team = data.team === 'B' ? 'B' : 'A';
                broadcastLobby();
            }
            return;
        }

        if (data.type === 'LOBBY_STYLE') {
            const p = players[peerId];
            if (p && gameState === 'LOBBY' && (data.team === 'A' || data.team === 'B') && p.team === data.team && data.style) {
                applySanitizedStyle(data.team, data.style);
                broadcastLobby();
            }
            return;
        }

        if (data.type === 'SHOOT') {
            if (gameState !== 'PLAYING' || config.mode !== 'TURN' || phase !== 'AIMING') return;
            if (peerId !== activeTurnPlayerId) return;
            executeTurnShot(peerId, data.tokenId, data.vx, data.vy);
            return;
        }

        if (data.type === 'AIM_UPDATE') {
            if (gameState !== 'PLAYING' || config.mode !== 'SIMULTANEOUS' || phase !== 'AIMING') return;
            handleSimultaneousAimInput(peerId, data.tokenId, data.vx, data.vy, !!data.locked);
            return;
        }

        if (data.type === 'AIM_CLEAR') {
            if (gameState !== 'PLAYING' || config.mode !== 'SIMULTANEOUS' || phase !== 'AIMING') return;
            delete armedShots[peerId];
            delete readyFlags[peerId];
            broadcastAimStatusFiltered();
        }
    }

    function applySanitizedStyle(team, st) {
        const isPhoto = st.type === 'photo' && typeof st.dataUrl === 'string' && st.dataUrl.startsWith('data:image/');
        teamStyles[team] = {
            type: isPhoto ? 'photo' : 'country',
            code: isPhoto ? '' : FutbolFlags.getCountryById(st.code).id,
            name: String(st.name || ('Equipo ' + team)).trim().slice(0, 16) || ('Equipo ' + team),
            color: /^#[0-9a-fA-F]{6}$/.test(st.color || '') ? st.color : '#38bdf8',
            dataUrl: isPhoto ? st.dataUrl : ''
        };
        pitchCacheDirty = true;
    }

    function handleHostDisconnect(peerId) {
        delete clientConns[peerId];
        const departed = players[peerId];
        delete players[peerId];
        playerOrder = playerOrder.filter(id => id !== peerId);

        if (gameState === 'LOBBY') {
            broadcastLobby();
            return;
        }

        if (gameState === 'PLAYING' && departed) {
            const mates = getTeamPlayers(departed.team);
            if (mates.length === 0) {
                const winner = departed.team === 'A' ? 'B' : 'A';
                endGame(winner);
                return;
            }
            // Reasignar fichas a compañeros del mismo equipo
            let idx = 0;
            tokens.forEach(tk => {
                if (tk.ownerId === peerId) {
                    const mate = mates[idx % mates.length];
                    tk.ownerId = mate.id;
                    tk.nick = mate.nick;
                    if (passAlignAnim && passAlignAnim.receiverId === tk.id) {
                        passAlignAnim.receiverOwnerId = mate.id;
                        passAlignAnim.receiverNick = mate.nick;
                    }
                    idx++;
                }
            });
            delete armedShots[peerId];
            delete readyFlags[peerId];

            if (config.mode === 'TURN' && phase === 'AIMING' && activeTurnPlayerId === peerId) {
                const nextActor = pickTeamActor(departed.team);
                activeTurnPlayerId = nextActor ? nextActor.id : null;
                phaseEndsAt = performance.now() + TURN_DURATION_MS;
                phaseTotalMs = TURN_DURATION_MS;
                broadcastPhase();
                updateGameHUD();
            } else if (config.mode === 'SIMULTANEOUS' && phase === 'AIMING') {
                broadcastAimStatusFiltered();
                checkAllSimultaneousLocked();
            }
        }
    }

    function handleClientData(data) {
        if (!data) return;

        // Snapshots de física a alta frecuencia
        if (data.t === 'S') {
            if (data.k <= lastRecvSyncSeq) return;
            lastRecvSyncSeq = data.k;

            if (data.b) {
                const [bx, by, bvx, bvy] = data.b;
                const d = Math.hypot(bx - ball.x, by - ball.y);
                if (d > 140) {
                    ball.x = bx;
                    ball.y = by;
                } else {
                    ball.x += (bx - ball.x) * 0.65;
                    ball.y += (by - ball.y) * 0.65;
                }
                ball.vx = bvx;
                ball.vy = bvy;
            }
            if (Array.isArray(data.tk)) {
                for (let i = 0; i < data.tk.length && i < tokens.length; i++) {
                    const [tx, ty, tvx, tvy] = data.tk[i];
                    tokens[i].serverX = tx;
                    tokens[i].serverY = ty;
                    tokens[i].serverVx = tvx;
                    tokens[i].serverVy = tvy;
                    if (Math.hypot(tx - tokens[i].x, ty - tokens[i].y) > 150) {
                        tokens[i].x = tx;
                        tokens[i].y = ty;
                    }
                }
            }
            return;
        }

        if (data.type === 'ROOM_FULL') {
            alert('La sala está llena (máximo 10 jugadores).');
            leaveLobby();
            return;
        }

        if (data.type === 'LOBBY_SYNC') {
            if (data.teamStyles) {
                applySanitizedStyle('A', data.teamStyles.A);
                applySanitizedStyle('B', data.teamStyles.B);
            }
            if (data.config) config = Object.assign(config, data.config);

            players = {};
            playerOrder = [];
            (data.list || []).forEach(p => {
                addLobbyPlayer(p.id, p.nick, p.team, p.isAI);
                if (p.id === myId) myTeam = p.team;
            });
            updateLobbyUI();
            return;
        }

        if (data.type === 'START') {
            if (window.ArcadeAudio) ArcadeAudio.transition();
            applyMatchStartPayload(data);
            showScreen('screen-game');
            startGameLoop();
            return;
        }

        if (data.type === 'PHASE') {
            applyPhasePayload(data);
            return;
        }

        if (data.type === 'PASS_ALIGN') {
            if (data.anim) {
                startClientPassAlignment(data.anim);
            }
            return;
        }

        if (data.type === 'AIM_STATUS') {
            visibleTeamArrows = data.teamArrows || {};
            readyFlags = data.readyFlags || {};
            updateSimControlsUI();
            return;
        }

        if (data.type === 'GOAL') {
            scores = data.scores;
            phase = 'GOAL_CELEBRATION';
            phaseEndsAt = performance.now() + GOAL_CELEBRATION_MS;
            phaseTotalMs = GOAL_CELEBRATION_MS;
            roundPassState = null;
            turnPassChain = 0;
            passAlignAnim = null;
            passHighlightTokenId = null;
            pendingCrowdReaction = null;
            hidePassBanner();
            netPulse[data.scoringTeam === 'A' ? 'B' : 'A'] = 1.0;
            cameraShake = 14;
            spawnGoalConfetti(data.scoringTeam);
            if (window.ArcadeAudio) ArcadeAudio.goal();
            if (window.CrowdAudio) CrowdAudio.goalCelebration(!!data.isAuto);
            if (data.isAuto) {
                const goalY = data.scoringTeam === 'B' ? 70 : LOGICAL_H - 70;
                spawnFloatingText('¡BUUUHHH!', LOGICAL_W * 0.5, goalY, '#f87171');
            }
            showGoalBanner(data.scoringTeam, data.scorerNick, data.isAuto);
            updateGameHUD();
            return;
        }

        if (data.type === 'CROWD') {
            if (data.kind === 'POST_CLANG') {
                if (window.CrowdAudio) CrowdAudio.postClang();
            } else if (data.kind === 'NEAR_MISS') {
                if (window.CrowdAudio) CrowdAudio.nearMiss(data.variant);
                if (data.label) spawnFloatingText(data.label, data.x, data.y, '#fde68a');
            }
            return;
        }

        if (data.type === 'SFX') {
            if (window.ArcadeAudio && typeof ArcadeAudio[data.sfx] === 'function') {
                ArcadeAudio[data.sfx]();
            }
            return;
        }

        if (data.type === 'GAME_OVER') {
            gameState = 'GAMEOVER';
            phase = 'GAMEOVER';
            stopGameLoop();
            showGameOverScreen(data.winner, data.scores, data.stats);
            return;
        }

        if (data.type === 'RETURN_LOBBY') {
            stopGameLoop();
            gameState = 'LOBBY';
            showScreen('screen-lobby');
            updateLobbyUI();
        }
    }

    // ========================================================================
    // INICIO DE PARTIDA, FORMACIONES Y MÁQUINA DE ESTADOS
    // ========================================================================
    function computeTokensPerTeamCount(team) {
        const teamPlayers = getTeamPlayers(team);
        const oppTeam = team === 'A' ? 'B' : 'A';
        const oppPlayers = getTeamPlayers(oppTeam);
        if (config.squadMode === 'FIVE_PLUS') {
            return Math.max(5, teamPlayers.length);
        }
        if (config.squadMode === 'ONE_EACH') {
            return Math.max(1, teamPlayers.length);
        }
        // AUTO: 5v5 si ambos equipos tienen 1 jugador (incluye Solo vs IA y 2P Local), sino 1 por jugador
        if (teamPlayers.length <= 1 && oppPlayers.length <= 1) {
            return 5;
        }
        return Math.max(1, teamPlayers.length);
    }

    function buildFormationEntities() {
        tokens = [];
        ['A', 'B'].forEach(team => {
            const teamPlayers = getTeamPlayers(team);
            const count = computeTokensPerTeamCount(team);
            const form = FORMATIONS[clamp(count, 1, 10)];

            for (let i = 0; i < count; i++) {
                const owner = teamPlayers.length > 0 ? teamPlayers[i % teamPlayers.length] : { id: 'CPU', nick: 'Equipo ' + team };
                const nx = team === 'A' ? form[i][0] : (1 - form[i][0]);
                const ny = team === 'A' ? form[i][1] : (1 - form[i][1]);
                const x = round1(nx * LOGICAL_W);
                const y = round1(ny * LOGICAL_H);
                tokens.push({
                    id: `${team}_${i}`,
                    team: team,
                    ownerId: owner.id,
                    nick: owner.nick,
                    x: x,
                    y: y,
                    vx: 0,
                    vy: 0,
                    radius: TOKEN_RADIUS,
                    mass: TOKEN_MASS,
                    serverX: x,
                    serverY: y,
                    serverVx: 0,
                    serverVy: 0
                });
            }
        });

        ball.x = LOGICAL_W * 0.5;
        ball.y = LOGICAL_H * 0.5;
        ball.vx = 0;
        ball.vy = 0;
        ball.rollX = 0;
        ball.rollY = 0;
        ball.spinAngle = 0;
        ballTrail = [];
    }

    function pickTeamActor(team) {
        const list = getTeamPlayers(team);
        if (list.length === 0) return null;
        const idx = teamTurnIndex[team] % list.length;
        teamTurnIndex[team] = (idx + 1) % list.length;
        return list[idx];
    }

    window.startGame = function () {
        if (!isHost) return;
        const teamA = getTeamPlayers('A');
        const teamB = getTeamPlayers('B');
        if (teamA.length === 0 || teamB.length === 0) {
            showLobbyNotice('Debe haber al menos 1 jugador en Equipo A y 1 en Equipo B.');
            return;
        }

        if (window.ArcadeAudio) ArcadeAudio.transition();
        scores = { A: 0, B: 0 };
        teamTurnIndex = { A: 0, B: 0 };
        matchStartTime = Date.now();
        lastBallTouch = null;
        roundPassState = null;
        turnPassChain = 0;
        passAlignAnim = null;
        passHighlightTokenId = null;
        pendingCrowdReaction = null;
        hidePassBanner();
        syncSeq = 0;
        lastRecvSyncSeq = 0;
        particles = [];
        floatingTexts = [];
        roundNearMissTriggered = false;
        matchStats = { durationStr: '00:00', playerStats: {}, timeline: [] };
        playerOrder.forEach(id => {
            if (players[id]) matchStats.playerStats[id] = { goals: 0, autogoals: 0 };
        });

        buildFormationEntities();
        gameState = 'PLAYING';
        pitchCacheDirty = true;

        const firstTeam = Math.random() < 0.5 ? 'A' : 'B';
        setupAimingPhase(firstTeam, true);

        const payload = {
            type: 'START',
            config: config,
            teamStyles: teamStyles,
            tokens: tokens.map(t => ({ id: t.id, team: t.team, ownerId: t.ownerId, nick: t.nick, x: t.x, y: t.y })),
            ball: { x: ball.x, y: ball.y },
            phaseData: buildPhasePayload()
        };

        if (sessionKind === 'ONLINE') {
            broadcastAll(payload);
        }

        refreshHUDTeams();
        updateGameHUD();
        updateSimControlsUI();
        showScreen('screen-game');
        startGameLoop();
    };

    function applyMatchStartPayload(data) {
        if (data.config) config = Object.assign(config, data.config);
        if (data.teamStyles) {
            applySanitizedStyle('A', data.teamStyles.A);
            applySanitizedStyle('B', data.teamStyles.B);
        }
        scores = { A: 0, B: 0 };
        lastRecvSyncSeq = 0;
        particles = [];
        floatingTexts = [];
        roundNearMissTriggered = false;
        ballTrail = [];
        dragState = null;
        roundPassState = null;
        turnPassChain = 0;
        passAlignAnim = null;
        passHighlightTokenId = null;
        pendingCrowdReaction = null;
        hidePassBanner();

        tokens = (data.tokens || []).map(t => ({
            id: t.id,
            team: t.team,
            ownerId: t.ownerId,
            nick: t.nick,
            x: t.x,
            y: t.y,
            vx: 0,
            vy: 0,
            radius: TOKEN_RADIUS,
            mass: TOKEN_MASS,
            serverX: t.x,
            serverY: t.y,
            serverVx: 0,
            serverVy: 0
        }));

        if (data.ball) {
            ball.x = data.ball.x;
            ball.y = data.ball.y;
            ball.vx = 0;
            ball.vy = 0;
        }
        gameState = 'PLAYING';
        pitchCacheDirty = true;
        refreshHUDTeams();
        if (data.phaseData) applyPhasePayload(data.phaseData);
    }

    function setupAimingPhase(nextTeam, skipBroadcast, opts) {
        clearAITimer();
        const prevTeam = currentTurnTeam;
        phase = 'AIMING';
        dragState = null;
        armedShots = {};
        visibleTeamArrows = {};
        readyFlags = {};
        lastTickBeepSec = -1;
        passAlignAnim = null;
        passHighlightTokenId = (opts && opts.passTokenId) ? opts.passTokenId : null;

        if (config.mode === 'TURN') {
            currentTurnTeam = nextTeam;
            if (nextTeam !== prevTeam && !(opts && opts.forcedPlayerId)) {
                turnPassChain = 0;
            }
            const forcedId = opts && opts.forcedPlayerId;
            if (forcedId && players[forcedId] && players[forcedId].team === currentTurnTeam) {
                activeTurnPlayerId = forcedId;
            } else {
                const actor = pickTeamActor(currentTurnTeam);
                activeTurnPlayerId = actor ? actor.id : null;
            }
            phaseTotalMs = TURN_DURATION_MS;
        } else {
            currentTurnTeam = 'BOTH';
            activeTurnPlayerId = null;
            turnPassChain = 0;
            phaseTotalMs = SIM_DURATION_MS;
        }
        phaseEndsAt = performance.now() + phaseTotalMs;

        if (!skipBroadcast && sessionKind === 'ONLINE' && isHost) {
            broadcastPhase();
        }
        updateGameHUD();
        updateSimControlsUI();
        scheduleAIForCurrentPhase();
    }

    function buildPhasePayload() {
        return {
            type: 'PHASE',
            phase: phase,
            currentTurnTeam: currentTurnTeam,
            activeTurnPlayerId: activeTurnPlayerId,
            phaseDurationMs: Math.max(0, phaseEndsAt - performance.now()),
            phaseTotalMs: phaseTotalMs,
            scores: scores,
            passHighlightTokenId: passHighlightTokenId,
            turnPassChain: turnPassChain,
            resetPositions: phase === 'AIMING' ? {
                ball: { x: round1(ball.x), y: round1(ball.y) },
                tokens: tokens.map(t => [round1(t.x), round1(t.y)])
            } : null
        };
    }

    function broadcastPhase() {
        if (sessionKind === 'ONLINE' && isHost) {
            broadcastAll(buildPhasePayload());
        }
    }

    function applyPhasePayload(data) {
        phase = data.phase;
        currentTurnTeam = data.currentTurnTeam;
        activeTurnPlayerId = data.activeTurnPlayerId;
        phaseTotalMs = data.phaseTotalMs || TURN_DURATION_MS;
        phaseEndsAt = performance.now() + (data.phaseDurationMs || 0);
        lastTickBeepSec = -1;
        passHighlightTokenId = data.passHighlightTokenId || null;
        if (typeof data.turnPassChain === 'number') turnPassChain = data.turnPassChain;

        if (data.scores) scores = data.scores;

        if (phase === 'AIMING') {
            dragState = null;
            passAlignAnim = null;
            armedShots = {};
            visibleTeamArrows = {};
            readyFlags = {};
            if (data.resetPositions) {
                ball.x = data.resetPositions.ball.x;
                ball.y = data.resetPositions.ball.y;
                ball.vx = 0;
                ball.vy = 0;
                const posArr = data.resetPositions.tokens || [];
                for (let i = 0; i < posArr.length && i < tokens.length; i++) {
                    tokens[i].x = posArr[i][0];
                    tokens[i].y = posArr[i][1];
                    tokens[i].vx = 0;
                    tokens[i].vy = 0;
                    tokens[i].serverX = posArr[i][0];
                    tokens[i].serverY = posArr[i][1];
                }
            }
        } else if (phase === 'SIMULATING') {
            dragState = null;
            passAlignAnim = null;
            passHighlightTokenId = null;
            simElapsedSec = 0;
            if (window.ArcadeAudio) ArcadeAudio.shoot();
        }
        updateGameHUD();
        updateSimControlsUI();
    }

    // ========================================================================
    // DISPAROS Y MODO SIMULTÁNEO
    // ========================================================================
    function clampShotVelocity(vx, vy) {
        const spd = Math.hypot(vx, vy);
        if (spd > MAX_SHOT_SPEED) {
            const s = MAX_SHOT_SPEED / spd;
            return { vx: vx * s, vy: vy * s };
        }
        return { vx, vy };
    }

    function executeTurnShot(playerId, tokenId, rawVx, rawVy) {
        const tk = tokens.find(t => t.id === tokenId && t.ownerId === playerId && t.team === currentTurnTeam);
        if (!tk) return;
        const clamped = clampShotVelocity(rawVx, rawVy);
        if (Math.hypot(clamped.vx, clamped.vy) < 40) return;

        clearAITimer();
        passHighlightTokenId = null;
        passAlignAnim = null;
        roundNearMissTriggered = false;
        pendingCrowdReaction = null;
        roundPassState = {
            mode: 'TURN',
            shotTokenId: tk.id,
            launchedTokenIds: new Set([tk.id]),
            activeTeam: currentTurnTeam,
            firstBallTouchTokenId: null,
            directKickByShooter: false,
            touchedEnemy: false,
            emitterTouchPos: null,
            pendingPass: null
        };

        tk.vx = clamped.vx;
        tk.vy = clamped.vy;
        phase = 'SIMULATING';
        simElapsedSec = 0;
        dragState = null;

        if (window.ArcadeAudio) ArcadeAudio.shoot();
        if (sessionKind === 'ONLINE' && isHost) {
            broadcastPhase();
        }
        updateGameHUD();
        updateSimControlsUI();
    }

    function handleSimultaneousAimInput(playerId, tokenId, rawVx, rawVy, locked) {
        const ownedToken = tokens.find(t => t.id === tokenId && t.ownerId === playerId);
        if (!ownedToken) return;

        const clamped = clampShotVelocity(rawVx, rawVy);
        if (Math.hypot(clamped.vx, clamped.vy) < 30) return;

        armedShots[playerId] = {
            tokenId: ownedToken.id,
            vx: round1(clamped.vx),
            vy: round1(clamped.vy),
            locked: !!locked
        };
        readyFlags[playerId] = !!locked;

        if (sessionKind === 'ONLINE' && isHost) {
            broadcastAimStatusFiltered();
        } else {
            // Solo vs IA: jugador humano es LOCAL_P1 (Equipo A)
            const arrows = {};
            if (armedShots[myId]) arrows[myId] = armedShots[myId];
            visibleTeamArrows = arrows;
        }
        updateSimControlsUI();
        checkAllSimultaneousLocked();
    }

    function broadcastAimStatusFiltered() {
        // Enviar al Host su propia vista de equipo
        const hostArrows = {};
        for (let pid in armedShots) {
            if (players[pid] && players[pid].team === myTeam) {
                hostArrows[pid] = armedShots[pid];
            }
        }
        visibleTeamArrows = hostArrows;

        // Enviar a cada cliente solo las flechas de su propio equipo + flags de listo globales
        for (let peerId in clientConns) {
            const p = players[peerId];
            if (!p) continue;
            const teamArrows = {};
            for (let pid in armedShots) {
                if (players[pid] && players[pid].team === p.team) {
                    teamArrows[pid] = armedShots[pid];
                }
            }
            safeSend(clientConns[peerId], {
                type: 'AIM_STATUS',
                teamArrows: teamArrows,
                readyFlags: readyFlags
            });
        }
        updateSimControlsUI();
    }

    function checkAllSimultaneousLocked() {
        if (!isHost || config.mode !== 'SIMULTANEOUS' || phase !== 'AIMING') return;
        const activeIds = playerOrder.filter(id => players[id]);
        if (activeIds.length === 0) return;
        const allLocked = activeIds.every(id => !!readyFlags[id]);
        if (allLocked) {
            const remaining = phaseEndsAt - performance.now();
            if (remaining > 600) {
                phaseEndsAt = performance.now() + 600;
                if (sessionKind === 'ONLINE') broadcastPhase();
            }
        }
    }

    function fireAllSimultaneousShots() {
        clearAITimer();
        const launchedIds = new Set();
        for (let pid in armedShots) {
            const shot = armedShots[pid];
            const tk = tokens.find(t => t.id === shot.tokenId && t.ownerId === pid);
            if (tk) {
                tk.vx = shot.vx;
                tk.vy = shot.vy;
                launchedIds.add(tk.id);
            }
        }
        passHighlightTokenId = null;
        passAlignAnim = null;
        roundNearMissTriggered = false;
        pendingCrowdReaction = null;
        roundPassState = {
            mode: 'SIMULTANEOUS',
            shotTokenId: null,
            launchedTokenIds: launchedIds,
            activeTeam: 'BOTH',
            lastEmitter: null,
            pendingPass: null
        };

        armedShots = {};
        visibleTeamArrows = {};
        readyFlags = {};
        dragState = null;
        phase = 'SIMULATING';
        simElapsedSec = 0;

        if (window.ArcadeAudio) ArcadeAudio.shoot();
        if (sessionKind === 'ONLINE' && isHost) {
            broadcastPhase();
        }
        updateGameHUD();
        updateSimControlsUI();
    }

    window.confirmSimultaneousShot = function () {
        if (gameState !== 'PLAYING' || config.mode !== 'SIMULTANEOUS' || phase !== 'AIMING') return;
        const myShot = visibleTeamArrows[myId] || armedShots[myId];
        if (!myShot) return;

        if (isHost) {
            handleSimultaneousAimInput(myId, myShot.tokenId, myShot.vx, myShot.vy, true);
        } else if (p2pClientCtrl) {
            readyFlags[myId] = true;
            if (visibleTeamArrows[myId]) visibleTeamArrows[myId].locked = true;
            p2pClientCtrl.send({
                type: 'AIM_UPDATE',
                tokenId: myShot.tokenId,
                vx: myShot.vx,
                vy: myShot.vy,
                locked: true
            });
            updateSimControlsUI();
        }
    };

    window.clearSimultaneousShot = function () {
        if (gameState !== 'PLAYING' || config.mode !== 'SIMULTANEOUS' || phase !== 'AIMING') return;
        if (isHost) {
            delete armedShots[myId];
            delete readyFlags[myId];
            if (sessionKind === 'ONLINE') broadcastAimStatusFiltered();
            else visibleTeamArrows = {};
        } else if (p2pClientCtrl) {
            delete visibleTeamArrows[myId];
            delete readyFlags[myId];
            p2pClientCtrl.send({ type: 'AIM_CLEAR' });
        }
        updateSimControlsUI();
    };

    // ========================================================================
    // IA PARA MODO SOLO
    // ========================================================================
    function clearAITimer() {
        if (aiTimeoutId !== null) {
            clearTimeout(aiTimeoutId);
            aiTimeoutId = null;
        }
    }

    function scheduleAIForCurrentPhase() {
        clearAITimer();
        if (!isHost || sessionKind !== 'SOLO_AI' || gameState !== 'PLAYING' || phase !== 'AIMING') return;

        const bot = players['CPU_BOT'];
        if (!bot) return;

        if (config.mode === 'TURN') {
            if (activeTurnPlayerId !== bot.id) return;
            aiTimeoutId = setTimeout(() => {
                if (gameState !== 'PLAYING' || phase !== 'AIMING' || activeTurnPlayerId !== bot.id) return;
                const shot = computeAIShot(bot.id, bot.team);
                if (shot) {
                    executeTurnShot(bot.id, shot.tokenId, shot.vx, shot.vy);
                }
            }, 780);
        } else {
            aiTimeoutId = setTimeout(() => {
                if (gameState !== 'PLAYING' || phase !== 'AIMING') return;
                const shot = computeAIShot(bot.id, bot.team);
                if (shot) {
                    handleSimultaneousAimInput(bot.id, shot.tokenId, shot.vx, shot.vy, true);
                }
            }, 1150);
        }
    }

    function isSegmentClear(x1, y1, x2, y2, clearanceRadius, ignoreIds) {
        const dx = x2 - x1;
        const dy = y2 - y1;
        const dist = Math.hypot(dx, dy);
        if (dist < 1e-4) return { clear: true, blockerCount: 0, enemyBlocker: false };
        const ux = dx / dist;
        const uy = dy / dist;
        let blockerCount = 0;
        let enemyBlocker = false;
        const ignore = ignoreIds || [];

        for (let i = 0; i < tokens.length; i++) {
            const other = tokens[i];
            if (ignore.indexOf(other.id) !== -1) continue;
            const ox = other.x - x1;
            const oy = other.y - y1;
            const proj = ox * ux + oy * uy;
            if (proj > 8 && proj < dist - 8) {
                const perp = Math.abs(ox * (-uy) + oy * ux);
                if (perp < clearanceRadius) {
                    blockerCount++;
                    enemyBlocker = true;
                }
            }
        }
        return { clear: blockerCount === 0, blockerCount, enemyBlocker };
    }

    function computeAIShot(botId, botTeam) {
        const myTokens = tokens.filter(t => t.ownerId === botId);
        if (myTokens.length === 0) return null;

        // Equipo A ataca hacia abajo (y = LOGICAL_H), Equipo B ataca hacia arriba (y = 0)
        const targetGoalY = botTeam === 'A' ? LOGICAL_H + 10 : -10;
        const ownGoalY = botTeam === 'A' ? 0 : LOGICAL_H;
        const goalTargets = [
            { x: LOGICAL_W * 0.5, y: targetGoalY },
            { x: GOAL_X_MIN + 48, y: targetGoalY },
            { x: GOAL_X_MAX - 48, y: targetGoalY }
        ];

        let best = null;
        let bestScore = -Infinity;

        // 1. Evaluar remates directos a portería (centro y ambos palos)
        for (let i = 0; i < myTokens.length; i++) {
            const tk = myTokens[i];
            for (let g = 0; g < goalTargets.length; g++) {
                const gt = goalTargets[g];
                const bToGoalX = gt.x - ball.x;
                const bToGoalY = gt.y - ball.y;
                const bToGoalDist = Math.max(1, Math.hypot(bToGoalX, bToGoalY));
                const dirX = bToGoalX / bToGoalDist;
                const dirY = bToGoalY / bToGoalDist;

                const ghostX = ball.x - dirX * (TOKEN_RADIUS + BALL_RADIUS - 2);
                const ghostY = ball.y - dirY * (TOKEN_RADIUS + BALL_RADIUS - 2);

                const shotDx = ghostX - tk.x;
                const shotDy = ghostY - tk.y;
                const shotDist = Math.max(1, Math.hypot(shotDx, shotDy));
                const sDirX = shotDx / shotDist;
                const sDirY = shotDy / shotDist;

                const align = sDirX * dirX + sDirY * dirY;
                if (align <= 0.15) continue;

                const seg1 = isSegmentClear(tk.x, tk.y, ghostX, ghostY, TOKEN_RADIUS * 1.85, [tk.id]);
                const seg2 = isSegmentClear(ball.x, ball.y, gt.x, gt.y, TOKEN_RADIUS + BALL_RADIUS - 4, [tk.id]);

                let score = align * 2.4 - (shotDist / 650) - (bToGoalDist / 1200);
                if (tk.id === passHighlightTokenId) score += 1.8;
                if (align > 0.78 && seg1.clear && seg2.clear && bToGoalDist < 680) score += 1.35;
                if (!seg1.clear) score -= 2.2;
                if (!seg2.clear) score -= 1.5 * seg2.blockerCount;

                // Despeje urgente si el balón está cerca del propio arco
                const distBallOwnGoal = Math.abs(ball.y - ownGoalY);
                if (distBallOwnGoal < 300 && Math.hypot(ball.x - tk.x, ball.y - tk.y) < 350) {
                    score += 0.65;
                }

                if (score > bestScore) {
                    bestScore = score;
                    best = {
                        kind: 'SHOOT',
                        token: tk,
                        dx: shotDx,
                        dy: shotDy,
                        speed: MAX_SHOT_SPEED * clamp(0.76 + shotDist / 900, 0.76, 0.98)
                    };
                }
            }
        }

        // 2. Evaluar pase táctico a un aliado libre para activar control + auto-alineación
        const canPass = myTokens.length >= 2 && (config.mode !== 'TURN' || turnPassChain < MAX_PASS_CHAIN);
        if (canPass) {
            const ballDistGoal = Math.hypot(LOGICAL_W * 0.5 - ball.x, targetGoalY - ball.y);
            for (let i = 0; i < myTokens.length; i++) {
                const tk = myTokens[i];
                for (let j = 0; j < myTokens.length; j++) {
                    if (i === j) continue;
                    const ally = myTokens[j];
                    const passDx = ally.x - ball.x;
                    const passDy = ally.y - ball.y;
                    const passDist = Math.hypot(passDx, passDy);
                    if (passDist < MIN_PASS_TRAVEL + 45 || passDist > 720) continue;

                    const pDirX = passDx / passDist;
                    const pDirY = passDy / passDist;
                    const ghostX = ball.x - pDirX * (TOKEN_RADIUS + BALL_RADIUS - 2);
                    const ghostY = ball.y - pDirY * (TOKEN_RADIUS + BALL_RADIUS - 2);

                    const shotDx = ghostX - tk.x;
                    const shotDy = ghostY - tk.y;
                    const shotDist = Math.max(1, Math.hypot(shotDx, shotDy));
                    const sDirX = shotDx / shotDist;
                    const sDirY = shotDy / shotDist;

                    const alignPass = sDirX * pDirX + sDirY * pDirY;
                    if (alignPass < 0.30) continue;

                    const seg1 = isSegmentClear(tk.x, tk.y, ghostX, ghostY, TOKEN_RADIUS * 1.85, [tk.id]);
                    if (!seg1.clear) continue;

                    const seg2 = isSegmentClear(ball.x, ball.y, ally.x, ally.y, TOKEN_RADIUS + BALL_RADIUS - 6, [tk.id, ally.id]);
                    if (!seg2.clear) continue;

                    const allyDistGoal = Math.hypot(LOGICAL_W * 0.5 - ally.x, targetGoalY - ally.y);
                    const advanceGain = (ballDistGoal - allyDistGoal) / 600;
                    const allyGoalSeg = isSegmentClear(ally.x, ally.y, LOGICAL_W * 0.5, targetGoalY, TOKEN_RADIUS + BALL_RADIUS - 4, [ally.id, tk.id]);

                    let score = 1.15 + alignPass * 1.45 + advanceGain * 1.35 - (shotDist / 850) - (passDist / 1100);
                    if (allyGoalSeg.clear) score += 0.95;
                    score += config.mode === 'TURN' ? 0.65 : 0.25;
                    if (config.aiDifficulty === 'PRO') score += 0.35;
                    if (Math.abs(ally.y - ownGoalY) < 200) score -= 1.4;

                    if (score > bestScore) {
                        const neededBallSpd = clamp(passDist * 1.75 + 240, 380, 1450);
                        const launchSpd = clamp(
                            neededBallSpd / (1.35 * Math.max(0.55, alignPass)) + shotDist * 2.0,
                            MAX_SHOT_SPEED * 0.38,
                            MAX_SHOT_SPEED * 0.92
                        );
                        bestScore = score;
                        best = {
                            kind: 'PASS',
                            token: tk,
                            dx: shotDx,
                            dy: shotDy,
                            speed: launchSpd
                        };
                    }
                }
            }
        }

        // 3. Respaldo seguro: evitar patear hacia el propio arco (anti-autogol)
        if (!best || bestScore < 0.35) {
            let safeClearBest = null;
            let safeClearScore = -Infinity;
            for (let i = 0; i < myTokens.length; i++) {
                const tk = myTokens[i];
                const dx = ball.x - tk.x;
                const dy = ball.y - tk.y;
                const dist = Math.max(1, Math.hypot(dx, dy));
                const ux = dx / dist;
                const uy = dy / dist;
                const towardEnemyDir = botTeam === 'A' ? 1 : -1;
                const seg = isSegmentClear(tk.x, tk.y, ball.x, ball.y, TOKEN_RADIUS * 1.85, [tk.id]);

                // Penalizar fuertemente tiros que empujan hacia la propia portería
                let sc = uy * towardEnemyDir * 2.0 - dist / 700 + (seg.clear ? 0.8 : -1.2);
                if (uy * towardEnemyDir < -0.25) {
                    // Mejor despejar lateralmente que hacia el propio arco
                    sc -= 2.5;
                }
                if (sc > safeClearScore) {
                    safeClearScore = sc;
                    // Si está detrás del balón respecto al arco propio, desviar hacia banda
                    let aimX = dx;
                    let aimY = dy;
                    if (uy * towardEnemyDir < -0.35) {
                        const sideX = ball.x < LOGICAL_W * 0.5 ? (ball.x + 120) : (ball.x - 120);
                        aimX = sideX - tk.x;
                    }
                    safeClearBest = {
                        kind: 'CLEAR',
                        token: tk,
                        dx: aimX,
                        dy: aimY,
                        speed: MAX_SHOT_SPEED * 0.82
                    };
                }
            }
            if (!best || (safeClearBest && bestScore < 0.25)) {
                best = safeClearBest;
            }
        }

        if (!best) return null;

        const baseAngle = Math.atan2(best.dy, best.dx);
        let jitterMax = config.aiDifficulty === 'PRO' ? 0.04 : 0.12;
        if (best.kind === 'PASS') jitterMax *= 0.65;
        const angle = baseAngle + (Math.random() * 2 - 1) * jitterMax;

        return {
            tokenId: best.token.id,
            vx: Math.cos(angle) * best.speed,
            vy: Math.sin(angle) * best.speed
        };
    }

    // ========================================================================
    // MOTOR FÍSICO SUB-STEPPED (360 HZ EFECTIVOS)
    // ========================================================================
    function applyBodyDamping(body, damping60, linearDrag, subDt) {
        const expDamp = Math.pow(damping60, subDt * 60);
        body.vx *= expDamp;
        body.vy *= expDamp;

        const spd = Math.hypot(body.vx, body.vy);
        if (spd <= STOP_SPEED_EPS) {
            body.vx = 0;
            body.vy = 0;
            return;
        }
        const drop = linearDrag * subDt;
        const newSpd = spd - drop;
        if (newSpd <= STOP_SPEED_EPS) {
            body.vx = 0;
            body.vy = 0;
        } else {
            const s = newSpd / spd;
            body.vx *= s;
            body.vy *= s;
        }
    }

    function getTokenNick(tokenId) {
        const tk = tokens.find(t => t.id === tokenId);
        return tk ? tk.nick : 'Aliado';
    }

    function playPassSnapSfx() {
        if (window.ArcadeAudio && typeof ArcadeAudio.snap === 'function') {
            ArcadeAudio.snap();
        }
        if (sessionKind === 'ONLINE' && isHost) {
            broadcastAll({ type: 'SFX', sfx: 'snap' }, MAX_SYNC_BUFFER_BYTES);
        }
    }

    function evaluateBallContactForPass(token, ballObj) {
        if (!roundPassState || phase !== 'SIMULATING') return { isPassTrap: false };
        // Si el balón ya entró en la boca del arco, priorizar la detección de gol
        if (ballObj.y < 0 || ballObj.y > LOGICAL_H) return { isPassTrap: false };

        if (roundPassState.mode === 'TURN') {
            if (roundPassState.firstBallTouchTokenId === null) {
                roundPassState.firstBallTouchTokenId = token.id;
                if (token.id === roundPassState.shotTokenId) {
                    roundPassState.directKickByShooter = true;
                    roundPassState.emitterTouchPos = { x: ballObj.x, y: ballObj.y };
                }
                return { isPassTrap: false };
            }

            if (!roundPassState.directKickByShooter) return { isPassTrap: false };

            if (token.team !== roundPassState.activeTeam) {
                roundPassState.touchedEnemy = true;
                roundPassState.pendingPass = null;
                return { isPassTrap: false };
            }

            if (token.id === roundPassState.shotTokenId) {
                if (!roundPassState.touchedEnemy) {
                    roundPassState.emitterTouchPos = { x: ballObj.x, y: ballObj.y };
                }
                return { isPassTrap: false };
            }

            if (!roundPassState.touchedEnemy && token.team === roundPassState.activeTeam) {
                if (roundPassState.pendingPass && roundPassState.pendingPass.receiverId === token.id) {
                    return { isPassTrap: true };
                }
                const emPos = roundPassState.emitterTouchPos;
                const travel = emPos ? Math.hypot(ballObj.x - emPos.x, ballObj.y - emPos.y) : 0;
                if (travel >= MIN_PASS_TRAVEL) {
                    roundPassState.pendingPass = {
                        team: token.team,
                        emitterId: roundPassState.shotTokenId,
                        receiverId: token.id,
                        receiverOwnerId: token.ownerId,
                        emitterNick: getTokenNick(roundPassState.shotTokenId),
                        receiverNick: token.nick
                    };
                    spawnImpactSparks(ballObj.x, ballObj.y, '#fbbf24', 9);
                    playPassSnapSfx();
                    return { isPassTrap: true };
                }
            }
            return { isPassTrap: false };
        }

        // Modo SIMULTANEOUS: el último emisor debe ser una ficha lanzada aliada distinta
        const tkSpeed = Math.hypot(token.vx, token.vy);
        const ballSpeed = Math.hypot(ballObj.vx, ballObj.vy);
        const isVolleyShot = roundPassState.launchedTokenIds.has(token.id) && tkSpeed > 520 && tkSpeed > ballSpeed * 1.4;

        if (roundPassState.pendingPass && roundPassState.pendingPass.receiverId === token.id && !isVolleyShot) {
            return { isPassTrap: true };
        }

        const em = roundPassState.lastEmitter;
        if (em && em.wasLaunched && em.team === token.team && em.tokenId !== token.id && !isVolleyShot) {
            const travel = Math.hypot(ballObj.x - em.touchX, ballObj.y - em.touchY);
            if (travel >= MIN_PASS_TRAVEL) {
                roundPassState.pendingPass = {
                    team: token.team,
                    emitterId: em.tokenId,
                    receiverId: token.id,
                    receiverOwnerId: token.ownerId,
                    emitterNick: em.nick,
                    receiverNick: token.nick
                };
                roundPassState.lastEmitter = {
                    tokenId: token.id,
                    team: token.team,
                    nick: token.nick,
                    wasLaunched: false,
                    touchX: ballObj.x,
                    touchY: ballObj.y
                };
                spawnImpactSparks(ballObj.x, ballObj.y, '#fbbf24', 9);
                playPassSnapSfx();
                return { isPassTrap: true };
            }
        }

        if (roundPassState.pendingPass && (token.team !== roundPassState.pendingPass.team || isVolleyShot)) {
            roundPassState.pendingPass = null;
        }
        roundPassState.lastEmitter = {
            tokenId: token.id,
            team: token.team,
            nick: token.nick,
            wasLaunched: roundPassState.launchedTokenIds.has(token.id),
            touchX: ballObj.x,
            touchY: ballObj.y
        };
        return { isPassTrap: false };
    }

    function resolveCircleCollision(a, b, restitution, isBallContact) {
        const minDist = a.radius + b.radius;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dSq = dx * dx + dy * dy;
        if (dSq >= minDist * minDist) return false;

        let nx, ny, dist;
        if (dSq > 1e-8) {
            dist = Math.sqrt(dSq);
            nx = dx / dist;
            ny = dy / dist;
        } else {
            dist = 0;
            nx = 0;
            ny = 1;
        }

        const overlap = minDist - dist;
        const invMa = 1 / a.mass;
        const invMb = 1 / b.mass;
        const invSum = invMa + invMb;

        a.x -= nx * overlap * (invMa / invSum);
        a.y -= ny * overlap * (invMa / invSum);
        b.x += nx * overlap * (invMb / invSum);
        b.y += ny * overlap * (invMb / invSum);

        let isPassTrap = false;
        let effectiveRestitution = restitution;
        if (isBallContact && phase === 'SIMULATING') {
            // Detectar atajada / desvío dramático frente a la boca del propio arco antes del impulso
            const savingTopGoal = a.team === 'A' && b.y < 130 && b.vy < -320 && b.x > GOAL_X_MIN - 25 && b.x < GOAL_X_MAX + 25;
            const savingBottomGoal = a.team === 'B' && b.y > LOGICAL_H - 130 && b.vy > 320 && b.x > GOAL_X_MIN - 25 && b.x < GOAL_X_MAX + 25;
            if (savingTopGoal || savingBottomGoal) {
                scheduleCrowdNearMiss('SAVE', b.x, b.y, 140);
            }
            if (roundPassState) {
                const passRes = evaluateBallContactForPass(a, b);
                if (passRes.isPassTrap) {
                    isPassTrap = true;
                    effectiveRestitution = PASS_TRAP_RESTITUTION;
                }
            }
        }

        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const velAlongNormal = rvx * nx + rvy * ny;

        if (velAlongNormal < 0) {
            const j = -(1 + effectiveRestitution) * velAlongNormal / invSum;
            a.vx -= j * invMa * nx;
            a.vy -= j * invMa * ny;
            b.vx += j * invMb * nx;
            b.vy += j * invMb * ny;

            if (!isPassTrap) {
                const impact = -velAlongNormal;
                if (impact > 110) {
                    const cx = a.x + nx * a.radius;
                    const cy = a.y + ny * a.radius;
                    const sparkColor = isBallContact ? (teamStyles[a.team]?.color || '#ffffff') : '#f8fafc';
                    spawnImpactSparks(cx, cy, sparkColor, impact > 650 ? 8 : 4);
                    playBounceOrHitSfx(impact, isBallContact);
                }
            }
        }

        if (isPassTrap) {
            b.vx *= 0.14;
            b.vy *= 0.14;
            a.vx *= 0.18;
            a.vy *= 0.18;
        }

        if (isBallContact) {
            lastBallTouch = {
                tokenId: a.id,
                ownerId: a.ownerId,
                team: a.team,
                nick: a.nick
            };
        }
        return true;
    }

    function resolveEntityWallsAndGoalPocket(ent, radius, wallRest, allowGoalEntry) {
        // Paredes laterales principales de la cancha
        if (ent.y >= 0 && ent.y <= LOGICAL_H) {
            if (ent.x < radius) {
                ent.x = radius;
                if (ent.vx < 0) {
                    const imp = -ent.vx;
                    ent.vx = -ent.vx * wallRest;
                    if (imp > 140) playBounceOrHitSfx(imp, false);
                }
            } else if (ent.x > LOGICAL_W - radius) {
                ent.x = LOGICAL_W - radius;
                if (ent.vx > 0) {
                    const imp = ent.vx;
                    ent.vx = -ent.vx * wallRest;
                    if (imp > 140) playBounceOrHitSfx(imp, false);
                }
            }
        }

        const inMouthX = ent.x > GOAL_X_MIN + radius * 0.25 && ent.x < GOAL_X_MAX - radius * 0.25;

        // Línea de meta superior (y = 0) y bolsillo arco A (-GOAL_DEPTH .. 0)
        if (ent.y < 0) {
            if (!allowGoalEntry) {
                ent.y = radius;
                if (ent.vy < 0) ent.vy = -ent.vy * wallRest;
            } else {
                // Dentro del bolsillo superior
                if (ent.x < GOAL_X_MIN + radius) {
                    ent.x = GOAL_X_MIN + radius;
                    if (ent.vx < 0) ent.vx = -ent.vx * RESTITUTION_NET_BACK;
                } else if (ent.x > GOAL_X_MAX - radius) {
                    ent.x = GOAL_X_MAX - radius;
                    if (ent.vx > 0) ent.vx = -ent.vx * RESTITUTION_NET_BACK;
                }
                if (ent.y < -GOAL_DEPTH + radius) {
                    ent.y = -GOAL_DEPTH + radius;
                    if (ent.vy < 0) ent.vy = -ent.vy * RESTITUTION_NET_BACK;
                }
            }
        } else if (!inMouthX && ent.y < radius) {
            ent.y = radius;
            if (ent.vy < 0) {
                const imp = -ent.vy;
                ent.vy = -ent.vy * wallRest;
                if (imp > 140) playBounceOrHitSfx(imp, false);
                if (allowGoalEntry && phase === 'SIMULATING' && imp > 260) {
                    const nearPost = Math.min(Math.abs(ent.x - GOAL_X_MIN), Math.abs(ent.x - GOAL_X_MAX));
                    if (nearPost <= 125) {
                        scheduleCrowdNearMiss('NEAR_MISS', ent.x, ent.y, 110);
                    }
                }
            }
        }

        // Línea de meta inferior (y = LOGICAL_H) y bolsillo arco B (LOGICAL_H .. LOGICAL_H + GOAL_DEPTH)
        if (ent.y > LOGICAL_H) {
            if (!allowGoalEntry) {
                ent.y = LOGICAL_H - radius;
                if (ent.vy > 0) ent.vy = -ent.vy * wallRest;
            } else {
                if (ent.x < GOAL_X_MIN + radius) {
                    ent.x = GOAL_X_MIN + radius;
                    if (ent.vx < 0) ent.vx = -ent.vx * RESTITUTION_NET_BACK;
                } else if (ent.x > GOAL_X_MAX - radius) {
                    ent.x = GOAL_X_MAX - radius;
                    if (ent.vx > 0) ent.vx = -ent.vx * RESTITUTION_NET_BACK;
                }
                if (ent.y > LOGICAL_H + GOAL_DEPTH - radius) {
                    ent.y = LOGICAL_H + GOAL_DEPTH - radius;
                    if (ent.vy > 0) ent.vy = -ent.vy * RESTITUTION_NET_BACK;
                }
            }
        } else if (!inMouthX && ent.y > LOGICAL_H - radius) {
            ent.y = LOGICAL_H - radius;
            if (ent.vy > 0) {
                const imp = ent.vy;
                ent.vy = -ent.vy * wallRest;
                if (imp > 140) playBounceOrHitSfx(imp, false);
                if (allowGoalEntry && phase === 'SIMULATING' && imp > 260) {
                    const nearPost = Math.min(Math.abs(ent.x - GOAL_X_MIN), Math.abs(ent.x - GOAL_X_MAX));
                    if (nearPost <= 125) {
                        scheduleCrowdNearMiss('NEAR_MISS', ent.x, ent.y, 110);
                    }
                }
            }
        }

        // 4 postes circulares
        const postMin = radius + GOAL_POST_RADIUS;
        const postMinSq = postMin * postMin;
        for (let i = 0; i < GOAL_POSTS.length; i++) {
            const post = GOAL_POSTS[i];
            const dx = ent.x - post.x;
            const dy = ent.y - post.y;
            const dSq = dx * dx + dy * dy;
            if (dSq < postMinSq && dSq > 1e-8) {
                const dist = Math.sqrt(dSq);
                const nx = dx / dist;
                const ny = dy / dist;
                ent.x = post.x + nx * postMin;
                ent.y = post.y + ny * postMin;
                const vn = ent.vx * nx + ent.vy * ny;
                if (vn < 0) {
                    ent.vx -= (1 + RESTITUTION_POST) * vn * nx;
                    ent.vy -= (1 + RESTITUTION_POST) * vn * ny;
                    const imp = -vn;
                    if (imp > 180) {
                        spawnImpactSparks(post.x, post.y, '#e2e8f0', 7);
                        if (allowGoalEntry && phase === 'SIMULATING' && imp > 240) {
                            playPostClangSfx();
                            scheduleCrowdNearMiss('POST', post.x, post.y, 140);
                        } else {
                            playBounceOrHitSfx(imp, false);
                        }
                        if (imp > 650) cameraShake = Math.max(cameraShake, 6);
                    }
                }
            }
        }
    }

    function spawnFloatingText(text, x, y, color) {
        if (floatingTexts.length > 8) floatingTexts.shift();
        floatingTexts.push({
            text: text,
            x: clamp(x, 120, LOGICAL_W - 120),
            y: clamp(y, 80, LOGICAL_H - 80),
            life: 1.25,
            maxLife: 1.25,
            color: color || '#fde68a'
        });
    }

    function playPostClangSfx() {
        if (window.CrowdAudio && typeof CrowdAudio.postClang === 'function') {
            CrowdAudio.postClang();
        }
        if (sessionKind === 'ONLINE' && isHost) {
            broadcastAll({ type: 'CROWD', kind: 'POST_CLANG' }, MAX_SYNC_BUFFER_BYTES);
        }
    }

    function scheduleCrowdNearMiss(type, x, y, delayMs) {
        if (roundNearMissTriggered || pendingCrowdReaction) return;
        const now = performance.now();
        if (now - lastCrowdReactionAt < CROWD_REACTION_COOLDOWN_MS) return;
        pendingCrowdReaction = {
            type: type,
            x: x,
            y: y,
            fireAt: now + (delayMs || 120)
        };
    }

    function triggerCrowdNearMissNow(info, now) {
        if (!info || roundNearMissTriggered || phase !== 'SIMULATING') return;
        if (now - lastCrowdReactionAt < CROWD_REACTION_COOLDOWN_MS) return;

        roundNearMissTriggered = true;
        lastCrowdReactionAt = now;
        const variant = Math.floor(Math.random() * CROWD_VARIANTS.length);
        const sigh = CROWD_VARIANTS[variant];
        let label = sigh;
        if (info.type === 'POST') label = '¡AL PALO! ' + sigh;
        else if (info.type === 'SAVE') label = '¡CASI! ' + sigh;

        if (window.CrowdAudio && typeof CrowdAudio.nearMiss === 'function') {
            CrowdAudio.nearMiss(variant);
        }
        spawnFloatingText(label, info.x, info.y, '#fde68a');

        if (sessionKind === 'ONLINE' && isHost) {
            broadcastAll({
                type: 'CROWD',
                kind: 'NEAR_MISS',
                variant: variant,
                label: label,
                x: round1(info.x),
                y: round1(info.y)
            }, MAX_SYNC_BUFFER_BYTES);
        }
    }

    function playBounceOrHitSfx(impactSpeed, isBallHit) {
        const now = performance.now();
        if (now - lastBounceSfxAt < 50) return;
        lastBounceSfxAt = now;
        const sfxName = (isBallHit && impactSpeed > 320) ? 'hit' : 'bounce';
        if (window.ArcadeAudio && typeof ArcadeAudio[sfxName] === 'function') {
            ArcadeAudio[sfxName]();
        }
        if (sessionKind === 'ONLINE' && isHost) {
            broadcastAll({ type: 'SFX', sfx: sfxName }, MAX_SYNC_BUFFER_BYTES);
        }
    }

    function stepHostPhysics(dt) {
        simElapsedSec += dt;
        const subDt = dt / PHYSICS_SUBSTEPS;
        const ballObj = {
            x: ball.x, y: ball.y, vx: ball.vx, vy: ball.vy,
            radius: BALL_RADIUS, mass: BALL_MASS
        };

        // Salvaguarda anti-bucle infinito tras 5.5s
        const extraBraking = simElapsedSec > 5.5 ? 0.90 : 1.0;

        for (let step = 0; step < PHYSICS_SUBSTEPS; step++) {
            // 1. Integrar posiciones y fricción
            for (let i = 0; i < tokens.length; i++) {
                const t = tokens[i];
                t.x += t.vx * subDt;
                t.y += t.vy * subDt;
                applyBodyDamping(t, TOKEN_DAMPING_60HZ * extraBraking, LINEAR_DRAG_TOKEN, subDt);
                const spd = Math.hypot(t.vx, t.vy);
                if (spd > MAX_TOKEN_SPEED) {
                    const s = MAX_TOKEN_SPEED / spd;
                    t.vx *= s;
                    t.vy *= s;
                }
            }

            ballObj.x += ballObj.vx * subDt;
            ballObj.y += ballObj.vy * subDt;
            const inGoalPocket = ballObj.y < 0 || ballObj.y > LOGICAL_H;
            const ballDamp = (phase === 'GOAL_CELEBRATION' && inGoalPocket) ? 0.88 : (BALL_DAMPING_60HZ * extraBraking);
            applyBodyDamping(ballObj, ballDamp, LINEAR_DRAG_BALL, subDt);
            const bSpd = Math.hypot(ballObj.vx, ballObj.vy);
            if (bSpd > MAX_BALL_SPEED) {
                const s = MAX_BALL_SPEED / bSpd;
                ballObj.vx *= s;
                ballObj.vy *= s;
            }

            // 2. Colisiones cuerpo-cuerpo (2 iteraciones para pilas de fichas)
            for (let iter = 0; iter < 2; iter++) {
                for (let i = 0; i < tokens.length; i++) {
                    for (let j = i + 1; j < tokens.length; j++) {
                        resolveCircleCollision(tokens[i], tokens[j], RESTITUTION_TOKEN_TOKEN, false);
                    }
                    resolveCircleCollision(tokens[i], ballObj, RESTITUTION_TOKEN_BALL, true);
                }
            }

            // 3. Paredes, postes y bolsillo del arco
            for (let i = 0; i < tokens.length; i++) {
                resolveEntityWallsAndGoalPocket(tokens[i], TOKEN_RADIUS, RESTITUTION_WALL_TOKEN, false);
            }
            resolveEntityWallsAndGoalPocket(ballObj, BALL_RADIUS, RESTITUTION_WALL_BALL, true);

            // 4. Detección de gol en fase SIMULATING
            if (phase === 'SIMULATING') {
                if (ballObj.y < -BALL_RADIUS * 0.45 && ballObj.x > GOAL_X_MIN && ballObj.x < GOAL_X_MAX) {
                    ball.x = ballObj.x; ball.y = ballObj.y; ball.vx = ballObj.vx; ball.vy = ballObj.vy;
                    handleGoal('B');
                    return;
                }
                if (ballObj.y > LOGICAL_H + BALL_RADIUS * 0.45 && ballObj.x > GOAL_X_MIN && ballObj.x < GOAL_X_MAX) {
                    ball.x = ballObj.x; ball.y = ballObj.y; ball.vx = ballObj.vx; ball.vy = ballObj.vy;
                    handleGoal('A');
                    return;
                }
            }
        }

        ball.x = ballObj.x;
        ball.y = ballObj.y;
        ball.vx = ballObj.vx;
        ball.vy = ballObj.vy;
        updateBallVisualRoll(dt);

        // 5. Verificar fin de movimiento en SIMULATING
        if (phase === 'SIMULATING') {
            let moving = Math.hypot(ball.vx, ball.vy) > 0;
            if (!moving) {
                for (let i = 0; i < tokens.length; i++) {
                    if (Math.hypot(tokens[i].vx, tokens[i].vy) > 0) {
                        moving = true;
                        break;
                    }
                }
            }
            if (!moving || simElapsedSec >= SIM_MAX_DURATION_SEC) {
                ball.vx = 0;
                ball.vy = 0;
                tokens.forEach(t => { t.vx = 0; t.vy = 0; });

                const pendingPass = roundPassState ? roundPassState.pendingPass : null;
                const rec = pendingPass ? tokens.find(t => t.id === pendingPass.receiverId) : null;
                if (pendingPass && rec && Math.hypot(rec.x - ball.x, rec.y - ball.y) <= PASS_MAX_FINAL_DIST) {
                    startPassAlignment(pendingPass);
                    return;
                }

                turnPassChain = 0;
                roundPassState = null;
                if (config.mode === 'TURN') {
                    const nextTeam = currentTurnTeam === 'A' ? 'B' : 'A';
                    setupAimingPhase(nextTeam, false);
                } else {
                    setupAimingPhase('BOTH', false);
                }
            }
        }
    }

    function computePassAlignment(receiver, team) {
        const goalX = LOGICAL_W * 0.5;
        const goalY = team === 'A' ? LOGICAL_H : 0;
        const dx = goalX - ball.x;
        const dy = goalY - ball.y;
        const dist = Math.hypot(dx, dy);
        const ux = dist > 1e-4 ? dx / dist : 0;
        const uy = dist > 1e-4 ? dy / dist : (team === 'A' ? 1 : -1);

        const sep = TOKEN_RADIUS + BALL_RADIUS + PASS_GAP;
        const minSep = TOKEN_RADIUS + BALL_RADIUS + 6;
        const tokenMargin = TOKEN_RADIUS + 6;
        const ballMargin = BALL_RADIUS + 8;

        const toX = clamp(ball.x - ux * sep, tokenMargin, LOGICAL_W - tokenMargin);
        const toY = clamp(ball.y - uy * sep, tokenMargin, LOGICAL_H - tokenMargin);

        let ballToX = clamp(ball.x, ballMargin, LOGICAL_W - ballMargin);
        let ballToY = clamp(ball.y, ballMargin, LOGICAL_H - ballMargin);

        if (Math.hypot(ballToX - toX, ballToY - toY) < minSep) {
            let candX = clamp(toX + ux * sep, ballMargin, LOGICAL_W - ballMargin);
            let candY = clamp(toY + uy * sep, ballMargin, LOGICAL_H - ballMargin);
            if (Math.hypot(candX - toX, candY - toY) < minSep) {
                const cx = LOGICAL_W * 0.5 - toX;
                const cy = LOGICAL_H * 0.5 - toY;
                const cd = Math.max(1, Math.hypot(cx, cy));
                candX = clamp(toX + (cx / cd) * sep, ballMargin, LOGICAL_W - ballMargin);
                candY = clamp(toY + (cy / cd) * sep, ballMargin, LOGICAL_H - ballMargin);
            }
            ballToX = candX;
            ballToY = candY;
        }

        const nudges = [];
        const minTokenSep = TOKEN_RADIUS * 2 + 4;
        for (let i = 0; i < tokens.length; i++) {
            const other = tokens[i];
            if (other.id === receiver.id) continue;
            const ox = other.x - toX;
            const oy = other.y - toY;
            const od = Math.hypot(ox, oy);
            if (od < minTokenSep) {
                const nx = od > 1e-4 ? ox / od : -uy;
                const ny = od > 1e-4 ? oy / od : ux;
                let nxPos = clamp(toX + nx * minTokenSep, tokenMargin, LOGICAL_W - tokenMargin);
                let nyPos = clamp(toY + ny * minTokenSep, tokenMargin, LOGICAL_H - tokenMargin);

                const bx = nxPos - ballToX;
                const by = nyPos - ballToY;
                const bd = Math.hypot(bx, by);
                if (bd < minSep) {
                    const bnx = bd > 1e-4 ? bx / bd : nx;
                    const bny = bd > 1e-4 ? by / bd : ny;
                    nxPos = clamp(ballToX + bnx * (minSep + 2), tokenMargin, LOGICAL_W - tokenMargin);
                    nyPos = clamp(ballToY + bny * (minSep + 2), tokenMargin, LOGICAL_H - tokenMargin);
                }

                nudges.push({
                    id: other.id,
                    fromX: round1(other.x),
                    fromY: round1(other.y),
                    toX: round1(nxPos),
                    toY: round1(nyPos)
                });
            }
        }

        return {
            toX: round1(toX),
            toY: round1(toY),
            ballToX: round1(ballToX),
            ballToY: round1(ballToY),
            nudges: nudges
        };
    }

    function startPassAlignment(passInfo) {
        const rec = tokens.find(t => t.id === passInfo.receiverId);
        if (!rec) return;

        const align = computePassAlignment(rec, passInfo.team);
        const nextChain = config.mode === 'TURN' ? (turnPassChain + 1) : 0;
        const grantsBonusTurn = config.mode === 'TURN' && nextChain <= MAX_PASS_CHAIN;
        turnPassChain = nextChain;

        phase = 'PASS_ALIGN';
        phaseTotalMs = PASS_ALIGN_MS;
        phaseEndsAt = performance.now() + PASS_ALIGN_MS;

        passAlignAnim = {
            team: passInfo.team,
            receiverId: rec.id,
            receiverOwnerId: passInfo.receiverOwnerId,
            receiverNick: passInfo.receiverNick,
            emitterNick: passInfo.emitterNick,
            grantsBonusTurn: grantsBonusTurn,
            fromX: round1(rec.x),
            fromY: round1(rec.y),
            toX: align.toX,
            toY: align.toY,
            ballFromX: round1(ball.x),
            ballFromY: round1(ball.y),
            ballToX: align.ballToX,
            ballToY: align.ballToY,
            nudges: align.nudges,
            startTime: performance.now(),
            durationMs: PASS_ALIGN_MS
        };

        if (window.ArcadeAudio && typeof ArcadeAudio.correct === 'function') {
            ArcadeAudio.correct();
        }
        showPassBanner(passInfo.team, passInfo.emitterNick, passInfo.receiverNick, grantsBonusTurn);
        updateGameHUD();

        if (sessionKind === 'ONLINE' && isHost) {
            const netAnim = Object.assign({}, passAlignAnim);
            delete netAnim.startTime;
            broadcastAll({ type: 'PASS_ALIGN', anim: netAnim });
        }
    }

    function startClientPassAlignment(animData) {
        phase = 'PASS_ALIGN';
        phaseTotalMs = animData.durationMs || PASS_ALIGN_MS;
        phaseEndsAt = performance.now() + phaseTotalMs;
        dragState = null;

        passAlignAnim = Object.assign({}, animData, {
            startTime: performance.now(),
            durationMs: phaseTotalMs
        });

        if (window.ArcadeAudio && typeof ArcadeAudio.correct === 'function') {
            ArcadeAudio.correct();
        }
        showPassBanner(animData.team, animData.emitterNick, animData.receiverNick, animData.grantsBonusTurn);
        updateGameHUD();
    }

    function updatePassAlignmentAnimation(now) {
        if (!passAlignAnim) return;
        const t = clamp((now - passAlignAnim.startTime) / Math.max(1, passAlignAnim.durationMs), 0, 1);
        const ease = 1 - Math.pow(1 - t, 3);

        const rec = tokens.find(tk => tk.id === passAlignAnim.receiverId);
        if (rec) {
            rec.x = passAlignAnim.fromX + (passAlignAnim.toX - passAlignAnim.fromX) * ease;
            rec.y = passAlignAnim.fromY + (passAlignAnim.toY - passAlignAnim.fromY) * ease;
            rec.serverX = rec.x;
            rec.serverY = rec.y;
        }
        ball.x = passAlignAnim.ballFromX + (passAlignAnim.ballToX - passAlignAnim.ballFromX) * ease;
        ball.y = passAlignAnim.ballFromY + (passAlignAnim.ballToY - passAlignAnim.ballFromY) * ease;

        if (Array.isArray(passAlignAnim.nudges)) {
            for (let i = 0; i < passAlignAnim.nudges.length; i++) {
                const n = passAlignAnim.nudges[i];
                const other = tokens.find(tk => tk.id === n.id);
                if (other) {
                    other.x = n.fromX + (n.toX - n.fromX) * ease;
                    other.y = n.fromY + (n.toY - n.fromY) * ease;
                    other.serverX = other.x;
                    other.serverY = other.y;
                }
            }
        }
    }

    function finishPassAlignment() {
        if (!passAlignAnim) return;
        const anim = passAlignAnim;

        const rec = tokens.find(tk => tk.id === anim.receiverId);
        if (rec) {
            rec.x = anim.toX;
            rec.y = anim.toY;
            rec.vx = 0;
            rec.vy = 0;
            rec.serverX = anim.toX;
            rec.serverY = anim.toY;
        }
        ball.x = anim.ballToX;
        ball.y = anim.ballToY;
        ball.vx = 0;
        ball.vy = 0;
        if (Array.isArray(anim.nudges)) {
            for (let i = 0; i < anim.nudges.length; i++) {
                const n = anim.nudges[i];
                const other = tokens.find(tk => tk.id === n.id);
                if (other) {
                    other.x = n.toX;
                    other.y = n.toY;
                    other.vx = 0;
                    other.vy = 0;
                    other.serverX = n.toX;
                    other.serverY = n.toY;
                }
            }
        }

        passAlignAnim = null;
        roundPassState = null;

        if (config.mode === 'TURN') {
            if (anim.grantsBonusTurn) {
                setupAimingPhase(anim.team, false, {
                    forcedPlayerId: anim.receiverOwnerId,
                    passTokenId: anim.receiverId
                });
            } else {
                turnPassChain = 0;
                const nextTeam = anim.team === 'A' ? 'B' : 'A';
                setupAimingPhase(nextTeam, false);
            }
        } else {
            setupAimingPhase('BOTH', false, {
                passTokenId: anim.receiverId
            });
        }
    }

    function updateBallVisualRoll(dt) {
        ball.rollX += ball.vx * dt;
        ball.rollY += ball.vy * dt;
        const spd = Math.hypot(ball.vx, ball.vy);
        if (spd > 10) {
            ball.spinAngle = Math.atan2(ball.vy, ball.vx);
        }
        if (spd > 280) {
            ballTrail.push({ x: ball.x, y: ball.y });
            if (ballTrail.length > 9) ballTrail.shift();
        } else if (ballTrail.length > 0) {
            ballTrail.shift();
        }
    }

    function stepClientVisualSmoothing(dt) {
        const blend = 1 - Math.exp(-26 * dt);
        for (let i = 0; i < tokens.length; i++) {
            const t = tokens[i];
            if (t.serverX !== undefined) {
                t.serverX += (t.serverVx || 0) * dt * 0.3;
                t.serverY += (t.serverVy || 0) * dt * 0.3;
                t.x += (t.serverX - t.x) * blend;
                t.y += (t.serverY - t.y) * blend;
            }
        }
        ball.x += ball.vx * dt * 0.35;
        ball.y += ball.vy * dt * 0.35;
        updateBallVisualRoll(dt);
    }

    // ========================================================================
    // GOLES Y FIN DE PARTIDA
    // ========================================================================
    function handleGoal(scoringTeam) {
        if (phase !== 'SIMULATING' || gameState !== 'PLAYING') return;
        scores[scoringTeam]++;
        phase = 'GOAL_CELEBRATION';
        phaseTotalMs = GOAL_CELEBRATION_MS;
        phaseEndsAt = performance.now() + GOAL_CELEBRATION_MS;
        roundPassState = null;
        turnPassChain = 0;
        passAlignAnim = null;
        passHighlightTokenId = null;
        pendingCrowdReaction = null;
        hidePassBanner();

        const concededTeam = scoringTeam === 'A' ? 'B' : 'A';
        netPulse[concededTeam] = 1.0;
        cameraShake = 14;
        spawnGoalConfetti(scoringTeam);

        const elapsedSecs = Math.floor((Date.now() - matchStartTime) / 1000);
        const mins = String(Math.floor(elapsedSecs / 60)).padStart(2, '0');
        const secs = String(elapsedSecs % 60).padStart(2, '0');
        const timeStr = `${mins}:${secs}`;

        let isAuto = false;
        let scorerId = lastBallTouch ? lastBallTouch.ownerId : null;
        let scorerNick = lastBallTouch ? lastBallTouch.nick : 'Rebote';

        if (scorerId && players[scorerId] && matchStats.playerStats[scorerId]) {
            if (players[scorerId].team !== scoringTeam) {
                isAuto = true;
                matchStats.playerStats[scorerId].autogoals++;
            } else {
                matchStats.playerStats[scorerId].goals++;
            }
        }

        matchStats.timeline.push({
            team: scoringTeam,
            time: timeStr,
            scorerId: scorerId,
            scorerNick: scorerNick,
            isAuto: isAuto
        });
        lastBallTouch = null;

        if (window.ArcadeAudio) ArcadeAudio.goal();
        if (window.CrowdAudio) CrowdAudio.goalCelebration(isAuto);
        if (isAuto) {
            const goalY = scoringTeam === 'B' ? 70 : LOGICAL_H - 70;
            spawnFloatingText('¡BUUUHHH!', LOGICAL_W * 0.5, goalY, '#f87171');
        }
        showGoalBanner(scoringTeam, scorerNick, isAuto);
        updateGameHUD();

        if (sessionKind === 'ONLINE') {
            broadcastAll({
                type: 'GOAL',
                scoringTeam: scoringTeam,
                concededTeam: concededTeam,
                scorerNick: scorerNick,
                isAuto: isAuto,
                scores: scores
            });
        }
    }

    function finishGoalCelebration() {
        const lastGoal = matchStats.timeline[matchStats.timeline.length - 1];
        const lastScoringTeam = lastGoal ? lastGoal.team : 'A';
        if (scores[lastScoringTeam] >= config.maxScore) {
            endGame(lastScoringTeam);
            return;
        }
        const concededTeam = lastScoringTeam === 'A' ? 'B' : 'A';
        buildFormationEntities();
        setupAimingPhase(config.mode === 'TURN' ? concededTeam : 'BOTH', false);
    }

    function endGame(winningTeam) {
        clearAITimer();
        gameState = 'GAMEOVER';
        phase = 'GAMEOVER';
        stopGameLoop();

        const elapsedSecs = Math.floor((Date.now() - matchStartTime) / 1000);
        const mins = String(Math.floor(elapsedSecs / 60)).padStart(2, '0');
        const secs = String(elapsedSecs % 60).padStart(2, '0');
        matchStats.durationStr = `${mins}:${secs}`;

        if (sessionKind === 'ONLINE') {
            broadcastAll({
                type: 'GAME_OVER',
                winner: winningTeam,
                scores: scores,
                stats: matchStats
            });
        }
        showGameOverScreen(winningTeam, scores, matchStats);
    }

    function showGameOverScreen(winner, finalScores, stats) {
        const banner = document.getElementById('goal-banner');
        if (banner) banner.classList.add('hidden');
        hidePassBanner();
        roundPassState = null;
        turnPassChain = 0;
        passAlignAnim = null;
        passHighlightTokenId = null;
        document.getElementById('sim-controls').classList.add('hidden');
        showScreen('screen-gameover');

        if (window.ArcadeAudio) {
            if (sessionKind === 'LOCAL_2P' || winner === myTeam) ArcadeAudio.victory();
            else ArcadeAudio.defeat();
        }

        const winStyle = teamStyles[winner];
        const flagCvs = document.getElementById('gameover-winner-flag');
        const fctx = flagCvs.getContext('2d');
        fctx.clearRect(0, 0, flagCvs.width, flagCvs.height);
        fctx.save();
        fctx.translate(flagCvs.width / 2, flagCvs.height / 2);
        FutbolFlags.drawTokenEmblem(fctx, winStyle, 42);
        fctx.restore();

        const titleEl = document.getElementById('winner-title');
        titleEl.innerText = `¡${(winStyle.name || ('EQUIPO ' + winner)).toUpperCase()} GANA!`;
        titleEl.style.color = winStyle.color || '#4ade80';

        document.getElementById('gameover-final-score').innerText = `${finalScores.A} - ${finalScores.B}`;
        document.getElementById('stat-duration').innerText = stats.durationStr || '00:00';

        let bestPlayer = null;
        let maxG = 0;
        let htmlPlayers = '';
        for (let id in stats.playerStats) {
            const p = players[id];
            if (!p) continue;
            const g = stats.playerStats[id].goals || 0;
            const ag = stats.playerStats[id].autogoals || 0;
            if (g > maxG) {
                maxG = g;
                bestPlayer = p;
            }
            const col = teamStyles[p.team]?.color || '#fff';
            htmlPlayers += `<div style="margin-bottom:4px;"><span style="color:${col};font-weight:700;">${escapeHtml(p.nick)}</span>: ${g} Goles${ag > 0 ? ` <span style="color:#f87171;">(${ag} autogol)</span>` : ''}</div>`;
        }
        if (bestPlayer && maxG > 0) {
            const col = teamStyles[bestPlayer.team]?.color || '#4ade80';
            htmlPlayers = `<div style="margin-bottom:10px;font-weight:800;color:#4ade80;">👑 MVP: <span style="color:${col}">${escapeHtml(bestPlayer.nick)}</span> (${maxG})</div>` + htmlPlayers;
        }
        document.getElementById('stats-players').innerHTML = htmlPlayers || 'Sin anotaciones registradas.';

        let htmlTimeline = '';
        if (!stats.timeline || stats.timeline.length === 0) {
            htmlTimeline = 'Sin goles registrados.';
        } else {
            stats.timeline.forEach(ev => {
                const tName = teamStyles[ev.team]?.name || ('Equipo ' + ev.team);
                const tCol = teamStyles[ev.team]?.color || '#fff';
                const autoStr = ev.isAuto ? " <span style='color:#f87171'>(Autogol)</span>" : '';
                htmlTimeline += `<div style="margin-bottom:4px;">[${ev.time}] <span style="color:${tCol};font-weight:700;">${escapeHtml(tName)}</span> - ${escapeHtml(ev.scorerNick)}${autoStr}</div>`;
            });
        }
        document.getElementById('stats-timeline').innerHTML = htmlTimeline;

        document.getElementById('gameover-host-controls').classList.toggle('hidden', !isHost);
        document.getElementById('gameover-wait-msg').classList.toggle('hidden', isHost);
    }

    window.returnToLobby = function () {
        if (!isHost) return;
        stopGameLoop();
        clearAITimer();
        hidePassBanner();
        roundPassState = null;
        turnPassChain = 0;
        passAlignAnim = null;
        passHighlightTokenId = null;
        pendingCrowdReaction = null;
        floatingTexts = [];
        gameState = 'LOBBY';
        if (sessionKind === 'ONLINE') {
            broadcastAll({ type: 'RETURN_LOBBY' });
            broadcastLobby();
        } else {
            updateLobbyUI();
        }
        showScreen('screen-lobby');
    };

    window.exitCurrentMatch = function () {
        stopGameLoop();
        clearAITimer();
        if (sessionKind === 'ONLINE' && !isHost) {
            leaveLobby();
            return;
        }
        if (isHost) {
            returnToLobby();
        } else {
            leaveLobby();
        }
    };

    // ========================================================================
    // HUD Y CONTROLES UI EN PARTIDA
    // ========================================================================
    function refreshHUDTeams() {
        ['A', 'B'].forEach(team => {
            const lower = team.toLowerCase();
            const cvs = document.getElementById(`hud-flag-${lower}`);
            const hctx = cvs.getContext('2d');
            hctx.clearRect(0, 0, cvs.width, cvs.height);
            hctx.save();
            hctx.translate(cvs.width / 2, cvs.height / 2);
            FutbolFlags.drawTokenEmblem(hctx, teamStyles[team], 17, refreshHUDTeams);
            hctx.restore();
            document.getElementById(`hud-name-${lower}`).innerText = getShortTeamName(team);
        });
    }

    function updateGameHUD() {
        document.getElementById('score-a').innerText = scores.A;
        document.getElementById('score-b').innerText = scores.B;

        const turnEl = document.getElementById('hud-turn-label');
        if (phase === 'GOAL_CELEBRATION') {
            turnEl.innerText = '¡GOOOOOL!';
            turnEl.style.color = '#4ade80';
        } else if (phase === 'PASS_ALIGN') {
            turnEl.innerText = '⚡ ¡PASE!';
            turnEl.style.color = '#fbbf24';
        } else if (phase === 'SIMULATING') {
            turnEl.innerText = '⚡ ¡EN ACCIÓN!';
            turnEl.style.color = '#fbbf24';
        } else if (config.mode === 'SIMULTANEOUS') {
            turnEl.innerText = '🎯 APUNTEN TODOS';
            turnEl.style.color = '#38bdf8';
        } else {
            const actor = activeTurnPlayerId && players[activeTurnPlayerId];
            const tColor = teamStyles[currentTurnTeam]?.color || '#ffffff';
            const passTag = turnPassChain > 0 ? ' (PASE)' : '';
            if (actor) {
                const isMine = (sessionKind !== 'LOCAL_2P' && actor.id === myId);
                turnEl.innerText = (isMine ? 'TU TURNO' : `TURNO: ${actor.nick.toUpperCase()}`) + passTag;
            } else {
                turnEl.innerText = `TURNO ${getShortTeamName(currentTurnTeam)}${passTag}`;
            }
            turnEl.style.color = tColor;
        }
    }

    function updateHUDTimerDisplay(now) {
        const timerEl = document.getElementById('hud-timer');
        const barEl = document.getElementById('hud-timer-bar');
        if (phase !== 'AIMING') {
            timerEl.innerText = '--';
            timerEl.classList.remove('urgent');
            barEl.style.width = '0%';
            return;
        }
        const remMs = Math.max(0, phaseEndsAt - now);
        const remSec = Math.ceil(remMs / 1000);
        timerEl.innerText = remSec + 's';
        timerEl.classList.toggle('urgent', remSec <= 5);
        const pct = clamp((remMs / Math.max(1, phaseTotalMs)) * 100, 0, 100);
        barEl.style.width = pct.toFixed(1) + '%';
    }

    function updateSimControlsUI() {
        const wrap = document.getElementById('sim-controls');
        if (gameState !== 'PLAYING' || config.mode !== 'SIMULTANEOUS' || phase !== 'AIMING') {
            wrap.classList.add('hidden');
            return;
        }
        wrap.classList.remove('hidden');

        const statusEl = document.getElementById('sim-status-text');
        const btnReady = document.getElementById('btn-sim-ready');
        const btnClear = document.getElementById('btn-sim-clear');

        const myShot = visibleTeamArrows[myId] || armedShots[myId];
        const totalP = playerOrder.filter(id => players[id]).length;
        const readyCount = playerOrder.filter(id => players[id] && readyFlags[id]).length;

        if (!myShot) {
            statusEl.innerText = `Arrastra una ficha para apuntar (${readyCount}/${totalP} listos)`;
            btnReady.classList.add('hidden');
            btnClear.classList.add('hidden');
        } else if (readyFlags[myId]) {
            statusEl.innerText = `✓ Tiro confirmado (${readyCount}/${totalP} listos)`;
            btnReady.classList.add('hidden');
            btnClear.classList.remove('hidden');
        } else {
            statusEl.innerText = `Tiro armado (${readyCount}/${totalP} listos)`;
            btnReady.classList.remove('hidden');
            btnClear.classList.remove('hidden');
        }
    }

    function showGoalBanner(scoringTeam, scorerNick, isAuto) {
        const banner = document.getElementById('goal-banner');
        const title = document.getElementById('goal-banner-title');
        const sub = document.getElementById('goal-banner-sub');
        const st = teamStyles[scoringTeam];

        banner.style.borderColor = st.color || '#4ade80';
        title.innerText = '¡GOOOOOL!';
        sub.innerText = `${st.name || ('Equipo ' + scoringTeam)} • ${scorerNick || 'Rebote'}${isAuto ? ' (Autogol)' : ''}`;
        banner.classList.remove('hidden');
        banner.style.animation = 'none';
        void banner.offsetWidth;
        banner.style.animation = '';

        if (goalBannerTimer) clearTimeout(goalBannerTimer);
        goalBannerTimer = setTimeout(() => {
            banner.classList.add('hidden');
        }, 1650);
    }

    function showPassBanner(team, emitterNick, receiverNick, grantsBonusTurn) {
        const banner = document.getElementById('pass-banner');
        const title = document.getElementById('pass-banner-title');
        const sub = document.getElementById('pass-banner-sub');
        if (!banner || !title || !sub) return;

        const st = teamStyles[team];
        banner.style.borderColor = st?.color || '#fbbf24';
        if (config.mode === 'TURN') {
            title.innerText = grantsBonusTurn ? '⚡ ¡PASE! +1 TIRO' : '⚡ ¡PASE!';
        } else {
            title.innerText = '⚡ ¡PASE CONTROLADO!';
        }
        const fromStr = emitterNick ? emitterNick : getShortTeamName(team);
        const toStr = receiverNick ? receiverNick : 'Aliado';
        sub.innerText = (fromStr === toStr)
            ? `${toStr} • Alineado hacia el arco`
            : `${fromStr} ➜ ${toStr} • Alineado al arco`;

        banner.classList.remove('hidden');
        banner.style.animation = 'none';
        void banner.offsetWidth;
        banner.style.animation = '';

        if (passBannerTimer) clearTimeout(passBannerTimer);
        passBannerTimer = setTimeout(() => {
            banner.classList.add('hidden');
        }, 1350);
    }

    function hidePassBanner() {
        if (passBannerTimer) {
            clearTimeout(passBannerTimer);
            passBannerTimer = null;
        }
        const banner = document.getElementById('pass-banner');
        if (banner) banner.classList.add('hidden');
    }

    window.toggleMuteUI = function () {
        if (!window.ArcadeAudio) return;
        const muted = ArcadeAudio.toggleMute();
        document.getElementById('btn-mute').innerText = muted ? '🔇' : '🔊';
    };

    // ========================================================================
    // CÁMARA ADAPTATIVA (HORIZONTAL / VERTICAL) E INPUT RESORTERA
    // ========================================================================
    function resizeGameCanvas() {
        canvasRect = canvas.getBoundingClientRect();
        viewWidth = canvasRect.width || window.innerWidth;
        viewHeight = canvasRect.height || window.innerHeight;
        viewDpr = Math.min(window.devicePixelRatio || 1, 2);

        const hudEl = document.getElementById('game-hud');
        hudTopH = (hudEl && hudEl.offsetHeight) ? hudEl.offsetHeight : 58;

        const targetW = Math.max(1, Math.floor(viewWidth * viewDpr));
        const targetH = Math.max(1, Math.floor(viewHeight * viewDpr));
        if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
        }

        const availW = Math.max(100, viewWidth - 16);
        const availH = Math.max(100, viewHeight - hudTopH - 14);

        // Si el ancho disponible supera o iguala el alto -> cancha HORIZONTAL; si es más alto -> VERTICAL
        isLandscape = availW >= availH;
        renderScale = isLandscape
            ? Math.min(availW / WORLD_FULL_H, availH / WORLD_FULL_W)
            : Math.min(availW / WORLD_FULL_W, availH / WORLD_FULL_H);

        pitchCenterX = viewWidth * 0.5;
        pitchCenterY = hudTopH + (viewHeight - hudTopH) * 0.5;
    }

    window.addEventListener('resize', () => {
        if (gameState === 'PLAYING') resizeGameCanvas();
    });
    if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', () => {
            if (gameState === 'PLAYING') resizeGameCanvas();
        });
    }
    window.addEventListener('orientationchange', () => {
        setTimeout(() => {
            if (gameState === 'PLAYING') resizeGameCanvas();
        }, 90);
    });

    function getCameraAngle() {
        if (sessionKind === 'LOCAL_2P') {
            return isLandscape ? -Math.PI / 2 : 0;
        }
        if (isLandscape) {
            return myTeam === 'A' ? -Math.PI / 2 : Math.PI / 2;
        }
        return myTeam === 'B' ? 0 : Math.PI;
    }

    // Sin clamp para poder estirar la resortera fuera del campo
    function screenToLogical(clientX, clientY) {
        if (!canvasRect || canvasRect.width === 0) {
            canvasRect = canvas.getBoundingClientRect();
        }
        const sx = clientX - canvasRect.left;
        const sy = clientY - canvasRect.top;

        const cx = sx - pitchCenterX;
        const cy = sy - pitchCenterY;

        const theta = getCameraAngle();
        const cos = Math.cos(theta);
        const sin = Math.sin(theta);
        const rx = cx * cos + cy * sin;
        const ry = -cx * sin + cy * cos;

        return {
            x: (rx / renderScale) + LOGICAL_W * 0.5,
            y: (ry / renderScale) + LOGICAL_H * 0.5
        };
    }

    function canPlayerControlToken(tk) {
        if (gameState !== 'PLAYING' || phase !== 'AIMING') return false;
        if (config.mode === 'TURN') {
            if (sessionKind === 'LOCAL_2P') {
                return tk.ownerId === activeTurnPlayerId;
            }
            return tk.ownerId === myId && activeTurnPlayerId === myId;
        }
        return tk.ownerId === myId;
    }

    function computeDragVector(tk, dragX, dragY) {
        const pullDx = tk.x - dragX;
        const pullDy = tk.y - dragY;
        const pullDist = Math.hypot(pullDx, pullDy);
        if (pullDist < MIN_PULL_DIST) {
            return { active: false, pullDist, vx: 0, vy: 0, powerRatio: 0, dirX: 0, dirY: 0 };
        }
        const clampedPull = Math.min(pullDist, MAX_PULL_DIST);
        const powerRatio = (clampedPull - MIN_PULL_DIST) / (MAX_PULL_DIST - MIN_PULL_DIST);
        // Curva ligeramente cuadrática para precisión en pases suaves y potencia en remates
        const speed = MAX_SHOT_SPEED * (0.14 + 0.86 * Math.pow(powerRatio, 0.92));
        const dirX = pullDx / pullDist;
        const dirY = pullDy / pullDist;
        return {
            active: true,
            pullDist: clampedPull,
            powerRatio: powerRatio,
            dirX: dirX,
            dirY: dirY,
            vx: dirX * speed,
            vy: dirY * speed
        };
    }

    canvas.addEventListener('pointerdown', (e) => {
        if (gameState !== 'PLAYING' || phase !== 'AIMING') return;
        e.preventDefault();
        if (dragState !== null) return;

        const pt = screenToLogical(e.clientX, e.clientY);
        let bestToken = null;
        let bestDist = TOKEN_RADIUS * 1.6;

        for (let i = 0; i < tokens.length; i++) {
            const tk = tokens[i];
            if (!canPlayerControlToken(tk)) continue;
            const d = Math.hypot(pt.x - tk.x, pt.y - tk.y);
            if (d <= bestDist) {
                bestDist = d;
                bestToken = tk;
            }
        }

        if (!bestToken) return;

        dragState = {
            tokenId: bestToken.id,
            pointerId: e.pointerId,
            currentX: pt.x,
            currentY: pt.y
        };
        try { canvas.setPointerCapture(e.pointerId); } catch (err) { }
    });

    canvas.addEventListener('pointermove', (e) => {
        if (!dragState || e.pointerId !== dragState.pointerId) return;
        const pt = screenToLogical(e.clientX, e.clientY);
        dragState.currentX = pt.x;
        dragState.currentY = pt.y;
    });

    function finishPointerDrag(e) {
        if (!dragState || e.pointerId !== dragState.pointerId) return;
        const st = dragState;
        dragState = null;

        if (gameState !== 'PLAYING' || phase !== 'AIMING') return;
        const tk = tokens.find(t => t.id === st.tokenId);
        if (!tk || !canPlayerControlToken(tk)) return;

        const vec = computeDragVector(tk, st.currentX, st.currentY);
        if (!vec.active) return;

        if (config.mode === 'TURN') {
            const actorId = sessionKind === 'LOCAL_2P' ? activeTurnPlayerId : myId;
            if (isHost) {
                executeTurnShot(actorId, tk.id, vec.vx, vec.vy);
            } else if (p2pClientCtrl) {
                p2pClientCtrl.send({
                    type: 'SHOOT',
                    tokenId: tk.id,
                    vx: round1(vec.vx),
                    vy: round1(vec.vy)
                });
            }
        } else {
            if (isHost) {
                handleSimultaneousAimInput(myId, tk.id, vec.vx, vec.vy, false);
            } else if (p2pClientCtrl) {
                visibleTeamArrows[myId] = {
                    tokenId: tk.id,
                    vx: round1(vec.vx),
                    vy: round1(vec.vy),
                    locked: false
                };
                readyFlags[myId] = false;
                p2pClientCtrl.send({
                    type: 'AIM_UPDATE',
                    tokenId: tk.id,
                    vx: round1(vec.vx),
                    vy: round1(vec.vy),
                    locked: false
                });
                updateSimControlsUI();
            }
        }
    }

    canvas.addEventListener('pointerup', finishPointerDrag);
    canvas.addEventListener('pointercancel', () => { dragState = null; });
    canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    canvas.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

    // ========================================================================
    // EFECTOS Y PARTÍCULAS
    // ========================================================================
    function spawnImpactSparks(x, y, color, count) {
        for (let i = 0; i < count; i++) {
            if (particles.length > 90) particles.shift();
            const a = Math.random() * Math.PI * 2;
            const spd = 90 + Math.random() * 260;
            particles.push({
                x, y,
                vx: Math.cos(a) * spd,
                vy: Math.sin(a) * spd,
                life: 0.35 + Math.random() * 0.25,
                maxLife: 0.6,
                size: 3 + Math.random() * 3,
                color: color || '#ffffff',
                confetti: false
            });
        }
    }

    function spawnGoalConfetti(scoringTeam) {
        const goalY = scoringTeam === 'B' ? 12 : LOGICAL_H - 12;
        const c1 = teamStyles[scoringTeam]?.color || '#4ade80';
        const palette = [c1, '#ffffff', '#fbbf24', '#38bdf8'];
        for (let i = 0; i < 42; i++) {
            if (particles.length > 140) particles.shift();
            const a = (scoringTeam === 'B' ? Math.PI * 0.5 : -Math.PI * 0.5) + (Math.random() - 0.5) * 1.9;
            const spd = 160 + Math.random() * 480;
            const life = 0.9 + Math.random() * 0.8;
            particles.push({
                x: GOAL_X_MIN + Math.random() * (GOAL_X_MAX - GOAL_X_MIN),
                y: goalY,
                vx: Math.cos(a) * spd,
                vy: Math.sin(a) * spd,
                life: life,
                maxLife: life,
                size: 5 + Math.random() * 5,
                color: palette[i % palette.length],
                confetti: true
            });
        }
    }

    // ========================================================================
    // CACHÉ DE CANCHA DE FÚTBOL DE ALTA CALIDAD
    // ========================================================================
    function rebuildPitchCache() {
        const c = pitchCacheCtx;
        c.clearRect(0, 0, WORLD_FULL_W, WORLD_FULL_H);

        // Fondo de estadio
        c.fillStyle = '#091a10';
        c.fillRect(0, 0, WORLD_FULL_W, WORLD_FULL_H);

        c.save();
        c.translate(PAD_X, PAD_Y);

        // Borde exterior de césped / banda
        c.fillStyle = '#144922';
        c.fillRect(-16, -16, LOGICAL_W + 32, LOGICAL_H + 32);

        // 10 franjas alternadas de césped
        const stripes = 10;
        const stripeH = LOGICAL_H / stripes;
        for (let i = 0; i < stripes; i++) {
            c.fillStyle = i % 2 === 0 ? '#2f8f3e' : '#287c35';
            c.fillRect(0, i * stripeH, LOGICAL_W, stripeH + 0.5);
        }

        // Viñeta suave del campo
        const vig = c.createRadialGradient(
            LOGICAL_W * 0.5, LOGICAL_H * 0.5, LOGICAL_W * 0.25,
            LOGICAL_W * 0.5, LOGICAL_H * 0.5, LOGICAL_H * 0.72
        );
        vig.addColorStop(0, 'rgba(255,255,255,0.05)');
        vig.addColorStop(1, 'rgba(0,0,0,0.22)');
        c.fillStyle = vig;
        c.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

        // Porterías (bolsillos y malla estática base)
        function drawGoalPocketBase(isTop, color) {
            const gy = isTop ? -GOAL_DEPTH : LOGICAL_H;
            c.fillStyle = 'rgba(6, 15, 24, 0.55)';
            c.fillRect(GOAL_X_MIN, gy, GOAL_X_MAX - GOAL_X_MIN, GOAL_DEPTH);

            // Tinte sutil del equipo defensor
            c.fillStyle = FutbolFlags.shadeHex(color || '#38bdf8', -40);
            c.globalAlpha = 0.22;
            c.fillRect(GOAL_X_MIN, gy, GOAL_X_MAX - GOAL_X_MIN, GOAL_DEPTH);
            c.globalAlpha = 1;

            // Malla geométrica
            c.strokeStyle = 'rgba(255, 255, 255, 0.28)';
            c.lineWidth = 1.6;
            c.beginPath();
            for (let x = GOAL_X_MIN; x <= GOAL_X_MAX; x += 23) {
                c.moveTo(x, gy);
                c.lineTo(x, gy + GOAL_DEPTH);
            }
            for (let y = gy; y <= gy + GOAL_DEPTH; y += 17) {
                c.moveTo(GOAL_X_MIN, y);
                c.lineTo(GOAL_X_MAX, y);
            }
            c.stroke();

            // Marco exterior de la red
            c.strokeStyle = '#e2e8f0';
            c.lineWidth = 5;
            c.beginPath();
            if (isTop) {
                c.moveTo(GOAL_X_MIN, 0);
                c.lineTo(GOAL_X_MIN, -GOAL_DEPTH);
                c.lineTo(GOAL_X_MAX, -GOAL_DEPTH);
                c.lineTo(GOAL_X_MAX, 0);
            } else {
                c.moveTo(GOAL_X_MIN, LOGICAL_H);
                c.lineTo(GOAL_X_MIN, LOGICAL_H + GOAL_DEPTH);
                c.lineTo(GOAL_X_MAX, LOGICAL_H + GOAL_DEPTH);
                c.lineTo(GOAL_X_MAX, LOGICAL_H);
            }
            c.stroke();
        }

        drawGoalPocketBase(true, teamStyles.A.color);
        drawGoalPocketBase(false, teamStyles.B.color);

        // Líneas reglamentarias blancas
        c.strokeStyle = 'rgba(255, 255, 255, 0.88)';
        c.lineWidth = 5;
        c.strokeRect(0, 0, LOGICAL_W, LOGICAL_H);

        // Línea central y círculo central
        c.beginPath();
        c.moveTo(0, LOGICAL_H / 2);
        c.lineTo(LOGICAL_W, LOGICAL_H / 2);
        c.stroke();

        c.beginPath();
        c.arc(LOGICAL_W / 2, LOGICAL_H / 2, 108, 0, Math.PI * 2);
        c.stroke();

        c.fillStyle = 'rgba(255, 255, 255, 0.92)';
        c.beginPath();
        c.arc(LOGICAL_W / 2, LOGICAL_H / 2, 8, 0, Math.PI * 2);
        c.fill();

        // Áreas grandes y chicas
        const bigW = 470, bigH = 195;
        const smallW = 320, smallH = 74;
        const bigX = (LOGICAL_W - bigW) / 2;
        const smallX = (LOGICAL_W - smallW) / 2;

        // Superior
        c.strokeRect(bigX, 0, bigW, bigH);
        c.strokeRect(smallX, 0, smallW, smallH);
        c.beginPath();
        c.arc(LOGICAL_W / 2, 145, 7, 0, Math.PI * 2);
        c.fill();
        c.beginPath();
        c.arc(LOGICAL_W / 2, 145, 92, 0.56, Math.PI - 0.56);
        c.stroke();

        // Inferior
        c.strokeRect(bigX, LOGICAL_H - bigH, bigW, bigH);
        c.strokeRect(smallX, LOGICAL_H - smallH, smallW, smallH);
        c.beginPath();
        c.arc(LOGICAL_W / 2, LOGICAL_H - 145, 7, 0, Math.PI * 2);
        c.fill();
        c.beginPath();
        c.arc(LOGICAL_W / 2, LOGICAL_H - 145, 92, Math.PI + 0.56, Math.PI * 2 - 0.56);
        c.stroke();

        // Arcos de córner
        const cr = 34;
        c.beginPath(); c.arc(0, 0, cr, 0, Math.PI / 2); c.stroke();
        c.beginPath(); c.arc(LOGICAL_W, 0, cr, Math.PI / 2, Math.PI); c.stroke();
        c.beginPath(); c.arc(0, LOGICAL_H, cr, -Math.PI / 2, 0); c.stroke();
        c.beginPath(); c.arc(LOGICAL_W, LOGICAL_H, cr, Math.PI, Math.PI * 1.5); c.stroke();

        // Postes metálicos con sombra
        GOAL_POSTS.forEach(p => {
            c.fillStyle = 'rgba(0, 0, 0, 0.38)';
            c.beginPath();
            c.arc(p.x + 2, p.y + 3, GOAL_POST_RADIUS + 2, 0, Math.PI * 2);
            c.fill();

            c.fillStyle = '#f1f5f9';
            c.beginPath();
            c.arc(p.x, p.y, GOAL_POST_RADIUS, 0, Math.PI * 2);
            c.fill();

            c.strokeStyle = '#64748b';
            c.lineWidth = 2.5;
            c.stroke();
        });

        c.restore();
        pitchCacheDirty = false;
    }

    // ========================================================================
    // RENDERIZADO DE CANCHA, RESORTERA, FICHAS 3D Y BALÓN
    // ========================================================================
    function drawAimArrow(x, y, vx, vy, color, alpha, dashed) {
        const spd = Math.hypot(vx, vy);
        if (spd < 30) return;
        const len = 34 + (spd / MAX_SHOT_SPEED) * 145;
        const angle = Math.atan2(vy, vx);

        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);
        ctx.globalAlpha = alpha;

        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        if (dashed) ctx.setLineDash([10, 8]);

        ctx.beginPath();
        ctx.moveTo(TOKEN_RADIUS * 0.72, 0);
        ctx.lineTo(TOKEN_RADIUS * 0.72 + len - 14, 0);
        ctx.stroke();
        ctx.setLineDash([]);

        const tipX = TOKEN_RADIUS * 0.72 + len;
        ctx.beginPath();
        ctx.moveTo(tipX, 0);
        ctx.lineTo(tipX - 20, -12);
        ctx.lineTo(tipX - 20, 12);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }

    function drawPreviewBounceLine(startX, startY, dirX, dirY, length) {
        // Trayectoria punteada con 1 rebote en pared lateral/fondo para apuntar con precisión
        const maxSeg = Math.min(340, length);
        let tWall = Infinity;
        let hitAxis = null;

        if (dirX < -1e-4) {
            const tx = (BALL_RADIUS - startX) / dirX;
            if (tx > 0 && tx < tWall) { tWall = tx; hitAxis = 'X'; }
        } else if (dirX > 1e-4) {
            const tx = (LOGICAL_W - BALL_RADIUS - startX) / dirX;
            if (tx > 0 && tx < tWall) { tWall = tx; hitAxis = 'X'; }
        }
        if (dirY < -1e-4) {
            const ty = (BALL_RADIUS - startY) / dirY;
            if (ty > 0 && ty < tWall) { tWall = ty; hitAxis = 'Y'; }
        } else if (dirY > 1e-4) {
            const ty = (LOGICAL_H - BALL_RADIUS - startY) / dirY;
            if (ty > 0 && ty < tWall) { tWall = ty; hitAxis = 'Y'; }
        }

        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 8]);
        ctx.beginPath();
        ctx.moveTo(startX, startY);

        if (tWall < maxSeg && hitAxis) {
            const hx = startX + dirX * tWall;
            const hy = startY + dirY * tWall;
            ctx.lineTo(hx, hy);
            const rem = (maxSeg - tWall) * 0.7;
            const rdx = hitAxis === 'X' ? -dirX : dirX;
            const rdy = hitAxis === 'Y' ? -dirY : dirY;
            ctx.lineTo(hx + rdx * rem, hy + rdy * rem);
        } else {
            ctx.lineTo(startX + dirX * maxSeg, startY + dirY * maxSeg);
        }
        ctx.stroke();
        ctx.restore();
    }

    function drawSlingshotUI(now) {
        if (!dragState || phase !== 'AIMING') return;
        const tk = tokens.find(t => t.id === dragState.tokenId);
        if (!tk) return;

        const vec = computeDragVector(tk, dragState.currentX, dragState.currentY);

        // Anillo de potencia alrededor de la ficha
        const ringR = TOKEN_RADIUS + 14 + vec.powerRatio * 28;
        let ringColor = '#94a3b8';
        if (vec.active) {
            if (vec.powerRatio < 0.35) ringColor = '#4ade80';
            else if (vec.powerRatio < 0.7) ringColor = '#facc15';
            else if (vec.powerRatio < 0.9) ringColor = '#fb923c';
            else ringColor = '#ef4444';
        }

        ctx.save();
        ctx.strokeStyle = ringColor;
        ctx.lineWidth = 5;
        ctx.globalAlpha = vec.active ? 0.85 : 0.45;
        ctx.beginPath();
        ctx.arc(tk.x, tk.y, ringR, 0, Math.PI * 2);
        ctx.stroke();

        // Relleno sutil del rango
        ctx.fillStyle = ringColor;
        ctx.globalAlpha = vec.active ? 0.14 : 0.06;
        ctx.fill();

        // Banda elástica hacia el dedo
        ctx.globalAlpha = 0.6;
        ctx.strokeStyle = ringColor;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(tk.x, tk.y);
        ctx.lineTo(dragState.currentX, dragState.currentY);
        ctx.stroke();

        ctx.fillStyle = ringColor;
        ctx.beginPath();
        ctx.arc(dragState.currentX, dragState.currentY, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        if (vec.active) {
            drawPreviewBounceLine(tk.x, tk.y, vec.dirX, vec.dirY, 160 + vec.powerRatio * 210);
            drawAimArrow(tk.x, tk.y, vec.vx, vec.vy, ringColor, 0.95, false);
        } else {
            // Aviso sutil de cancelación
            ctx.save();
            ctx.translate(tk.x, tk.y);
            ctx.rotate(-getCameraAngle());
            ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
            ctx.fillRect(-72, -TOKEN_RADIUS - 36, 144, 24);
            ctx.fillStyle = '#e2e8f0';
            ctx.font = 'bold 12px Outfit, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('SOLTAR = CANCELAR', 0, -TOKEN_RADIUS - 24);
            ctx.restore();
        }
    }

    function drawSoccerBall() {
        // Estela de alta velocidad
        for (let i = 0; i < ballTrail.length; i++) {
            const p = ballTrail[i];
            const frac = (i + 1) / (ballTrail.length + 1);
            ctx.fillStyle = `rgba(255, 255, 255, ${frac * 0.2})`;
            ctx.beginPath();
            ctx.arc(p.x, p.y, BALL_RADIUS * (0.45 + frac * 0.45), 0, Math.PI * 2);
            ctx.fill();
        }

        // Sombra sobre césped
        ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
        ctx.beginPath();
        ctx.arc(ball.x + 3, ball.y + 5, BALL_RADIUS, 0, Math.PI * 2);
        ctx.fill();

        // Cuerpo blanco del balón
        ctx.save();
        ctx.translate(ball.x, ball.y);
        ctx.beginPath();
        ctx.arc(0, 0, BALL_RADIUS, 0, Math.PI * 2);
        ctx.clip();

        const grad = ctx.createRadialGradient(-BALL_RADIUS * 0.3, -BALL_RADIUS * 0.32, 2, 0, 0, BALL_RADIUS);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.7, '#e2e8f0');
        grad.addColorStop(1, '#94a3b8');
        ctx.fillStyle = grad;
        ctx.fillRect(-BALL_RADIUS, -BALL_RADIUS, BALL_RADIUS * 2, BALL_RADIUS * 2);

        // Pentágonos dinámicos según rodado
        const ox = Math.sin(ball.rollX * 0.045) * (BALL_RADIUS * 0.46);
        const oy = Math.sin(ball.rollY * 0.045) * (BALL_RADIUS * 0.46);

        ctx.fillStyle = '#0f172a';
        function drawPent(px, py, r) {
            ctx.beginPath();
            for (let k = 0; k < 5; k++) {
                const a = -Math.PI / 2 + k * ((Math.PI * 2) / 5);
                const x = px + Math.cos(a) * r;
                const y = py + Math.sin(a) * r;
                if (k === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
            ctx.closePath();
            ctx.fill();
        }

        drawPent(ox, oy, BALL_RADIUS * 0.34);
        for (let k = 0; k < 5; k++) {
            const a = k * ((Math.PI * 2) / 5) + ball.spinAngle * 0.25;
            drawPent(ox + Math.cos(a) * BALL_RADIUS * 0.92, oy + Math.sin(a) * BALL_RADIUS * 0.92, BALL_RADIUS * 0.26);
        }

        ctx.restore();

        // Contorno limpio del balón
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(ball.x, ball.y, BALL_RADIUS, 0, Math.PI * 2);
        ctx.stroke();
    }

    function render(now) {
        if (pitchCacheDirty) rebuildPitchCache();

        ctx.setTransform(viewDpr, 0, 0, viewDpr, 0, 0);
        ctx.fillStyle = '#07120d';
        ctx.fillRect(0, 0, viewWidth, viewHeight);

        const camAngle = getCameraAngle();
        let shakeX = 0, shakeY = 0;
        if (cameraShake > 0.2) {
            shakeX = (Math.random() - 0.5) * cameraShake;
            shakeY = (Math.random() - 0.5) * cameraShake;
            cameraShake *= 0.86;
        } else {
            cameraShake = 0;
        }

        ctx.save();
        ctx.translate(pitchCenterX + shakeX, pitchCenterY + shakeY);
        if (camAngle !== 0) ctx.rotate(camAngle);
        ctx.scale(renderScale, renderScale);
        ctx.translate(-LOGICAL_W * 0.5, -LOGICAL_H * 0.5);

        // 1. Cancha cacheada O(1)
        ctx.drawImage(pitchCacheCanvas, -PAD_X, -PAD_Y);

        // 2. Pulso luminoso en portería tras gol
        ['A', 'B'].forEach(t => {
            if (netPulse[t] > 0.01) {
                const gy = t === 'A' ? -GOAL_DEPTH : LOGICAL_H;
                ctx.save();
                ctx.globalAlpha = netPulse[t] * 0.65;
                ctx.strokeStyle = '#4ade80';
                ctx.lineWidth = 8;
                ctx.strokeRect(GOAL_X_MIN, gy, GOAL_X_MAX - GOAL_X_MIN, GOAL_DEPTH);
                ctx.restore();
                netPulse[t] *= 0.93;
            }
        });

        // 3. Flechas de equipo ya armadas (en modo simultáneo)
        if (config.mode === 'SIMULTANEOUS' && phase === 'AIMING') {
            for (let pid in visibleTeamArrows) {
                const ar = visibleTeamArrows[pid];
                const tk = tokens.find(t => t.id === ar.tokenId);
                if (!tk) continue;
                const isMine = pid === myId;
                drawAimArrow(
                    tk.x, tk.y, ar.vx, ar.vy,
                    isMine ? (ar.locked ? '#4ade80' : '#38bdf8') : 'rgba(255,255,255,0.6)',
                    isMine ? 0.9 : 0.45,
                    !isMine
                );
            }
        }

        // 4. Interfaz resortera activa + guía dorada de pase alineado
        drawSlingshotUI(now);

        const activePassHighlightId = (phase === 'PASS_ALIGN' && passAlignAnim)
            ? passAlignAnim.receiverId
            : (phase === 'AIMING' && passHighlightTokenId && !dragState ? passHighlightTokenId : null);
        if (activePassHighlightId) {
            const hTk = tokens.find(t => t.id === activePassHighlightId);
            if (hTk) {
                const targetGoalY = hTk.team === 'A' ? LOGICAL_H : 0;
                const gdx = LOGICAL_W * 0.5 - hTk.x;
                const gdy = targetGoalY - hTk.y;
                const gLen = Math.max(1, Math.hypot(gdx, gdy));
                const guideDist = Math.min(260, gLen);

                ctx.save();
                ctx.strokeStyle = 'rgba(251, 191, 36, 0.52)';
                ctx.lineWidth = 4;
                ctx.setLineDash([10, 8]);
                ctx.beginPath();
                ctx.moveTo(hTk.x, hTk.y);
                ctx.lineTo(hTk.x + (gdx / gLen) * guideDist, hTk.y + (gdy / gLen) * guideDist);
                ctx.stroke();
                ctx.restore();
            }
        }

        // 5. Fichas 3D
        const showOwnerNames = (getTeamPlayers('A').length > 1 || getTeamPlayers('B').length > 1);
        const pulse = 0.5 + 0.5 * Math.sin(now * 0.008);

        for (let i = 0; i < tokens.length; i++) {
            const tk = tokens[i];
            const playable = canPlayerControlToken(tk);

            // Halo dorado para ficha receptora de pase
            if (activePassHighlightId && tk.id === activePassHighlightId) {
                ctx.save();
                ctx.strokeStyle = '#fbbf24';
                ctx.globalAlpha = 0.55 + pulse * 0.4;
                ctx.lineWidth = 5;
                ctx.beginPath();
                ctx.arc(tk.x, tk.y, TOKEN_RADIUS + 10 + pulse * 4, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
            }

            // Aro pulsante indicador de turno/disponibilidad
            if (playable && (!dragState || dragState.tokenId !== tk.id)) {
                ctx.save();
                ctx.strokeStyle = teamStyles[tk.team]?.color || '#4ade80';
                ctx.globalAlpha = 0.35 + pulse * 0.55;
                ctx.lineWidth = 4;
                ctx.beginPath();
                ctx.arc(tk.x, tk.y, TOKEN_RADIUS + 6 + pulse * 4, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
            }

            // Sombra en césped
            ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
            ctx.beginPath();
            ctx.arc(tk.x + 3, tk.y + 6, TOKEN_RADIUS, 0, Math.PI * 2);
            ctx.fill();

            // Ficha contra-rotada para mantener bandera/foto siempre derecha
            ctx.save();
            ctx.translate(tk.x, tk.y);
            ctx.rotate(-camAngle);
            FutbolFlags.drawTokenEmblem(ctx, teamStyles[tk.team], TOKEN_RADIUS);

            // Insignia ✓ si su dueño confirmó en modo simultáneo
            if (config.mode === 'SIMULTANEOUS' && phase === 'AIMING' && readyFlags[tk.ownerId]) {
                ctx.fillStyle = '#22c55e';
                ctx.beginPath();
                ctx.arc(TOKEN_RADIUS * 0.72, -TOKEN_RADIUS * 0.72, 11, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = 2;
                ctx.stroke();
                ctx.fillStyle = '#ffffff';
                ctx.font = 'bold 13px Outfit, sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('✓', TOKEN_RADIUS * 0.72, -TOKEN_RADIUS * 0.70);
            }

            // Nombre del dueño debajo de la ficha en partidas de varios jugadores
            if (showOwnerNames && tk.nick) {
                ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
                ctx.fillRect(-34, TOKEN_RADIUS + 4, 68, 17);
                ctx.fillStyle = '#f8fafc';
                ctx.font = 'bold 11px Outfit, sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(tk.nick.slice(0, 9), 0, TOKEN_RADIUS + 12.5);
            }
            ctx.restore();
        }

        // 6. Balón
        drawSoccerBall();

        // 7. Partículas y confeti
        for (let i = 0; i < particles.length; i++) {
            const p = particles[i];
            ctx.save();
            ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
            ctx.fillStyle = p.color;
            if (p.confetti) {
                ctx.translate(p.x, p.y);
                ctx.rotate(p.life * 8);
                ctx.fillRect(-p.size * 0.5, -p.size * 0.3, p.size, p.size * 0.6);
            } else {
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.size * clamp(p.life / p.maxLife, 0.2, 1), 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.restore();
        }

        // 8. Textos flotantes de reacción del público (contra-rotados)
        for (let i = 0; i < floatingTexts.length; i++) {
            const ft = floatingTexts[i];
            const progress = 1 - clamp(ft.life / ft.maxLife, 0, 1);
            const alpha = ft.life < 0.35 ? clamp(ft.life / 0.35, 0, 1) : 1;
            ctx.save();
            ctx.translate(ft.x, ft.y);
            ctx.rotate(-camAngle);
            ctx.translate(0, -progress * 34);
            ctx.globalAlpha = alpha;
            ctx.font = '900 22px Outfit, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.lineWidth = 5;
            ctx.strokeStyle = 'rgba(7, 18, 13, 0.92)';
            ctx.strokeText(ft.text, 0, 0);
            ctx.fillStyle = ft.color || '#fde68a';
            ctx.fillText(ft.text, 0, 0);
            ctx.restore();
        }

        ctx.restore();
    }

    // ========================================================================
    // BUCLE PRINCIPAL DE JUEGO
    // ========================================================================
    function startGameLoop() {
        stopGameLoop();
        resizeGameCanvas();
        lastFrameTime = performance.now();
        physicsAccumulator = 0;
        lastSyncSentAt = 0;
        rafId = requestAnimationFrame(gameLoop);
    }

    function stopGameLoop() {
        if (rafId !== null) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }
        dragState = null;
    }

    function broadcastGameState() {
        if (sessionKind !== 'ONLINE' || !isHost) return;
        const packet = {
            t: 'S',
            k: ++syncSeq,
            b: [round1(ball.x), round1(ball.y), round1(ball.vx), round1(ball.vy)],
            tk: tokens.map(t => [round1(t.x), round1(t.y), round1(t.vx), round1(t.vy)])
        };
        broadcastAll(packet, MAX_SYNC_BUFFER_BYTES);
    }

    function gameLoop(now) {
        if (gameState !== 'PLAYING') {
            rafId = null;
            return;
        }

        let dt = (now - lastFrameTime) / 1000;
        lastFrameTime = now;
        if (dt > 0.05) dt = 0.05;
        if (dt < 0.001) dt = 0.001;

        // Actualizar HUD de cuenta regresiva + pitidos últimos 5 segundos
        updateHUDTimerDisplay(now);
        if (phase === 'AIMING') {
            const remMs = Math.max(0, phaseEndsAt - now);
            const remSec = Math.ceil(remMs / 1000);
            if (remSec <= 5 && remSec >= 1 && remSec !== lastTickBeepSec) {
                lastTickBeepSec = remSec;
                if (window.ArcadeAudio) ArcadeAudio.tick();
            }
        }

        if (phase === 'PASS_ALIGN') {
            updatePassAlignmentAnimation(now);
        }

        if (isHost) {
            if (phase === 'AIMING' && now >= phaseEndsAt) {
                if (config.mode === 'TURN') {
                    if (window.ArcadeAudio) ArcadeAudio.alarm();
                    turnPassChain = 0;
                    roundPassState = null;
                    const nextTeam = currentTurnTeam === 'A' ? 'B' : 'A';
                    setupAimingPhase(nextTeam, false);
                } else {
                    fireAllSimultaneousShots();
                }
            } else if (phase === 'PASS_ALIGN' && now >= phaseEndsAt) {
                finishPassAlignment();
            } else if (phase === 'GOAL_CELEBRATION' && now >= phaseEndsAt) {
                finishGoalCelebration();
                if (gameState !== 'PLAYING') return;
            }

            if (phase === 'SIMULATING' || phase === 'GOAL_CELEBRATION') {
                physicsAccumulator += dt;
                let steps = 0;
                while (physicsAccumulator >= FIXED_DT && steps < 3) {
                    stepHostPhysics(FIXED_DT);
                    physicsAccumulator -= FIXED_DT;
                    steps++;
                    if (gameState !== 'PLAYING') return;
                }
                if (now - lastSyncSentAt >= SYNC_INTERVAL_MS) {
                    broadcastGameState();
                    lastSyncSentAt = now;
                }
            }
            if (pendingCrowdReaction && now >= pendingCrowdReaction.fireAt) {
                const info = pendingCrowdReaction;
                pendingCrowdReaction = null;
                if (phase === 'SIMULATING') {
                    triggerCrowdNearMissNow(info, now);
                }
            }
        } else {
            if (phase === 'SIMULATING' || phase === 'GOAL_CELEBRATION') {
                stepClientVisualSmoothing(dt);
            }
        }

        // Actualizar partículas y textos flotantes
        for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i];
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.vx *= 0.96;
            p.vy *= 0.96;
            p.life -= dt;
            if (p.life <= 0) particles.splice(i, 1);
        }
        for (let i = floatingTexts.length - 1; i >= 0; i--) {
            floatingTexts[i].life -= dt;
            if (floatingTexts[i].life <= 0) floatingTexts.splice(i, 1);
        }

        render(now);
        rafId = requestAnimationFrame(gameLoop);
    }

    // Estado inicial de previews
    renderTeamPreview('A');
    renderTeamPreview('B');
})();
