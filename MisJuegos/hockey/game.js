// ============================================================================
// HOCKEY DE AIRE ARCADE V3 - FÍSICAS SUB-STEP, PREDICCIÓN P2P Y ESTRUCTURAS
// ============================================================================

// --- CONSTANTES LÓGICAS (Mundo interno siempre es VERTICAL) ---
const LOGICAL_W = 800;
const LOGICAL_H = 1200;

const GOAL_X_MIN = 250;
const GOAL_X_MAX = 550;
const GOAL_POST_RADIUS = 6;

const PUCK_RADIUS = 30;
const MALLET_RADIUS = 45;
const OBSTACLE_RADIUS = 8; // lineWidth visual = 16px (coincidencia exacta)

// Físicas de alta precisión (sub-stepping anti-tunneling)
const FIXED_DT = 1 / 60;
const PHYSICS_SUBSTEPS = 6; // 360 Hz efectivos de colisión
const MAX_PUCK_SPEED = 2150;
const MAX_MALLET_SPEED = 3500;
const PUCK_DAMPING_60HZ = 0.992;
const WALL_RESTITUTION = 0.92;
const OBSTACLE_RESTITUTION = 0.90;
const MALLET_PUCK_RESTITUTION = 0.88;

// Red (anti-bufferbloat y sincronización compacta)
const SYNC_INTERVAL_MS = 16; // ~60 Hz cuando el canal está libre
const INPUT_INTERVAL_MS = 16; // ~60 Hz coalesced
const MAX_SYNC_BUFFER_BYTES = 8192;
const MAX_INPUT_BUFFER_BYTES = 4096;

// Grilla de accesibilidad (Flood-Fill para evitar spawn dentro de figuras cerradas)
const GRID_CELL = 20;
const GRID_COLS = LOGICAL_W / GRID_CELL; // 40
const GRID_ROWS = LOGICAL_H / GRID_CELL; // 60

// Elementos HTML
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d', { alpha: false });
if (window.ArcadeAudio) ArcadeAudio.bindUI();

// --- ESTADO GLOBAL ---
let myNick = (localStorage.getItem('hockey_nick') || '').trim();
let myId = null;
let isHost = false;
let peer = null;
let hostConn = null;
let clientConns = {}; // Solo Host

// Estado sincronizado
let myTeam = 'A';
let teamColors = { A: '#ff4757', B: '#3742fa' };
let myColor = teamColors.A;
let scores = { A: 0, B: 0 };
let players = {}; // id -> { nick, team, color, x, y, vx, vy, targetX, targetY, serverX, serverY, serverVx, serverVy, lastInputAt }
let puck = { x: LOGICAL_W / 2, y: LOGICAL_H / 2, vx: 0, vy: 0 };
let drawnPaths = []; // Array de polilíneas simplificadas [{x,y}, ...]
let obstacleSegments = []; // Segmentos compilados con AABB para colisión ultrarrápida
let playableGrid = null; // Uint8Array(GRID_COLS * GRID_ROWS): 1 = alcanzable y libre para disco

let gameState = 'LOBBY'; // LOBBY, PLAYING, GAMEOVER
let maxScore = 5;
let matchStartTime = 0;
let lastPuckTouch = null;
let matchStats = { durationStr: '00:00', playerStats: {}, timeline: [] };

// Control de loops, red y cámara
let rafId = null;
let lastFrameTime = 0;
let physicsAccumulator = 0;
let lastSyncSentAt = 0;
let syncSeq = 0;
let lastRecvSyncSeq = 0;

let inputDirty = false;
let lastInputSentAt = 0;
let lastLocalMoveAt = 0;
let activePointerId = null;

let lastBounceSfx = 0;

// Métricas cacheadas del canvas (se actualizan SOLO en resize, nunca cada frame)
let viewWidth = window.innerWidth;
let viewHeight = window.innerHeight;
let viewDpr = Math.min(window.devicePixelRatio || 1, 2);
let isLandscape = viewWidth > viewHeight;
let renderScale = 1;
let canvasRect = null;

// Offscreen cache de la cancha + obstáculos (O(1) por frame al dibujar)
const rinkCacheCanvas = document.createElement('canvas');
rinkCacheCanvas.width = LOGICAL_W;
rinkCacheCanvas.height = LOGICAL_H;
const rinkCacheCtx = rinkCacheCanvas.getContext('2d');
let rinkCacheDirty = true;

// Efectos visuales ligeros (sin shadowBlur costoso)
let spawnEffect = null; // { x, y, color, startTime }
let hitSparks = []; // [{ x, y, vx, vy, life, color }]
let goalBannerTimer = null;

// Postes de las porterías para rebotes limpios
const GOAL_POSTS = [
    { x: GOAL_X_MIN, y: 0 },
    { x: GOAL_X_MAX, y: 0 },
    { x: GOAL_X_MIN, y: LOGICAL_H },
    { x: GOAL_X_MAX, y: LOGICAL_H }
];

// ============================================================================
// UTILIDADES DE UI Y CANVAS
// ============================================================================
function showScreen(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.add('hidden'));
    document.getElementById(id).classList.remove('hidden');
    if (id === 'screen-game') {
        resizeGameCanvas();
    }
}

document.getElementById('input-nick').value = myNick;
document.getElementById('welcome-nick').innerText = myNick;

function confirmNickname() {
    const input = document.getElementById('input-nick');
    const errEl = document.getElementById('nick-error');
    const val = input.value.trim();
    if (!val) {
        errEl.classList.remove('hidden');
        input.focus();
        return;
    }
    errEl.classList.add('hidden');
    myNick = val;
    localStorage.setItem('hockey_nick', myNick);
    document.getElementById('welcome-nick').innerText = myNick;
    showScreen('screen-menu');
}

function openNicknameScreen() {
    const input = document.getElementById('input-nick');
    document.getElementById('nick-error').classList.add('hidden');
    input.value = myNick;
    showScreen('screen-nickname');
    setTimeout(() => input.focus(), 40);
}

document.getElementById('input-nick').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') confirmNickname();
});

function round1(n) {
    return Math.round(n * 10) / 10;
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

function resizeGameCanvas() {
    canvasRect = canvas.getBoundingClientRect();
    viewWidth = canvasRect.width || window.innerWidth;
    viewHeight = canvasRect.height || window.innerHeight;
    viewDpr = Math.min(window.devicePixelRatio || 1, 2);

    const targetW = Math.max(1, Math.floor(viewWidth * viewDpr));
    const targetH = Math.max(1, Math.floor(viewHeight * viewDpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
    }

    isLandscape = viewWidth > viewHeight;
    renderScale = isLandscape
        ? Math.min(viewWidth / LOGICAL_H, viewHeight / LOGICAL_W)
        : Math.min(viewWidth / LOGICAL_W, viewHeight / LOGICAL_H);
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
    }, 80);
});

function updateMaxScore(val) {
    const parsed = parseInt(val, 10);
    if (!Number.isNaN(parsed) && parsed >= 1) {
        maxScore = Math.min(20, parsed);
        document.getElementById('disp-max-score').innerText = maxScore;
        if (isHost) broadcastLobby();
    }
}

function showGoalBanner(scoringTeam) {
    const banner = document.getElementById('goal-banner');
    if (!banner) return;
    const color = scoringTeam === 'A' ? teamColors.A : teamColors.B;
    banner.innerText = `¡GOL EQUIPO ${scoringTeam}!`;
    banner.style.color = color;
    banner.classList.remove('hidden');
    // Reiniciar animación CSS
    banner.style.animation = 'none';
    void banner.offsetWidth;
    banner.style.animation = '';

    if (goalBannerTimer) clearTimeout(goalBannerTimer);
    goalBannerTimer = setTimeout(() => {
        banner.classList.add('hidden');
    }, 920);
}

function triggerSpawnEffect(x, y, sideTeam) {
    const color = sideTeam === 'A' ? teamColors.A : (sideTeam === 'B' ? teamColors.B : '#4ade80');
    spawnEffect = { x, y, color, startTime: performance.now() };
}

function spawnHitSparks(x, y, color, count) {
    const n = count || 6;
    for (let i = 0; i < n; i++) {
        if (hitSparks.length > 36) hitSparks.shift();
        const a = Math.random() * Math.PI * 2;
        const spd = 120 + Math.random() * 280;
        hitSparks.push({
            x,
            y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 1.0,
            color: color || '#ffffff'
        });
    }
}

// ============================================================================
// SELECCIÓN DE EQUIPO Y COLOR (LOBBY)
// ============================================================================
function setTeam(team) {
    myTeam = team;
    myColor = teamColors[team];
    document.getElementById('input-color').value = myColor;
    sendLobbyUpdate();
}

function setColor(color) {
    myColor = color;
    teamColors[myTeam] = color;
    sendLobbyUpdate();
}

function sendLobbyUpdate() {
    if (players[myId]) {
        players[myId].team = myTeam;
        players[myId].color = myColor;
    }
    if (isHost) {
        // Sincronizar color con todos los compañeros del mismo equipo
        for (let id in players) {
            if (players[id].team === myTeam) {
                players[id].color = myColor;
            }
        }
        broadcastLobby();
    } else if (hostConn) {
        safeSend(hostConn, { type: 'LOBBY_UPDATE', team: myTeam, color: myColor });
    }
}

// ============================================================================
// RED: INICIALIZACIÓN
// ============================================================================
function createRoom() {
    myNick = myNick || document.getElementById('input-nick').value.trim();
    if (!myNick) { openNicknameScreen(); return; }
    localStorage.setItem('hockey_nick', myNick);

    ArcadeP2P.createHost({
        game: 'HOCKEY',
        peer: peer,
        onPeerCreated: (p) => { peer = p; },
        onOpen: (code) => {
            isHost = true;
            myId = code;
            players = {};
            clientConns = {};
            document.getElementById('lobby-code').innerText = code;
            document.getElementById('host-controls').classList.remove('hidden');
            document.getElementById('wait-msg').classList.add('hidden');
            showScreen('screen-lobby');

            addPlayer(myId, myNick);
            sendLobbyUpdate();
        },
        onConnection: (conn) => {
            clientConns[conn.peer] = conn;
        },
        onData: (data, conn) => handleHostData(conn.peer, data),
        onClose: (conn) => {
            delete players[conn.peer];
            delete clientConns[conn.peer];
            broadcastLobby();
        },
        onError: (err, msg) => {
            alert('Error de red: ' + msg);
        }
    });
}

function joinRoom() {
    myNick = myNick || document.getElementById('input-nick').value.trim();
    if (!myNick) { openNicknameScreen(); return; }
    localStorage.setItem('hockey_nick', myNick);
    const code = document.getElementById('input-code').value.trim().toUpperCase();
    if (!code) return;

    ArcadeP2P.joinRoom(code, {
        game: 'HOCKEY',
        peer: peer,
        onPeerCreated: (p, c) => {
            peer = p;
            if (c) hostConn = c;
        },
        onOpen: (conn, id) => {
            myId = id;
            isHost = false;
            hostConn = conn;
            players = {};
            document.getElementById('lobby-code').innerText = code;
            document.getElementById('host-controls').classList.add('hidden');
            document.getElementById('wait-msg').classList.remove('hidden');
            showScreen('screen-lobby');

            safeSend(hostConn, { type: 'JOIN', nick: myNick, team: myTeam, color: myColor });
        },
        onData: handleClientData,
        onClose: () => {
            if (gameState !== 'LOBBY') {
                stopGameLoop();
                alert('Se perdió la conexión con el Host.');
                showScreen('screen-menu');
            }
        },
        onError: (err, msg) => alert('Error de conexión: ' + msg)
    });
}

// ============================================================================
// RED: HOST
// ============================================================================
function handleHostData(peerId, data) {
    if (!data) return;

    // Paquete compacto de input de alta frecuencia
    if (data.t === 'I' || data.type === 'INPUT') {
        const p = players[peerId];
        if (p) {
            p.targetX = Math.max(MALLET_RADIUS, Math.min(LOGICAL_W - MALLET_RADIUS, data.x));
            p.targetY = Math.max(MALLET_RADIUS, Math.min(LOGICAL_H - MALLET_RADIUS, data.y));
            p.lastInputAt = performance.now();
        }
        return;
    }

    if (data.type === 'JOIN') {
        addPlayer(peerId, data.nick || 'Jugador');
        players[peerId].team = data.team === 'B' ? 'B' : 'A';
        players[peerId].color = teamColors[players[peerId].team];
        broadcastLobby();
    } else if (data.type === 'LOBBY_UPDATE') {
        if (players[peerId]) {
            players[peerId].team = data.team === 'B' ? 'B' : 'A';
            if (data.color) {
                teamColors[players[peerId].team] = data.color;
            }
            for (let id in players) {
                if (players[id].team === players[peerId].team) {
                    players[id].color = teamColors[players[id].team];
                }
            }
            broadcastLobby();
        }
    }
}

function broadcastLobby() {
    const list = Object.keys(players).map(k => ({
        id: k,
        nick: players[k].nick,
        color: players[k].color,
        team: players[k].team
    }));
    updateLobbyUI(list);
    broadcastAll({ type: 'LOBBY_SYNC', list, teamColors, maxScore });
}

function broadcastGameState() {
    const pData = {};
    for (let id in players) {
        const p = players[id];
        pData[id] = [round1(p.x), round1(p.y), round1(p.vx), round1(p.vy)];
    }
    const packet = {
        t: 'S',
        k: ++syncSeq,
        p: [round1(puck.x), round1(puck.y), round1(puck.vx), round1(puck.vy)],
        pl: pData
    };
    broadcastAll(packet, MAX_SYNC_BUFFER_BYTES);
}

// ============================================================================
// RED: CLIENTE
// ============================================================================
function handleClientData(data) {
    if (!data) return;

    // Paquete compacto SYNC de alta frecuencia
    if (data.t === 'S') {
        if (data.k <= lastRecvSyncSeq) return;
        lastRecvSyncSeq = data.k;

        // Reconciliación suave del disco (con snap automático si hubo teletransporte/spawn)
        const [hx, hy, hvx, hvy] = data.p;
        const pDist = Math.hypot(hx - puck.x, hy - puck.y);
        if (pDist > 200) {
            puck.x = hx;
            puck.y = hy;
        } else {
            // Mezcla rápida hacia la posición autoritativa del host + velocidad autoritativa
            puck.x += (hx - puck.x) * 0.55;
            puck.y += (hy - puck.y) * 0.55;
        }
        puck.vx = hvx;
        puck.vy = hvy;

        // Actualizar jugadores
        const now = performance.now();
        for (let id in data.pl) {
            const p = players[id];
            if (!p) continue;
            const [sx, sy, svx, svy] = data.pl[id];
            p.serverX = sx;
            p.serverY = sy;
            p.serverVx = svx;
            p.serverVy = svy;

            if (id === myId) {
                // Predicción local del propio jugador:
                // Solo corregimos si el desvío es grande (ej. choque con otro jugador)
                // o suavemente cuando el dedo está quieto.
                const err = Math.hypot(sx - p.x, sy - p.y);
                const idleMs = now - lastLocalMoveAt;
                if (err > 190) {
                    p.x += (sx - p.x) * 0.5;
                    p.y += (sy - p.y) * 0.5;
                } else if (idleMs > 130 && err > 3) {
                    p.x += (sx - p.x) * 0.25;
                    p.y += (sy - p.y) * 0.25;
                    p.targetX = p.x;
                    p.targetY = p.y;
                }
            }
        }
        return;
    }

    if (data.type === 'LOBBY_SYNC') {
        if (data.teamColors) teamColors = data.teamColors;
        if (data.maxScore) {
            maxScore = data.maxScore;
            document.getElementById('disp-max-score').innerText = maxScore;
        }

        const activeIds = new Set();
        data.list.forEach(p => {
            activeIds.add(p.id);
            if (!players[p.id]) {
                addPlayer(p.id, p.nick);
            }
            players[p.id].nick = p.nick;
            players[p.id].color = p.color;
            players[p.id].team = p.team;
            if (p.id === myId) {
                myTeam = p.team;
                myColor = p.color;
            }
        });
        for (let id in players) {
            if (!activeIds.has(id)) delete players[id];
        }

        myColor = teamColors[myTeam];
        document.getElementById('input-color').value = myColor;
        updateLobbyUI(data.list);
    } else if (data.type === 'START') {
        if (window.ArcadeAudio) ArcadeAudio.transition();
        gameState = 'PLAYING';
        scores = { A: 0, B: 0 };
        lastRecvSyncSeq = 0;
        hitSparks = [];
        document.getElementById('score-a').innerText = '0';
        document.getElementById('score-b').innerText = '0';

        if (data.teamColors) teamColors = data.teamColors;
        drawnPaths = Array.isArray(data.drawnPaths) ? data.drawnPaths : [];
        compileObstacles(drawnPaths);
        rinkCacheDirty = true;

        if (data.puck) {
            puck.x = data.puck.x;
            puck.y = data.puck.y;
            puck.vx = 0;
            puck.vy = 0;
            triggerSpawnEffect(puck.x, puck.y, null);
        }
        if (data.players) {
            for (let id in data.players) {
                if (!players[id]) addPlayer(id, 'Jugador');
                const sp = data.players[id];
                players[id].x = sp.x;
                players[id].y = sp.y;
                players[id].vx = 0;
                players[id].vy = 0;
                players[id].targetX = sp.x;
                players[id].targetY = sp.y;
                players[id].serverX = sp.x;
                players[id].serverY = sp.y;
                players[id].serverVx = 0;
                players[id].serverVy = 0;
            }
        }

        showScreen('screen-game');
        document.getElementById('score-display').classList.remove('hidden');
        startGameLoop();
    } else if (data.type === 'GOAL') {
        scores = data.scores;
        document.getElementById('score-a').innerText = scores.A;
        document.getElementById('score-b').innerText = scores.B;
        if (window.ArcadeAudio) ArcadeAudio.goal();
        showGoalBanner(data.scoringTeam);

        if (data.spawn) {
            puck.x = data.spawn.x;
            puck.y = data.spawn.y;
            puck.vx = 0;
            puck.vy = 0;
            triggerSpawnEffect(puck.x, puck.y, data.concededTeam);
        }
    } else if (data.type === 'SFX') {
        if (window.ArcadeAudio && typeof ArcadeAudio[data.sfx] === 'function') {
            ArcadeAudio[data.sfx]();
        }
    } else if (data.type === 'GAME_OVER') {
        gameState = 'GAMEOVER';
        stopGameLoop();
        showGameOverScreen(data.winner, data.stats);
    } else if (data.type === 'RETURN_LOBBY') {
        resetMatchState();
        showScreen('screen-lobby');
    }
}

function shadeColor(color, percent) {
    let R = parseInt(color.substring(1, 3), 16);
    let G = parseInt(color.substring(3, 5), 16);
    let B = parseInt(color.substring(5, 7), 16);

    R = Math.max(0, Math.min(255, parseInt(R * (100 + percent) / 100, 10)));
    G = Math.max(0, Math.min(255, parseInt(G * (100 + percent) / 100, 10)));
    B = Math.max(0, Math.min(255, parseInt(B * (100 + percent) / 100, 10)));

    const RR = R.toString(16).padStart(2, '0');
    const GG = G.toString(16).padStart(2, '0');
    const BB = B.toString(16).padStart(2, '0');
    return '#' + RR + GG + BB;
}

function updateLobbyUI(list) {
    document.getElementById('btn-team-a').style.background = teamColors.A;
    document.getElementById('btn-team-a').style.boxShadow = `0 4px 0 ${shadeColor(teamColors.A, -20)}`;
    document.getElementById('title-team-a').style.color = teamColors.A;
    document.getElementById('score-a').style.color = teamColors.A;

    document.getElementById('btn-team-b').style.background = teamColors.B;
    document.getElementById('btn-team-b').style.boxShadow = `0 4px 0 ${shadeColor(teamColors.B, -20)}`;
    document.getElementById('title-team-b').style.color = teamColors.B;
    document.getElementById('score-b').style.color = teamColors.B;

    const listA = document.getElementById('list-team-a');
    const listB = document.getElementById('list-team-b');

    listA.innerHTML = list.filter(p => p.team === 'A')
        .map(p => `<div class="player-item" style="border-left: 5px solid ${p.color || '#fff'}; margin-bottom: 5px;">${p.nick}</div>`).join('');

    listB.innerHTML = list.filter(p => p.team === 'B')
        .map(p => `<div class="player-item" style="border-left: 5px solid ${p.color || '#fff'}; margin-bottom: 5px;">${p.nick}</div>`).join('');
}

// ============================================================================
// GEOMETRÍA DE ESTRUCTURAS, SIMPLIFICACIÓN Y DETECCIÓN DE ZONA SEGURA (BFS)
// ============================================================================
function closestPointOnSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-8) return { x: x1, y: y1 };
    let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    return { x: x1 + t * dx, y: y1 + t * dy };
}

function distToSegmentSq(px, py, seg) {
    const dx = seg.x2 - seg.x1;
    const dy = seg.y2 - seg.y1;
    const lenSq = seg.lenSq;
    if (lenSq < 1e-8) {
        const rx = px - seg.x1;
        const ry = py - seg.y1;
        return rx * rx + ry * ry;
    }
    let t = ((px - seg.x1) * dx + (py - seg.y1) * dy) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const qx = seg.x1 + t * dx;
    const qy = seg.y1 + t * dy;
    const rx = px - qx;
    const ry = py - qy;
    return rx * rx + ry * ry;
}

function minDistanceToObstacles(px, py) {
    let minSq = Infinity;
    for (let i = 0; i < obstacleSegments.length; i++) {
        const dSq = distToSegmentSq(px, py, obstacleSegments[i]);
        if (dSq < minSq) minSq = dSq;
    }
    return minSq === Infinity ? Infinity : Math.sqrt(minSq);
}

// Ramer-Douglas-Peucker para limpiar trazos y optimizar colisiones
function simplifyPath(points, epsilon) {
    if (!points || points.length <= 2) return points ? points.slice() : [];

    let maxDistSq = 0;
    let index = 0;
    const first = points[0];
    const last = points[points.length - 1];
    const dx = last.x - first.x;
    const dy = last.y - first.y;
    const lenSq = dx * dx + dy * dy;

    for (let i = 1; i < points.length - 1; i++) {
        let dSq;
        if (lenSq < 1e-8) {
            const rx = points[i].x - first.x;
            const ry = points[i].y - first.y;
            dSq = rx * rx + ry * ry;
        } else {
            let t = ((points[i].x - first.x) * dx + (points[i].y - first.y) * dy) / lenSq;
            t = Math.max(0, Math.min(1, t));
            const rx = points[i].x - (first.x + t * dx);
            const ry = points[i].y - (first.y + t * dy);
            dSq = rx * rx + ry * ry;
        }
        if (dSq > maxDistSq) {
            maxDistSq = dSq;
            index = i;
        }
    }

    if (maxDistSq > epsilon * epsilon) {
        const left = simplifyPath(points.slice(0, index + 1), epsilon);
        const right = simplifyPath(points.slice(index), epsilon);
        return left.slice(0, -1).concat(right);
    }
    return [first, last];
}

function compileObstacles(paths) {
    obstacleSegments = [];
    if (!Array.isArray(paths)) {
        buildPlayableGrid();
        return;
    }

    for (let p = 0; p < paths.length; p++) {
        const path = paths[p];
        if (!Array.isArray(path) || path.length < 2) continue;

        for (let i = 0; i < path.length - 1; i++) {
            const p1 = path[i];
            const p2 = path[i + 1];
            const dx = p2.x - p1.x;
            const dy = p2.y - p1.y;
            const lenSq = dx * dx + dy * dy;
            if (lenSq < 4) continue; // Ignorar micro-segmentos degenerados

            obstacleSegments.push({
                x1: p1.x,
                y1: p1.y,
                x2: p2.x,
                y2: p2.y,
                lenSq: lenSq,
                minX: Math.min(p1.x, p2.x) - OBSTACLE_RADIUS,
                maxX: Math.max(p1.x, p2.x) + OBSTACLE_RADIUS,
                minY: Math.min(p1.y, p2.y) - OBSTACLE_RADIUS,
                maxY: Math.max(p1.y, p2.y) + OBSTACLE_RADIUS
            });
        }
    }

    buildPlayableGrid();
}

// Construye mapa de celdas transitables y ejecuta Flood-Fill desde las zonas de portería
// Así detectamos qué zonas están encerradas dentro de figuras dibujadas (cajas, círculos, etc.)
function buildPlayableGrid() {
    const total = GRID_COLS * GRID_ROWS;
    const clear = new Uint8Array(total);
    const reachable = new Uint8Array(total);

    const minWallMargin = PUCK_RADIUS + 8;
    const minObsClearance = PUCK_RADIUS + OBSTACLE_RADIUS + 6; // 44px

    for (let gy = 0; gy < GRID_ROWS; gy++) {
        const cy = gy * GRID_CELL + GRID_CELL * 0.5;
        if (cy < minWallMargin || cy > LOGICAL_H - minWallMargin) continue;

        for (let gx = 0; gx < GRID_COLS; gx++) {
            const cx = gx * GRID_CELL + GRID_CELL * 0.5;
            if (cx < minWallMargin || cx > LOGICAL_W - minWallMargin) continue;

            if (minDistanceToObstacles(cx, cy) >= minObsClearance) {
                clear[gy * GRID_COLS + gx] = 1;
            }
        }
    }

    // Semillas de Flood-Fill frente a las dos porterías (área jugable abierta)
    const queue = [];
    const seedCells = [
        [20, 4], [18, 4], [22, 4], [20, 6],   // Frente a portería A (arriba)
        [20, 55], [18, 55], [22, 55], [20, 53] // Frente a portería B (abajo)
    ];

    for (let i = 0; i < seedCells.length; i++) {
        const sx = seedCells[i][0];
        const sy = seedCells[i][1];
        const idx = sy * GRID_COLS + sx;
        if (clear[idx] && !reachable[idx]) {
            reachable[idx] = 1;
            queue.push(idx);
        }
    }

    // Si las semillas estándar estaban bloqueadas, buscar la componente conexa más grande
    if (queue.length === 0) {
        const visited = new Uint8Array(total);
        let bestComponent = [];
        const dirs = [-1, 1, -GRID_COLS, GRID_COLS];

        for (let start = 0; start < total; start++) {
            if (!clear[start] || visited[start]) continue;
            const comp = [start];
            visited[start] = 1;
            let head = 0;
            while (head < comp.length) {
                const curr = comp[head++];
                const cx = curr % GRID_COLS;
                for (let d = 0; d < 4; d++) {
                    if (d === 0 && cx === 0) continue;
                    if (d === 1 && cx === GRID_COLS - 1) continue;
                    const next = curr + dirs[d];
                    if (next >= 0 && next < total && clear[next] && !visited[next]) {
                        visited[next] = 1;
                        comp.push(next);
                    }
                }
            }
            if (comp.length > bestComponent.length) {
                bestComponent = comp;
            }
        }
        for (let i = 0; i < bestComponent.length; i++) {
            reachable[bestComponent[i]] = 1;
        }
        playableGrid = reachable;
        return;
    }

    // BFS estándar (4-vecinos)
    let head = 0;
    while (head < queue.length) {
        const curr = queue[head++];
        const gx = curr % GRID_COLS;
        const gy = (curr / GRID_COLS) | 0;

        if (gx > 0) {
            const n = curr - 1;
            if (clear[n] && !reachable[n]) { reachable[n] = 1; queue.push(n); }
        }
        if (gx < GRID_COLS - 1) {
            const n = curr + 1;
            if (clear[n] && !reachable[n]) { reachable[n] = 1; queue.push(n); }
        }
        if (gy > 0) {
            const n = curr - GRID_COLS;
            if (clear[n] && !reachable[n]) { reachable[n] = 1; queue.push(n); }
        }
        if (gy < GRID_ROWS - 1) {
            const n = curr + GRID_COLS;
            if (clear[n] && !reachable[n]) { reachable[n] = 1; queue.push(n); }
        }
    }

    playableGrid = reachable;
}

function isPointInReachableCell(x, y) {
    if (!playableGrid) return true;
    const gx = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(x / GRID_CELL)));
    const gy = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(y / GRID_CELL)));
    return playableGrid[gy * GRID_COLS + gx] === 1;
}

/**
 * Encuentra una posición de aparición 100% segura para el disco o un jugador:
 * - Respeta el lado del equipo al que le metieron gol ('A' arriba, 'B' abajo, 'CENTER' centro)
 * - Verifica holgura geométrica real contra todos los segmentos dibujados
 * - Usa el Flood-Fill para JAMÁS aparecer encerrado dentro de una estructura cerrada
 * - Evita aparecer encima de fichas de jugadores
 */
function findSafeSpawn(side, entityRadius, avoidEntities, customAnchor) {
    let anchorX = customAnchor ? customAnchor.x : LOGICAL_W / 2;
    let anchorY = customAnchor ? customAnchor.y : LOGICAL_H / 2;
    let minY = entityRadius + 30;
    let maxY = LOGICAL_H - entityRadius - 30;

    if (side === 'A') {
        // Lado del Equipo A (mitad superior: 0..600)
        if (!customAnchor) anchorY = 360;
        minY = 125;
        maxY = LOGICAL_H / 2 - 40; // 560
    } else if (side === 'B') {
        // Lado del Equipo B (mitad inferior: 600..1200)
        if (!customAnchor) anchorY = 840;
        minY = LOGICAL_H / 2 + 40; // 640
        maxY = LOGICAL_H - 125;
    }

    const avoid = avoidEntities || [];
    const obsMargin = entityRadius + OBSTACLE_RADIUS + 8;
    const wallMargin = entityRadius + 10;

    function isClearOfAvoid(x, y, extraPad) {
        const pad = extraPad || 16;
        for (let i = 0; i < avoid.length; i++) {
            const e = avoid[i];
            const minD = entityRadius + (e.r || MALLET_RADIUS) + pad;
            if (Math.hypot(x - e.x, y - e.y) < minD) return false;
        }
        return true;
    }

    function minAvoidDist(x, y) {
        if (avoid.length === 0) return Infinity;
        let best = Infinity;
        for (let i = 0; i < avoid.length; i++) {
            const d = Math.hypot(x - avoid[i].x, y - avoid[i].y);
            if (d < best) best = d;
        }
        return best;
    }

    // 1. Probar directamente el punto ideal (anchor)
    if (
        anchorX >= wallMargin && anchorX <= LOGICAL_W - wallMargin &&
        anchorY >= wallMargin && anchorY <= LOGICAL_H - wallMargin &&
        isPointInReachableCell(anchorX, anchorY) &&
        minDistanceToObstacles(anchorX, anchorY) >= obsMargin &&
        isClearOfAvoid(anchorX, anchorY, 16)
    ) {
        return { x: anchorX, y: anchorY };
    }

    // 2. Buscar en toda la grilla alcanzable:
    //    - pass1: en la mitad objetivo, libre de obstáculos y libre de jugadores (más cercano al anchor)
    //    - pass2: en la mitad objetivo, libre de obstáculos (aunque cerca de jugadores, prioriza lejanía)
    //    - pass3: en toda la cancha alcanzable, libre de obstáculos y jugadores
    //    - pass4: en toda la cancha alcanzable, libre de obstáculos
    let bestP1 = null, bestP1Dist = Infinity;
    let bestP2 = null, bestP2Score = Infinity;
    let bestP3 = null, bestP3Dist = Infinity;
    let bestP4 = null, bestP4Dist = Infinity;

    const strictObs = entityRadius + OBSTACLE_RADIUS + 5;

    for (let gy = 0; gy < GRID_ROWS; gy++) {
        const cy = gy * GRID_CELL + GRID_CELL * 0.5;
        if (cy < wallMargin || cy > LOGICAL_H - wallMargin) continue;

        for (let gx = 0; gx < GRID_COLS; gx++) {
            if (playableGrid && !playableGrid[gy * GRID_COLS + gx]) continue;
            const cx = gx * GRID_CELL + GRID_CELL * 0.5;
            if (cx < wallMargin || cx > LOGICAL_W - wallMargin) continue;

            if (minDistanceToObstacles(cx, cy) < strictObs) continue;

            const dAnchor = Math.hypot(cx - anchorX, cy - anchorY);
            const inHalf = (cy >= minY && cy <= maxY);
            const clearPlayers = isClearOfAvoid(cx, cy, 12);

            if (inHalf) {
                if (clearPlayers) {
                    if (dAnchor < bestP1Dist) {
                        bestP1Dist = dAnchor;
                        bestP1 = { x: cx, y: cy };
                    }
                } else {
                    const pDist = minAvoidDist(cx, cy);
                    // Penalizar superposición con jugadores
                    const score = dAnchor - pDist * 1.5;
                    if (score < bestP2Score) {
                        bestP2Score = score;
                        bestP2 = { x: cx, y: cy };
                    }
                }
            } else {
                if (clearPlayers) {
                    if (dAnchor < bestP3Dist) {
                        bestP3Dist = dAnchor;
                        bestP3 = { x: cx, y: cy };
                    }
                } else if (dAnchor < bestP4Dist) {
                    bestP4Dist = dAnchor;
                    bestP4 = { x: cx, y: cy };
                }
            }
        }
    }

    if (bestP1) return bestP1;
    if (bestP2) return bestP2;
    if (bestP3) return bestP3;
    if (bestP4) return bestP4;

    // 3. Fallback extremo (si toda la cancha estuviera rayada): punto con mayor distancia a obstáculos en su mitad
    let fallback = { x: anchorX, y: anchorY };
    let maxObsDist = -1;
    for (let y = minY; y <= maxY; y += 20) {
        for (let x = wallMargin; x <= LOGICAL_W - wallMargin; x += 20) {
            const d = minDistanceToObstacles(x, y);
            if (d > maxObsDist) {
                maxObsDist = d;
                fallback = { x, y };
            }
        }
    }
    return fallback;
}

// ============================================================================
// MOTOR DE FÍSICAS ANALÍTICO SUB-STEPPED (Host autoritativo + colisión local Cliente)
// ============================================================================
function resolveCircleObstacles(ent, radius, bounce, onBounce) {
    const minDist = radius + OBSTACLE_RADIUS;
    const minDistSq = minDist * minDist;
    const segCount = obstacleSegments.length;
    if (segCount === 0) return false;

    let hitAny = false;

    // 3 iteraciones resolviendo siempre la penetración más profunda primero
    // Esto elimina atascos en esquinas agudas y elimina "ghost collisions" entre segmentos
    for (let iter = 0; iter < 3; iter++) {
        let deepestSeg = null;
        let deepestDistSq = minDistSq;
        let deepestQx = 0;
        let deepestQy = 0;

        for (let i = 0; i < segCount; i++) {
            const s = obstacleSegments[i];
            if (
                ent.x + radius < s.minX || ent.x - radius > s.maxX ||
                ent.y + radius < s.minY || ent.y - radius > s.maxY
            ) {
                continue;
            }
            const dx = s.x2 - s.x1;
            const dy = s.y2 - s.y1;
            let t = ((ent.x - s.x1) * dx + (ent.y - s.y1) * dy) / s.lenSq;
            if (t < 0) t = 0;
            else if (t > 1) t = 1;
            const qx = s.x1 + t * dx;
            const qy = s.y1 + t * dy;
            const rx = ent.x - qx;
            const ry = ent.y - qy;
            const dSq = rx * rx + ry * ry;

            if (dSq < deepestDistSq) {
                deepestDistSq = dSq;
                deepestSeg = s;
                deepestQx = qx;
                deepestQy = qy;
            }
        }

        if (!deepestSeg) break;

        hitAny = true;
        let nx, ny;
        if (deepestDistSq > 1e-8) {
            const dist = Math.sqrt(deepestDistSq);
            nx = (ent.x - deepestQx) / dist;
            ny = (ent.y - deepestQy) / dist;
        } else {
            // Normal perpendicular al segmento si está exactamente en el eje
            const len = Math.sqrt(deepestSeg.lenSq);
            nx = -(deepestSeg.y2 - deepestSeg.y1) / len;
            ny = (deepestSeg.x2 - deepestSeg.x1) / len;
        }

        // Separar exactamente fuera de la cápsula
        ent.x = deepestQx + nx * minDist;
        ent.y = deepestQy + ny * minDist;

        const vn = ent.vx * nx + ent.vy * ny;
        if (vn < 0) {
            if (bounce) {
                ent.vx -= (1 + OBSTACLE_RESTITUTION) * vn * nx;
                ent.vy -= (1 + OBSTACLE_RESTITUTION) * vn * ny;
                if (onBounce) onBounce(deepestQx, deepestQy, -vn);
            } else {
                // Deslizamiento suave para fichas de jugadores
                ent.vx -= vn * nx;
                ent.vy -= vn * ny;
            }
        }
    }

    return hitAny;
}

function clampMalletToWalls(m) {
    if (m.x < MALLET_RADIUS) { m.x = MALLET_RADIUS; if (m.vx < 0) m.vx = 0; }
    else if (m.x > LOGICAL_W - MALLET_RADIUS) { m.x = LOGICAL_W - MALLET_RADIUS; if (m.vx > 0) m.vx = 0; }

    if (m.y < MALLET_RADIUS) { m.y = MALLET_RADIUS; if (m.vy < 0) m.vy = 0; }
    else if (m.y > LOGICAL_H - MALLET_RADIUS) { m.y = LOGICAL_H - MALLET_RADIUS; if (m.vy > 0) m.vy = 0; }
}

function resolvePuckWallsAndPosts(onBounce) {
    // Paredes laterales
    if (puck.x < PUCK_RADIUS) {
        puck.x = PUCK_RADIUS;
        if (puck.vx < 0) {
            const impact = -puck.vx;
            puck.vx = -puck.vx * WALL_RESTITUTION;
            if (onBounce) onBounce(0, puck.y, impact);
        }
    } else if (puck.x > LOGICAL_W - PUCK_RADIUS) {
        puck.x = LOGICAL_W - PUCK_RADIUS;
        if (puck.vx > 0) {
            const impact = puck.vx;
            puck.vx = -puck.vx * WALL_RESTITUTION;
            if (onBounce) onBounce(LOGICAL_W, puck.y, impact);
        }
    }

    const inGoalX = puck.x > GOAL_X_MIN + 2 && puck.x < GOAL_X_MAX - 2;

    // Pared superior (Equipo A defiende)
    if (!inGoalX && puck.y < PUCK_RADIUS) {
        puck.y = PUCK_RADIUS;
        if (puck.vy < 0) {
            const impact = -puck.vy;
            puck.vy = -puck.vy * WALL_RESTITUTION;
            if (onBounce) onBounce(puck.x, 0, impact);
        }
    }

    // Pared inferior (Equipo B defiende)
    if (!inGoalX && puck.y > LOGICAL_H - PUCK_RADIUS) {
        puck.y = LOGICAL_H - PUCK_RADIUS;
        if (puck.vy > 0) {
            const impact = puck.vy;
            puck.vy = -puck.vy * WALL_RESTITUTION;
            if (onBounce) onBounce(puck.x, LOGICAL_H, impact);
        }
    }

    // 4 Postes de portería (evitan atascos en las esquinas de la portería)
    const postMinDist = PUCK_RADIUS + GOAL_POST_RADIUS;
    const postMinDistSq = postMinDist * postMinDist;
    for (let i = 0; i < GOAL_POSTS.length; i++) {
        const post = GOAL_POSTS[i];
        const dx = puck.x - post.x;
        const dy = puck.y - post.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < postMinDistSq && dSq > 1e-8) {
            const dist = Math.sqrt(dSq);
            const nx = dx / dist;
            const ny = dy / dist;
            puck.x = post.x + nx * postMinDist;
            puck.y = post.y + ny * postMinDist;
            const vn = puck.vx * nx + puck.vy * ny;
            if (vn < 0) {
                puck.vx -= (1 + WALL_RESTITUTION) * vn * nx;
                puck.vy -= (1 + WALL_RESTITUTION) * vn * ny;
                if (onBounce) onBounce(post.x, post.y, -vn);
            }
        }
    }
}

function playBounceSfx(impactSpeed, sparkX, sparkY, sparkColor) {
    if (impactSpeed < 90) return;
    if (sparkX !== undefined) {
        spawnHitSparks(sparkX, sparkY, sparkColor, impactSpeed > 700 ? 7 : 4);
    }
    const now = performance.now();
    if (now - lastBounceSfx > 55) {
        lastBounceSfx = now;
        if (window.ArcadeAudio) ArcadeAudio.bounce();
        if (isHost) {
            broadcastAll({ type: 'SFX', sfx: 'bounce' }, MAX_SYNC_BUFFER_BYTES);
        }
    }
}

function stepHostPhysics(dt) {
    const subDt = dt / PHYSICS_SUBSTEPS;
    const maxMalletStep = MAX_MALLET_SPEED * subDt;
    const dampPerSub = Math.pow(PUCK_DAMPING_60HZ, subDt * 60);
    const playerIds = Object.keys(players);
    const malletPuckDist = PUCK_RADIUS + MALLET_RADIUS;
    const malletMalletDist = MALLET_RADIUS * 2;

    for (let step = 0; step < PHYSICS_SUBSTEPS; step++) {
        const remainingSteps = PHYSICS_SUBSTEPS - step;

        // 1. Mover cada jugador suavemente hacia su dedo (alcanza el objetivo EN EL MISMO FRAME)
        for (let i = 0; i < playerIds.length; i++) {
            const p = players[playerIds[i]];
            const prevX = p.x;
            const prevY = p.y;

            if (p.targetX !== undefined && p.targetY !== undefined) {
                let stepX = (p.targetX - p.x) / remainingSteps;
                let stepY = (p.targetY - p.y) / remainingSteps;
                const stepLen = Math.hypot(stepX, stepY);
                if (stepLen > maxMalletStep) {
                    const scale = maxMalletStep / stepLen;
                    stepX *= scale;
                    stepY *= scale;
                }
                p.x += stepX;
                p.y += stepY;
            }

            clampMalletToWalls(p);
            resolveCircleObstacles(p, MALLET_RADIUS, false);
            clampMalletToWalls(p);

            const actualVx = (p.x - prevX) / subDt;
            const actualVy = (p.y - prevY) / subDt;
            // Filtro leve para transferir impulso consistente sin vibración
            p.vx = p.vx * 0.2 + actualVx * 0.8;
            p.vy = p.vy * 0.2 + actualVy * 0.8;
        }

        // 2. Separación entre jugadores (2v2 / múltiples jugadores)
        for (let i = 0; i < playerIds.length; i++) {
            for (let j = i + 1; j < playerIds.length; j++) {
                const a = players[playerIds[i]];
                const b = players[playerIds[j]];
                const dx = b.x - a.x;
                const dy = b.y - a.y;
                const dSq = dx * dx + dy * dy;
                if (dSq < malletMalletDist * malletMalletDist && dSq > 1e-6) {
                    const dist = Math.sqrt(dSq);
                    const overlap = (malletMalletDist - dist) * 0.5;
                    const nx = dx / dist;
                    const ny = dy / dist;
                    a.x -= nx * overlap;
                    a.y -= ny * overlap;
                    b.x += nx * overlap;
                    b.y += ny * overlap;
                    clampMalletToWalls(a);
                    clampMalletToWalls(b);
                    resolveCircleObstacles(a, MALLET_RADIUS, false);
                    resolveCircleObstacles(b, MALLET_RADIUS, false);
                }
            }
        }

        // 3. Avanzar disco
        puck.x += puck.vx * subDt;
        puck.y += puck.vy * subDt;
        puck.vx *= dampPerSub;
        puck.vy *= dampPerSub;
        if (Math.abs(puck.vx) < 2 && Math.abs(puck.vy) < 2) {
            puck.vx = 0;
            puck.vy = 0;
        }

        // 4. Colisión Disco vs Jugadores
        for (let i = 0; i < playerIds.length; i++) {
            const id = playerIds[i];
            const m = players[id];
            const dx = puck.x - m.x;
            const dy = puck.y - m.y;
            const dSq = dx * dx + dy * dy;

            if (dSq < malletPuckDist * malletPuckDist) {
                let nx, ny;
                if (dSq > 1e-6) {
                    const dist = Math.sqrt(dSq);
                    nx = dx / dist;
                    ny = dy / dist;
                } else {
                    nx = 0;
                    ny = m.team === 'A' ? 1 : -1;
                }

                // Separación posicional inmediata
                puck.x = m.x + nx * malletPuckDist;
                puck.y = m.y + ny * malletPuckDist;

                const rvx = puck.vx - m.vx;
                const rvy = puck.vy - m.vy;
                const vn = rvx * nx + rvy * ny;

                if (vn < 0) {
                    const impulse = -(1 + MALLET_PUCK_RESTITUTION) * vn;
                    puck.vx += impulse * nx;
                    puck.vy += impulse * ny;

                    // Pequeña transferencia tangencial para controlar ángulos y efectos
                    const tx = -ny;
                    const ty = nx;
                    const mVt = m.vx * tx + m.vy * ty;
                    puck.vx += mVt * 0.12 * tx;
                    puck.vy += mVt * 0.12 * ty;

                    lastPuckTouch = id;
                    playBounceSfx(-vn, m.x + nx * MALLET_RADIUS, m.y + ny * MALLET_RADIUS, m.color);
                } else {
                    lastPuckTouch = id;
                }
            }
        }

        // 5. Colisión Disco vs Estructuras dibujadas y Paredes
        resolveCircleObstacles(puck, PUCK_RADIUS, true, (hx, hy, imp) => {
            playBounceSfx(imp, hx, hy, '#eab308');
        });
        resolvePuckWallsAndPosts((hx, hy, imp) => {
            playBounceSfx(imp, hx, hy, '#4ade80');
        });

        // 6. Anti-aplastamiento (pinch): si el disco quedó prensado entre una ficha y un muro/obstáculo
        for (let i = 0; i < playerIds.length; i++) {
            const m = players[playerIds[i]];
            const dx = puck.x - m.x;
            const dy = puck.y - m.y;
            const dSq = dx * dx + dy * dy;
            if (dSq < (malletPuckDist - 0.5) * (malletPuckDist - 0.5) && dSq > 1e-6) {
                const dist = Math.sqrt(dSq);
                const nx = dx / dist;
                const ny = dy / dist;
                // Empujar la ficha hacia atrás para liberar el disco sin atravesar muros
                m.x = puck.x - nx * malletPuckDist;
                m.y = puck.y - ny * malletPuckDist;
                clampMalletToWalls(m);
                resolveCircleObstacles(m, MALLET_RADIUS, false);

                // Si el disco está casi detenido en el apretón, darle salida tangencial limpia
                const pSpd = Math.hypot(puck.vx, puck.vy);
                if (pSpd < 160) {
                    const sign = ((puck.x - LOGICAL_W / 2) * ny - (puck.y - LOGICAL_H / 2) * nx) >= 0 ? 1 : -1;
                    puck.vx += -ny * sign * 220;
                    puck.vy += nx * sign * 220;
                }
            }
        }

        // 7. Limitar velocidad máxima del disco
        const speed = Math.hypot(puck.vx, puck.vy);
        if (speed > MAX_PUCK_SPEED) {
            const s = MAX_PUCK_SPEED / speed;
            puck.vx *= s;
            puck.vy *= s;
        }

        // 8. Detección de Goles (al entrar en la portería)
        if (puck.y < -PUCK_RADIUS * 0.55) {
            // Entró en portería A (arriba) -> Gol del Equipo B, saca Equipo A
            handleGoal('B');
            return;
        }
        if (puck.y > LOGICAL_H + PUCK_RADIUS * 0.55) {
            // Entró en portería B (abajo) -> Gol del Equipo A, saca Equipo B
            handleGoal('A');
            return;
        }

        // Seguridad extrema por si saliera del mapa
        if (puck.x < -150 || puck.x > LOGICAL_W + 150 || puck.y < -200 || puck.y > LOGICAL_H + 200) {
            resetPuck('CENTER');
            return;
        }
    }
}

// Simulación ligera del Cliente (predicción local 0ms de tu ficha + interpolación fluida)
function stepClientPrediction(dt) {
    const subDt = dt / 3;
    const maxMalletStep = MAX_MALLET_SPEED * subDt;
    const dampPerSub = Math.pow(PUCK_DAMPING_60HZ, subDt * 60);

    // 1. Predicción instantánea de la propia ficha del cliente con colisión real contra muros y obstáculos
    const me = players[myId];
    if (me && me.targetX !== undefined && me.targetY !== undefined) {
        for (let step = 0; step < 3; step++) {
            const rem = 3 - step;
            const prevX = me.x;
            const prevY = me.y;
            let stepX = (me.targetX - me.x) / rem;
            let stepY = (me.targetY - me.y) / rem;
            const len = Math.hypot(stepX, stepY);
            if (len > maxMalletStep) {
                const s = maxMalletStep / len;
                stepX *= s;
                stepY *= s;
            }
            me.x += stepX;
            me.y += stepY;
            clampMalletToWalls(me);
            resolveCircleObstacles(me, MALLET_RADIUS, false);
            clampMalletToWalls(me);
            me.vx = (me.x - prevX) / subDt;
            me.vy = (me.y - prevY) / subDt;
        }
    }

    // 2. Interpolación suave de jugadores remotos
    const blend = 1 - Math.exp(-26 * dt);
    for (let id in players) {
        if (id === myId) continue;
        const p = players[id];
        if (p.serverX !== undefined) {
            // Pequeña extrapolación hacia el frente para suavizar 60/120Hz
            p.serverX = Math.max(MALLET_RADIUS, Math.min(LOGICAL_W - MALLET_RADIUS, p.serverX + (p.serverVx || 0) * dt * 0.35));
            p.serverY = Math.max(MALLET_RADIUS, Math.min(LOGICAL_H - MALLET_RADIUS, p.serverY + (p.serverVy || 0) * dt * 0.35));
            p.x += (p.serverX - p.x) * blend;
            p.y += (p.serverY - p.y) * blend;
        }
    }

    // 3. Movimiento fluido del disco entre snapshots del host (rebotando en paredes y estructuras)
    for (let step = 0; step < 3; step++) {
        puck.x += puck.vx * subDt;
        puck.y += puck.vy * subDt;
        puck.vx *= dampPerSub;
        puck.vy *= dampPerSub;
        resolveCircleObstacles(puck, PUCK_RADIUS, true);
        resolvePuckWallsAndPosts();
    }
}

// ============================================================================
// SPAWN SEGURO, GOLES Y FLUJO DE PARTIDA
// ============================================================================
function getPlayerAvoidList(excludeId) {
    const list = [];
    for (let id in players) {
        if (id === excludeId) continue;
        list.push({ x: players[id].x, y: players[id].y, r: MALLET_RADIUS });
    }
    return list;
}

function resetPuck(concededTeam) {
    const side = (concededTeam === 'A' || concededTeam === 'B') ? concededTeam : 'CENTER';
    const pos = findSafeSpawn(side, PUCK_RADIUS, getPlayerAvoidList(null));

    puck.x = pos.x;
    puck.y = pos.y;
    puck.vx = 0;
    puck.vy = 0;

    triggerSpawnEffect(pos.x, pos.y, side === 'CENTER' ? null : side);

    document.getElementById('score-a').innerText = scores.A;
    document.getElementById('score-b').innerText = scores.B;

    return pos;
}

function handleGoal(scoringTeam) {
    if (gameState !== 'PLAYING') return;
    scores[scoringTeam]++;

    if (window.ArcadeAudio) ArcadeAudio.goal();
    showGoalBanner(scoringTeam);

    const elapsedSecs = Math.floor((Date.now() - matchStartTime) / 1000);
    const mins = String(Math.floor(elapsedSecs / 60)).padStart(2, '0');
    const secs = String(elapsedSecs % 60).padStart(2, '0');
    const timeStr = `${mins}:${secs}`;

    let isAuto = false;
    const scorerId = lastPuckTouch;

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
        isAuto: isAuto
    });

    lastPuckTouch = null;

    // El disco sale en el lado del equipo al que le metieron el gol
    const concededTeam = scoringTeam === 'A' ? 'B' : 'A';
    const spawnPos = resetPuck(concededTeam);

    broadcastAll({
        type: 'GOAL',
        scoringTeam: scoringTeam,
        concededTeam: concededTeam,
        scores: scores,
        spawn: { x: round1(spawnPos.x), y: round1(spawnPos.y) }
    });

    if (scores[scoringTeam] >= maxScore) {
        endGame(scoringTeam);
    }
}

function endGame(winningTeam) {
    gameState = 'GAMEOVER';
    stopGameLoop();

    const elapsedSecs = Math.floor((Date.now() - matchStartTime) / 1000);
    const mins = String(Math.floor(elapsedSecs / 60)).padStart(2, '0');
    const secs = String(elapsedSecs % 60).padStart(2, '0');
    matchStats.durationStr = `${mins}:${secs}`;

    broadcastAll({
        type: 'GAME_OVER',
        winner: winningTeam,
        stats: matchStats
    });

    showGameOverScreen(winningTeam, matchStats);
}

function showGameOverScreen(winner, stats) {
    if (window.ArcadeAudio) {
        if (winner === myTeam) ArcadeAudio.victory();
        else ArcadeAudio.defeat();
    }
    document.getElementById('score-display').classList.add('hidden');
    const banner = document.getElementById('goal-banner');
    if (banner) banner.classList.add('hidden');
    showScreen('screen-gameover');

    const titleColor = winner === 'A' ? teamColors.A : teamColors.B;
    document.getElementById('winner-title').innerText = `¡EQUIPO ${winner} GANA!`;
    document.getElementById('winner-title').style.color = titleColor;
    document.getElementById('stat-duration').innerText = stats.durationStr;

    let bestPlayer = null;
    let maxG = -1;
    let htmlPlayers = '';

    for (let id in stats.playerStats) {
        if (!players[id]) continue;
        const g = stats.playerStats[id].goals;
        const ag = stats.playerStats[id].autogoals;

        if (g > maxG) { maxG = g; bestPlayer = players[id]; }

        const color = players[id].color || '#fff';
        htmlPlayers += `<div style="margin-bottom: 5px;"><span style="color:${color}">${players[id].nick}</span>: ${g} Goles${ag > 0 ? ` <span style="color:#ef4444; font-size:0.8rem;">(${ag} autogoles)</span>` : ''}</div>`;
    }

    if (bestPlayer && maxG > 0) {
        htmlPlayers = `<div style="margin-bottom:15px; font-weight:bold; font-size:1.1rem; color:var(--accent);">👑 MVP: <span style="color:${bestPlayer.color}">${bestPlayer.nick}</span> (${maxG} Goles)</div>` + htmlPlayers;
    } else {
        htmlPlayers = `<div style="margin-bottom:15px; color:#aaa;">Nadie anotó activamente.</div>` + htmlPlayers;
    }
    document.getElementById('stats-players').innerHTML = htmlPlayers;

    let htmlTime = '';
    if (stats.timeline.length === 0) {
        htmlTime = 'Sin goles registrados.';
    } else {
        stats.timeline.forEach(ev => {
            const pNick = ev.scorerId && players[ev.scorerId] ? players[ev.scorerId].nick : 'Desconocido/Rebote';
            const tColor = ev.team === 'A' ? teamColors.A : teamColors.B;
            const autoTxt = ev.isAuto ? " <span style='color:#ef4444'>(Autogol)</span>" : '';
            htmlTime += `<div style="margin-bottom: 5px;">[${ev.time}] <span style="color:${tColor}">Gol de ${ev.team}</span> - ${pNick}${autoTxt}</div>`;
        });
    }
    document.getElementById('stats-timeline').innerHTML = htmlTime;

    if (isHost) {
        document.getElementById('gameover-host-controls').classList.remove('hidden');
        document.getElementById('gameover-wait-msg').classList.add('hidden');
    } else {
        document.getElementById('gameover-host-controls').classList.add('hidden');
        document.getElementById('gameover-wait-msg').classList.remove('hidden');
    }
}

function returnToLobby() {
    if (isHost) {
        broadcastAll({ type: 'RETURN_LOBBY' });
        resetMatchState();
        showScreen('screen-lobby');
    }
}

function resetMatchState() {
    gameState = 'LOBBY';
    stopGameLoop();
    scores = { A: 0, B: 0 };
    document.getElementById('score-a').innerText = '0';
    document.getElementById('score-b').innerText = '0';
    document.getElementById('score-display').classList.add('hidden');
}

function addPlayer(id, nick) {
    players[id] = {
        nick: nick,
        team: 'A',
        color: teamColors.A,
        x: LOGICAL_W / 2,
        y: 200,
        vx: 0,
        vy: 0,
        targetX: LOGICAL_W / 2,
        targetY: 200,
        serverX: LOGICAL_W / 2,
        serverY: 200,
        serverVx: 0,
        serverVy: 0,
        lastInputAt: 0
    };
}

function startGame() {
    if (!isHost) return;

    if (window.ArcadeAudio) ArcadeAudio.transition();
    gameState = 'PLAYING';
    scores = { A: 0, B: 0 };
    matchStartTime = Date.now();
    lastPuckTouch = null;
    syncSeq = 0;
    hitSparks = [];
    matchStats = { durationStr: '00:00', playerStats: {}, timeline: [] };

    // Compilar trazos dibujados actuales (limpiando completamente cualquier pista anterior)
    drawnPaths = buildDrawnPathsFromEditor();
    compileObstacles(drawnPaths);
    rinkCacheDirty = true;

    // Colocar jugadores en posiciones seguras (nunca dentro de obstáculos ni superpuestos)
    const teamCount = { A: 0, B: 0 };
    const placedAvoid = [];
    const startPlayersPayload = {};

    for (let id in players) {
        matchStats.playerStats[id] = { goals: 0, autogoals: 0 };
        const p = players[id];
        const idxInTeam = teamCount[p.team]++;
        const offsetX = idxInTeam === 0 ? 0 : (idxInTeam % 2 === 1 ? -130 : 130);
        const desiredY = p.team === 'A' ? 200 : LOGICAL_H - 200;
        const desiredX = Math.max(100, Math.min(LOGICAL_W - 100, LOGICAL_W / 2 + offsetX));

        const safePos = findSafeSpawn(p.team, MALLET_RADIUS, placedAvoid, { x: desiredX, y: desiredY });
        p.x = safePos.x;
        p.y = safePos.y;
        p.vx = 0;
        p.vy = 0;
        p.targetX = safePos.x;
        p.targetY = safePos.y;
        p.serverX = safePos.x;
        p.serverY = safePos.y;

        placedAvoid.push({ x: safePos.x, y: safePos.y, r: MALLET_RADIUS });
        startPlayersPayload[id] = { x: round1(safePos.x), y: round1(safePos.y) };
    }

    // Colocar disco en posición segura en el centro
    const puckPos = resetPuck('CENTER');

    broadcastAll({
        type: 'START',
        drawnPaths: drawnPaths,
        teamColors: teamColors,
        puck: { x: round1(puckPos.x), y: round1(puckPos.y) },
        players: startPlayersPayload
    });

    showScreen('screen-game');
    document.getElementById('score-display').classList.remove('hidden');
    startGameLoop();
}

// ============================================================================
// INPUT ULTRA-RESPONSIVO (POINTER EVENTS UNIFICADOS + COALESCING)
// ============================================================================
// Ángulo de cámara según equipo propio y orientación:
// - Vertical (portrait): portería propia siempre ABAJO (Equipo B: 0, Equipo A: PI)
// - Horizontal (landscape): portería propia siempre a la DERECHA (Equipo B: -PI/2, Equipo A: +PI/2)
function getCameraAngle() {
    const base = isLandscape ? -Math.PI / 2 : 0;
    return myTeam === 'A' ? base + Math.PI : base;
}

function screenToLogical(clientX, clientY) {
    if (!canvasRect || canvasRect.width === 0) {
        canvasRect = canvas.getBoundingClientRect();
    }
    const sx = clientX - canvasRect.left;
    const sy = clientY - canvasRect.top;

    const cx = sx - viewWidth * 0.5;
    const cy = sy - viewHeight * 0.5;

    // Rotación inversa exacta (-theta) para que el toque coincida siempre con lo que se ve
    const theta = getCameraAngle();
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    const rx = cx * cos + cy * sin;
    const ry = -cx * sin + cy * cos;

    const lx = (rx / renderScale) + LOGICAL_W * 0.5;
    const ly = (ry / renderScale) + LOGICAL_H * 0.5;

    return {
        x: Math.max(MALLET_RADIUS, Math.min(LOGICAL_W - MALLET_RADIUS, lx)),
        y: Math.max(MALLET_RADIUS, Math.min(LOGICAL_H - MALLET_RADIUS, ly))
    };
}

function flushClientInput(force) {
    if (isHost || !hostConn || !hostConn.open || !inputDirty) return;
    const me = players[myId];
    if (!me) return;

    const now = performance.now();
    if (!force && now - lastInputSentAt < INPUT_INTERVAL_MS) return;

    const sent = safeSend(hostConn, {
        t: 'I',
        x: round1(me.targetX),
        y: round1(me.targetY)
    }, MAX_INPUT_BUFFER_BYTES);

    if (sent) {
        lastInputSentAt = now;
        inputDirty = false;
    }
}

function handlePointerInput(e, isDown) {
    if (gameState !== 'PLAYING') return;

    // En táctil, ignorar dedos secundarios para evitar saltos por apoyo de palma
    if (e.pointerType !== 'mouse') {
        if (isDown) {
            if (activePointerId !== null) return;
            activePointerId = e.pointerId;
            try { canvas.setPointerCapture(e.pointerId); } catch (err) { }
        } else if (activePointerId !== null && e.pointerId !== activePointerId) {
            return;
        }
    }

    const pos = screenToLogical(e.clientX, e.clientY);
    const me = players[myId];
    if (!me) return;

    me.targetX = pos.x;
    me.targetY = pos.y;
    lastLocalMoveAt = performance.now();

    if (!isHost) {
        inputDirty = true;
        flushClientInput(isDown);
    }
}

canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    handlePointerInput(e, true);
});
canvas.addEventListener('pointermove', (e) => {
    handlePointerInput(e, false);
});
canvas.addEventListener('pointerup', (e) => {
    if (e.pointerId === activePointerId) activePointerId = null;
});
canvas.addEventListener('pointercancel', (e) => {
    if (e.pointerId === activePointerId) activePointerId = null;
});
// Bloquear gestos táctiles nativos SIN duplicar eventos de entrada
canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
canvas.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

// ============================================================================
// CACHE DE CANCHA ESTÁTICA Y BUCLE DE JUEGO ÚNICO (60/120 FPS SIN FUGAS)
// ============================================================================
function rebuildStaticRinkCache() {
    const c = rinkCacheCtx;
    c.clearRect(0, 0, LOGICAL_W, LOGICAL_H);

    // 1. Fondo de pista
    c.fillStyle = '#1e293b';
    c.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // 2. Línea central y círculo central
    c.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    c.lineWidth = 5;
    c.beginPath();
    c.moveTo(0, LOGICAL_H / 2);
    c.lineTo(LOGICAL_W, LOGICAL_H / 2);
    c.stroke();

    c.beginPath();
    c.arc(LOGICAL_W / 2, LOGICAL_H / 2, 100, 0, Math.PI * 2);
    c.stroke();

    // Puntos de saque de referencia (sutiles)
    c.fillStyle = 'rgba(255, 255, 255, 0.12)';
    c.beginPath(); c.arc(LOGICAL_W / 2, 360, 10, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(LOGICAL_W / 2, 840, 10, 0, Math.PI * 2); c.fill();

    // Semicírculos de portería
    c.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    c.lineWidth = 4;
    c.beginPath();
    c.arc(LOGICAL_W / 2, 0, 150, 0, Math.PI);
    c.stroke();
    c.beginPath();
    c.arc(LOGICAL_W / 2, LOGICAL_H, 150, Math.PI, Math.PI * 2);
    c.stroke();

    // 3. Bordes exteriores (dejando abierta la boca de cada portería)
    c.strokeStyle = '#4ade80';
    c.lineWidth = 12;
    c.lineCap = 'butt';
    c.beginPath();
    // Arriba izquierda -> Lateral izquierda -> Abajo izquierda
    c.moveTo(GOAL_X_MIN, 0);
    c.lineTo(0, 0);
    c.lineTo(0, LOGICAL_H);
    c.lineTo(GOAL_X_MIN, LOGICAL_H);
    // Arriba derecha -> Lateral derecha -> Abajo derecha
    c.moveTo(GOAL_X_MAX, 0);
    c.lineTo(LOGICAL_W, 0);
    c.lineTo(LOGICAL_W, LOGICAL_H);
    c.lineTo(GOAL_X_MAX, LOGICAL_H);
    c.stroke();

    // 4. Porterías iluminadas
    c.fillStyle = teamColors.A;
    c.fillRect(GOAL_X_MIN, 0, GOAL_X_MAX - GOAL_X_MIN, 16);

    c.fillStyle = teamColors.B;
    c.fillRect(GOAL_X_MIN, LOGICAL_H - 16, GOAL_X_MAX - GOAL_X_MIN, 16);

    // Postes visibles
    c.fillStyle = '#e2e8f0';
    for (let i = 0; i < GOAL_POSTS.length; i++) {
        c.beginPath();
        c.arc(GOAL_POSTS[i].x, GOAL_POSTS[i].y, GOAL_POST_RADIUS + 2, 0, Math.PI * 2);
        c.fill();
    }

    // 5. Estructuras dibujadas (glow rápido sin shadowBlur!)
    if (drawnPaths.length > 0) {
        c.lineCap = 'round';
        c.lineJoin = 'round';

        // Halo exterior neón
        c.strokeStyle = 'rgba(234, 179, 8, 0.28)';
        c.lineWidth = OBSTACLE_RADIUS * 2 + 12;
        for (let p = 0; p < drawnPaths.length; p++) {
            const path = drawnPaths[p];
            if (path.length < 2) continue;
            c.beginPath();
            c.moveTo(path[0].x, path[0].y);
            for (let i = 1; i < path.length; i++) c.lineTo(path[i].x, path[i].y);
            c.stroke();
        }

        // Cuerpo sólido exacto (16px = OBSTACLE_RADIUS * 2)
        c.strokeStyle = '#eab308';
        c.lineWidth = OBSTACLE_RADIUS * 2;
        for (let p = 0; p < drawnPaths.length; p++) {
            const path = drawnPaths[p];
            if (path.length < 2) continue;
            c.beginPath();
            c.moveTo(path[0].x, path[0].y);
            for (let i = 1; i < path.length; i++) c.lineTo(path[i].x, path[i].y);
            c.stroke();
        }

        // Brillo interior sutil
        c.strokeStyle = 'rgba(254, 240, 138, 0.65)';
        c.lineWidth = 4;
        for (let p = 0; p < drawnPaths.length; p++) {
            const path = drawnPaths[p];
            if (path.length < 2) continue;
            c.beginPath();
            c.moveTo(path[0].x, path[0].y);
            for (let i = 1; i < path.length; i++) c.lineTo(path[i].x, path[i].y);
            c.stroke();
        }
    }

    rinkCacheDirty = false;
}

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
    activePointerId = null;
}

function gameLoop(now) {
    if (gameState !== 'PLAYING') {
        rafId = null;
        return;
    }

    let dt = (now - lastFrameTime) / 1000;
    lastFrameTime = now;
    if (dt > 0.05) dt = 0.05; // Evitar saltos bruscos tras pausas de pestaña
    if (dt < 0.001) dt = 0.001;

    if (isHost) {
        // Paso fijo para determinismo y suavidad en pantallas de 60/90/120/144 Hz
        physicsAccumulator += dt;
        let steps = 0;
        while (physicsAccumulator >= FIXED_DT && steps < 3) {
            stepHostPhysics(FIXED_DT);
            physicsAccumulator -= FIXED_DT;
            steps++;
            if (gameState !== 'PLAYING') return;
        }
        // Si hubo micro-fracción o alta tasa de refresco, sincronizar con clientes sin saturar buffer
        if (now - lastSyncSentAt >= SYNC_INTERVAL_MS) {
            broadcastGameState();
            lastSyncSentAt = now;
        }
    } else {
        // Enviar último input pendiente al host si ya pasó el intervalo
        flushClientInput(false);
        // Ejecutar predicción local 0ms + interpolación suave
        stepClientPrediction(dt);
    }

    // Actualizar chispas ligeras
    for (let i = hitSparks.length - 1; i >= 0; i--) {
        const sp = hitSparks[i];
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.life -= dt * 4.5;
        if (sp.life <= 0) hitSparks.splice(i, 1);
    }

    render(now);
    rafId = requestAnimationFrame(gameLoop);
}

function render(now) {
    if (rinkCacheDirty) {
        rebuildStaticRinkCache();
    }

    ctx.setTransform(viewDpr, 0, 0, viewDpr, 0, 0);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, viewWidth, viewHeight);

    ctx.save();
    ctx.translate(viewWidth * 0.5, viewHeight * 0.5);
    const camAngle = getCameraAngle();
    if (camAngle !== 0) {
        ctx.rotate(camAngle);
    }
    ctx.scale(renderScale, renderScale);
    ctx.translate(-LOGICAL_W * 0.5, -LOGICAL_H * 0.5);

    // 1. Pista estática + estructuras dibujadas en UNA sola llamada O(1)
    ctx.drawImage(rinkCacheCanvas, 0, 0);

    // 2. Onda visual de aparición del disco (tras saque / gol)
    if (spawnEffect) {
        const elapsed = (now - spawnEffect.startTime) / 650;
        if (elapsed >= 1) {
            spawnEffect = null;
        } else {
            const radius = PUCK_RADIUS + elapsed * 75;
            ctx.strokeStyle = spawnEffect.color;
            ctx.globalAlpha = (1 - elapsed) * 0.85;
            ctx.lineWidth = 6 * (1 - elapsed * 0.5);
            ctx.beginPath();
            ctx.arc(spawnEffect.x, spawnEffect.y, radius, 0, Math.PI * 2);
            ctx.stroke();
            ctx.globalAlpha = 1;
        }
    }

    // 3. Chispas de rebote
    for (let i = 0; i < hitSparks.length; i++) {
        const sp = hitSparks[i];
        ctx.globalAlpha = Math.max(0, sp.life);
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 4.5 * sp.life, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 4. Disco (halo rápido sin shadowBlur)
    ctx.fillStyle = 'rgba(248, 250, 252, 0.22)';
    ctx.beginPath();
    ctx.arc(puck.x, puck.y, PUCK_RADIUS + 7, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(puck.x, puck.y, PUCK_RADIUS, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(puck.x, puck.y, PUCK_RADIUS - 7, 0, Math.PI * 2);
    ctx.stroke();

    // 5. Fichas de Jugadores
    for (let id in players) {
        const p = players[id];
        const ppx = p.x;
        const ppy = p.y;

        // Sombra base rápida
        ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
        ctx.beginPath();
        ctx.arc(ppx, ppy + 4, MALLET_RADIUS, 0, Math.PI * 2);
        ctx.fill();

        // Ficha base
        ctx.fillStyle = p.color || '#fff';
        ctx.beginPath();
        ctx.arc(ppx, ppy, MALLET_RADIUS, 0, Math.PI * 2);
        ctx.fill();

        // Borde blanco sutil para identificar tu propia ficha al instante
        if (id === myId) {
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.arc(ppx, ppy, MALLET_RADIUS - 2, 0, Math.PI * 2);
            ctx.stroke();
        }

        // Mango interno
        ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
        ctx.beginPath();
        ctx.arc(ppx, ppy, 21, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.beginPath();
        ctx.arc(ppx - 5, ppy - 5, 8, 0, Math.PI * 2);
        ctx.fill();
    }

    ctx.restore();
}

// ============================================================================
// CREADOR DE PISTAS (SOLO HOST) - ESPEJO NO DESTRUCTIVO, UNDO Y PROTECCIÓN DE ARCO
// ============================================================================
let isDrawing = false;
let mirrorMode = true;
let editorStrokes = []; // [{ points: [{x,y}, ...], mirrored: boolean }]
let activeStroke = null;
const drawCanvas = document.getElementById('draw-canvas');
const drawCtx = drawCanvas.getContext('2d');

// Mantiene las bocas de portería despejadas para que nunca se bloqueen los goles
function isInsideGoalKeepOut(x, y) {
    const inGoalX = x > GOAL_X_MIN - 35 && x < GOAL_X_MAX + 35;
    if (!inGoalX) return false;
    return y < 78 || y > LOGICAL_H - 78;
}

function clampDrawPoint(pt) {
    let x = Math.max(14, Math.min(LOGICAL_W - 14, pt.x));
    let y = Math.max(14, Math.min(LOGICAL_H - 14, pt.y));

    if (isInsideGoalKeepOut(x, y)) {
        // Empujar suavemente fuera de la boca de portería
        const distTop = y < LOGICAL_H / 2 ? (78 - y) : (y - (LOGICAL_H - 78));
        const distLeft = x - (GOAL_X_MIN - 35);
        const distRight = (GOAL_X_MAX + 35) - x;
        const minD = Math.min(distTop, distLeft, distRight);
        if (minD === distTop) {
            y = y < LOGICAL_H / 2 ? 78 : LOGICAL_H - 78;
        } else if (minD === distLeft) {
            x = GOAL_X_MIN - 35;
        } else {
            x = GOAL_X_MAX + 35;
        }
    }
    return { x: round1(x), y: round1(y) };
}

function buildDrawnPathsFromEditor() {
    const result = [];
    for (let i = 0; i < editorStrokes.length; i++) {
        const stroke = editorStrokes[i];
        if (!stroke.points || stroke.points.length < 2) continue;
        result.push(stroke.points);
        if (stroke.mirrored) {
            result.push(stroke.points.map(p => ({
                x: round1(LOGICAL_W - p.x),
                y: round1(LOGICAL_H - p.y)
            })));
        }
    }
    return result;
}

function openDrawScreen() {
    showScreen('screen-draw');
    renderDrawCanvas();
}

function toggleMirror() {
    mirrorMode = !mirrorMode;
    const btn = document.getElementById('btn-mirror');
    btn.innerText = mirrorMode ? 'ESPEJO: ON' : 'ESPEJO: OFF';
    btn.style.background = mirrorMode ? '#3b82f6' : '#64748b';
    btn.style.boxShadow = mirrorMode ? '0 4px 0 #2563eb' : '0 4px 0 #475569';
    renderDrawCanvas();
}

function undoDraw() {
    if (editorStrokes.length > 0) {
        editorStrokes.pop();
        drawnPaths = buildDrawnPathsFromEditor();
        renderDrawCanvas();
    }
}

function clearDraw() {
    editorStrokes = [];
    drawnPaths = [];
    renderDrawCanvas();
}

function saveDraw() {
    drawnPaths = buildDrawnPathsFromEditor();
    showScreen('screen-lobby');
}

function getDrawCanvasPoint(e) {
    const rect = drawCanvas.getBoundingClientRect();
    const scaleX = drawCanvas.width / rect.width;
    const scaleY = drawCanvas.height / rect.height;
    const clientX = e.clientX !== undefined ? e.clientX : (e.touches && e.touches[0].clientX);
    const clientY = e.clientY !== undefined ? e.clientY : (e.touches && e.touches[0].clientY);
    return clampDrawPoint({
        x: (clientX - rect.left) * scaleX,
        y: (clientY - rect.top) * scaleY
    });
}

function finalizeActiveStroke() {
    if (!isDrawing || !activeStroke) {
        isDrawing = false;
        activeStroke = null;
        return;
    }
    isDrawing = false;

    // Calcular longitud total del trazo
    let totalLen = 0;
    for (let i = 1; i < activeStroke.points.length; i++) {
        totalLen += Math.hypot(
            activeStroke.points[i].x - activeStroke.points[i - 1].x,
            activeStroke.points[i].y - activeStroke.points[i - 1].y
        );
    }

    if (totalLen < 12) {
        // Descartar toques accidentales de un solo punto (evita obstáculos fantasma)
        const idx = editorStrokes.indexOf(activeStroke);
        if (idx !== -1) editorStrokes.splice(idx, 1);
    } else {
        // Simplificar polilínea con Ramer-Douglas-Peucker para colisiones más limpias y rápidas
        activeStroke.points = simplifyPath(activeStroke.points, 5.0);
    }

    activeStroke = null;
    drawnPaths = buildDrawnPathsFromEditor();
    renderDrawCanvas();
}

drawCanvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try { drawCanvas.setPointerCapture(e.pointerId); } catch (err) { }
    isDrawing = true;
    activeStroke = {
        points: [getDrawCanvasPoint(e)],
        mirrored: mirrorMode
    };
    editorStrokes.push(activeStroke);
    renderDrawCanvas();
});

drawCanvas.addEventListener('pointermove', (e) => {
    if (!isDrawing || !activeStroke) return;
    const pt = getDrawCanvasPoint(e);
    const lastPt = activeStroke.points[activeStroke.points.length - 1];
    if (Math.hypot(pt.x - lastPt.x, pt.y - lastPt.y) > 10) {
        activeStroke.points.push(pt);
        renderDrawCanvas();
    }
});

drawCanvas.addEventListener('pointerup', finalizeActiveStroke);
drawCanvas.addEventListener('pointercancel', finalizeActiveStroke);
drawCanvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
drawCanvas.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

function renderDrawCanvas() {
    drawCtx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Fondo de cancha
    drawCtx.fillStyle = '#1e293b';
    drawCtx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Línea central y círculo central
    drawCtx.strokeStyle = 'rgba(255,255,255,0.12)';
    drawCtx.lineWidth = 5;
    drawCtx.beginPath();
    drawCtx.moveTo(0, LOGICAL_H / 2);
    drawCtx.lineTo(LOGICAL_W, LOGICAL_H / 2);
    drawCtx.stroke();
    drawCtx.beginPath();
    drawCtx.arc(LOGICAL_W / 2, LOGICAL_H / 2, 100, 0, Math.PI * 2);
    drawCtx.stroke();

    // Puntos de saque de referencia
    drawCtx.fillStyle = 'rgba(255, 71, 87, 0.25)';
    drawCtx.beginPath(); drawCtx.arc(LOGICAL_W / 2, 360, 18, 0, Math.PI * 2); drawCtx.fill();
    drawCtx.fillStyle = 'rgba(55, 66, 250, 0.25)';
    drawCtx.beginPath(); drawCtx.arc(LOGICAL_W / 2, 840, 18, 0, Math.PI * 2); drawCtx.fill();

    // Porterías y zona protegida de boca de arco
    drawCtx.fillStyle = 'rgba(255, 71, 87, 0.35)';
    drawCtx.fillRect(GOAL_X_MIN, 0, GOAL_X_MAX - GOAL_X_MIN, 30);
    drawCtx.fillStyle = 'rgba(55, 66, 250, 0.35)';
    drawCtx.fillRect(GOAL_X_MIN, LOGICAL_H - 30, GOAL_X_MAX - GOAL_X_MIN, 30);

    drawCtx.save();
    drawCtx.setLineDash([12, 10]);
    drawCtx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    drawCtx.lineWidth = 3;
    drawCtx.strokeRect(GOAL_X_MIN - 35, 0, (GOAL_X_MAX - GOAL_X_MIN) + 70, 78);
    drawCtx.strokeRect(GOAL_X_MIN - 35, LOGICAL_H - 78, (GOAL_X_MAX - GOAL_X_MIN) + 70, 78);
    drawCtx.restore();

    // Dibujar todos los trazos guardados + su espejo si corresponde
    drawCtx.lineCap = 'round';
    drawCtx.lineJoin = 'round';
    drawCtx.lineWidth = OBSTACLE_RADIUS * 2;

    function strokePolyline(points, color) {
        if (points.length < 2) return;
        drawCtx.strokeStyle = color;
        drawCtx.beginPath();
        drawCtx.moveTo(points[0].x, points[0].y);
        for (let i = 1; i < points.length; i++) {
            drawCtx.lineTo(points[i].x, points[i].y);
        }
        drawCtx.stroke();
    }

    for (let i = 0; i < editorStrokes.length; i++) {
        const s = editorStrokes[i];
        strokePolyline(s.points, '#eab308');
        if (s.mirrored) {
            const mirroredPts = s.points.map(p => ({ x: LOGICAL_W - p.x, y: LOGICAL_H - p.y }));
            strokePolyline(mirroredPts, 'rgba(234, 179, 8, 0.72)');
        }
    }
}
