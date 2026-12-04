// Variables Globales de UI
if (window.ArcadeAudio) ArcadeAudio.bindUI();
let currentView = 'view-nickname';

// Variables de Jugador y P2P
let myNickname = (localStorage.getItem('arcade_nickname') || "").trim();
let peer = null;
let isHost = false;
let connections = []; // Array de conexiones si soy Host
let hostConnection = null; // Conexión al host si soy Cliente
let myId = "";
let roomCode = "";
let players = []; // { id, nickname, status }

// Variables de Juego
let gameMode = 'solo'; // 'solo', 'coop', 'comp'
let rows = 10, cols = 10, totalMines = 10;
let board = [];
let firstClick = true;
let gameOver = false;
let flagsCount = 0;
let timerInterval;
let timeElapsed = 0;
let actionMode = 'reveal'; // 'reveal' or 'flag'
let pendingRows = 10, pendingCols = 10;
let previousSizeView = 'view-solo-size';

// Variables Modo Espectador y Competitivo
let isSpectator = false;
let spectatingId = null;
let spectateStates = {};
let currentHoverIdx = -1;
let playerHovers = {};

// Variables Modo Cooperativo
let turnOrder = [];
let currentTurnIndex = 0;

// ----------------------------------------------------
// UI y Utilidades
// ----------------------------------------------------
function showView(viewId) {
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    document.getElementById(viewId).classList.add('active');
    currentView = viewId;
}

function setActionMode(mode) {
    actionMode = mode;
    document.getElementById('btn-mode-reveal').classList.remove('active');
    document.getElementById('btn-mode-flag').classList.remove('active');
    document.getElementById('btn-mode-' + mode).classList.add('active');
    if ((gameMode === 'comp' || gameMode === 'coop_free') && !isSpectator) sendHoverSync();
}

function checkNicknameAndGoMulti() {
    if (!myNickname) {
        openInitialNicknameView();
    } else {
        document.getElementById('display-nickname').innerText = myNickname;
        showView('view-multi-menu');
    }
}

function saveInitialNickname() {
    const input = document.getElementById('initial-nickname-input');
    const errEl = document.getElementById('nick-error');
    const val = input.value.trim();
    if (!val) {
        errEl.style.display = 'block';
        input.focus();
        return;
    }
    errEl.style.display = 'none';
    myNickname = val;
    localStorage.setItem('arcade_nickname', myNickname);
    document.getElementById('main-display-nickname').innerText = myNickname;
    document.getElementById('display-nickname').innerText = myNickname;
    showView('view-main');
}

function openInitialNicknameView() {
    const input = document.getElementById('initial-nickname-input');
    document.getElementById('nick-error').style.display = 'none';
    input.value = myNickname;
    showView('view-nickname');
    setTimeout(() => input.focus(), 40);
}

function promptNickname() {
    document.getElementById('nickname-input').value = myNickname;
    document.getElementById('modal-nickname').classList.add('active');
}

function saveNickname() {
    const val = document.getElementById('nickname-input').value.trim();
    if (val) {
        myNickname = val;
        localStorage.setItem('arcade_nickname', myNickname);
        document.getElementById('modal-nickname').classList.remove('active');
        document.getElementById('display-nickname').innerText = myNickname;
        document.getElementById('main-display-nickname').innerText = myNickname;
        document.getElementById('initial-nickname-input').value = myNickname;
        showView('view-multi-menu');
    }
}

document.getElementById('initial-nickname-input').value = myNickname;
document.getElementById('main-display-nickname').innerText = myNickname;
document.getElementById('initial-nickname-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') saveInitialNickname();
});
document.getElementById('nickname-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') saveNickname();
});

// ----------------------------------------------------
// Configuración de Partida
// ----------------------------------------------------
function chooseSize(r, c, modeOrigin) {
    pendingRows = r;
    pendingCols = c;
    previousSizeView = modeOrigin === 'solo' ? 'view-solo-size' : 'view-multi-size';
    if (modeOrigin === 'solo') {
        gameMode = 'solo';
    }
    showView('view-difficulty');
}

function goBackFromDifficulty() {
    showView(previousSizeView);
}

function selectDifficulty(diff) {
    let percentage = 0.10;
    if (diff === 'facil') percentage = 0.10;
    else if (diff === 'normal') percentage = 0.15;
    else if (diff === 'dificil') percentage = 0.20;
    else if (diff === 'extremo') percentage = 0.30;

    totalMines = Math.floor(pendingRows * pendingCols * percentage);

    if (gameMode === 'solo') {
        rows = pendingRows; cols = pendingCols;
        initGameUI();
    } else {
        createRoom(pendingRows, pendingCols, totalMines);
    }
}

function setupMultiplayer(mode) {
    gameMode = mode;
    let displayMode = mode === 'comp' ? 'Competitivo' : (mode === 'coop_free' ? 'Coop Libre' : 'Coop Turnos');
    document.getElementById('multi-mode-display').innerText = displayMode;
    showView('view-multi-size');
}

// ----------------------------------------------------
// Sistema P2P - HOST
// ----------------------------------------------------
function createRoom(r, c, mines) {
    rows = r; cols = c; totalMines = mines;
    isHost = true;
    connections = [];
    players = [];

    ArcadeP2P.createHost({
        game: 'BUSCAMINAS',
        peer: peer,
        onPeerCreated: (p, code) => {
            peer = p;
            roomCode = code;
        },
        onOpen: (code) => {
            roomCode = code;
            myId = code;
            players.push({ id: myId, nickname: myNickname, status: 'playing' });
            updateLobbyUI();
            showView('view-lobby');
            document.getElementById('room-code-display').innerText = code;
            document.getElementById('host-controls').style.display = 'block';
            document.getElementById('lobby-status').innerText = "Esperando jugadores...";
        },
        onIncomingConnection: (conn) => {
            setupHostConnection(conn);
        },
        onError: (err, msg) => {
            alert("Error P2P: " + msg);
        }
    });
}

function setupHostConnection(conn) {
    conn.on('open', () => {
        connections.push(conn);

        // El cliente debe enviar su nickname primero
        conn.on('data', (data) => {
            if (data.type === 'JOIN') {
                players.push({ id: conn.peer, nickname: data.nickname, status: 'playing' });
                updateLobbyUI();
                broadcast({ type: 'PLAYERS_UPDATE', players: players });
            }
            else if (data.type === 'MOVE') {
                handleClientMove(conn.peer, data.x, data.y, data.action);
            }
            else if (data.type === 'COMP_STATUS') {
                updateCompStatus(conn.peer, data.status);
            }
            else if (data.type === 'COMP_SYNC') {
                handleCompSync(data);
            }
            else if (data.type === 'HOVER_SYNC') {
                handleHoverSync(data);
            }
        });
    });

    conn.on('close', () => {
        connections = connections.filter(c => c.peer !== conn.peer);
        players = players.filter(p => p.id !== conn.peer);
        updateLobbyUI();
        broadcast({ type: 'PLAYERS_UPDATE', players: players });
    });
}

function broadcast(data) {
    connections.forEach(conn => conn.send(data));
}

// ----------------------------------------------------
// Sistema P2P - CLIENTE
// ----------------------------------------------------
function joinRoom() {
    const code = document.getElementById('join-code').value.trim().toUpperCase();
    if (!code) return;

    document.getElementById('join-status').innerText = "Conectando...";
    isHost = false;
    roomCode = code;

    ArcadeP2P.joinRoom(code, {
        game: 'BUSCAMINAS',
        peer: peer,
        onPeerCreated: (p, c) => {
            peer = p;
            if (c) hostConnection = c;
        },
        onOpen: (conn, id) => {
            myId = id;
            hostConnection = conn;
            hostConnection.send({ type: 'JOIN', nickname: myNickname });
            showView('view-lobby');
            document.getElementById('room-code-display').innerText = code;
            document.getElementById('host-controls').style.display = 'none';
        },
        onData: (data) => {
            if (data.type === 'PLAYERS_UPDATE') {
                players = data.players;
                updateLobbyUI();
            } else if (data.type === 'START_GAME') {
                gameMode = data.mode;
                rows = data.rows; cols = data.cols; totalMines = data.totalMines;
                board = data.board;
                turnOrder = data.turnOrder;
                currentTurnIndex = 0;
                initGameUI(true);
            } else if (data.type === 'SYNC_BOARD') {
                board = data.board;
                renderBoard();
                checkWinCondition();
            } else if (data.type === 'NEXT_TURN') {
                currentTurnIndex = data.turnIndex;
                updateTurnUI();
            } else if (data.type === 'GAME_OVER_COOP') {
                board = data.board;
                renderBoard();
                endGame(false, data.loser, data.stats);
            } else if (data.type === 'WIN_COOP') {
                board = data.board;
                renderBoard();
                endGame(true, null, data.stats);
            } else if (data.type === 'COMP_PROGRESS') {
                players = data.players;
                updateProgressUI();
                if (isSpectator) updateSpectatorUI();
            } else if (data.type === 'GAME_OVER_COMP') {
                endGame(true, data.winner);
            } else if (data.type === 'RETURN_LOBBY') {
                backToLobbyUI();
            } else if (data.type === 'SPECTATOR_SYNC') {
                spectateStates[data.syncData.playerId] = data.syncData;
                if (isSpectator && spectatingId === data.syncData.playerId) {
                    renderSpectatorBoard();
                }
            } else if (data.type === 'HOVER_SYNC') {
                processHoverSync(data);
            }
        },
        onClose: () => {
            alert("El host cerró la sala.");
            leaveRoom();
        },
        onError: (err, msg) => {
            document.getElementById('join-status').innerText = "Error: " + msg;
        }
    });
}

// ----------------------------------------------------
// Lógica de Lobby
// ----------------------------------------------------
function updateLobbyUI() {
    const ul = document.getElementById('lobby-players');
    ul.innerHTML = "";
    players.forEach(p => {
        const li = document.createElement('li');
        li.innerText = p.nickname + (p.id === myId ? " (Tú)" : "");
        ul.appendChild(li);
    });
    document.getElementById('players-count').innerText = players.length;
}

function leaveRoom() {
    if (peer) {
        peer.destroy();
        peer = null;
    }
    showView('view-main');
}

// ----------------------------------------------------
// Inicialización del Juego
// ----------------------------------------------------
function startGame() {
    if (!isHost) return;

    turnOrder = players.map(p => p.id);
    currentTurnIndex = 0;

    // Generar un tablero inicial plano (sin minas asignadas todavía en Coop, pero sí en Comp)
    createEmptyBoard();
    if (gameMode === 'comp') {
        generateMinesRandomly(); // En competitivo pre-generamos para todos
    }

    const config = {
        type: 'START_GAME',
        mode: gameMode,
        rows: rows, cols: cols, totalMines: totalMines,
        board: board,
        turnOrder: turnOrder
    };
    broadcast(config);
    initGameUI(gameMode === 'comp');
}

function createEmptyBoard() {
    board = [];
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            board.push({
                r, c,
                isMine: false,
                isRevealed: false,
                isFlagged: false,
                neighborMines: 0,
                revealedBy: null,
                flaggedBy: null
            });
        }
    }
}

function generateMinesRandomly(safeR = -1, safeC = -1) {
    let minesPlaced = 0;
    while (minesPlaced < totalMines) {
        const idx = Math.floor(Math.random() * board.length);
        const cell = board[idx];

        // Evitar la casilla segura (y sus adyacentes para una mejor experiencia)
        let isSafeZone = false;
        if (safeR !== -1) {
            if (Math.abs(cell.r - safeR) <= 1 && Math.abs(cell.c - safeC) <= 1) {
                isSafeZone = true;
            }
        }

        if (!cell.isMine && !isSafeZone) {
            cell.isMine = true;
            minesPlaced++;
        }
    }
    calculateNeighbors();
}

function calculateNeighbors() {
    for (let i = 0; i < board.length; i++) {
        const cell = board[i];
        if (cell.isMine) continue;

        let count = 0;
        for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
                const nr = cell.r + dr;
                const nc = cell.c + dc;
                if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
                    const nIdx = nr * cols + nc;
                    if (board[nIdx].isMine) count++;
                }
            }
        }
        cell.neighborMines = count;
    }
}

function initGameUI(preGenerated = false) {
    showView('view-game');
    firstClick = !preGenerated;
    gameOver = false;
    flagsCount = 0;
    timeElapsed = 0;
    document.getElementById('mines-count').innerText = totalMines;
    document.getElementById('timer').innerText = "0";
    document.getElementById('game-status').innerText = "";
    document.getElementById('game-status').style.color = "var(--text)";

    clearInterval(timerInterval);
    timerInterval = setInterval(() => {
        if (!gameOver) {
            timeElapsed++;
            document.getElementById('timer').innerText = timeElapsed;
        }
    }, 1000);

    if (gameMode === 'coop') {
        document.getElementById('turn-indicator').style.display = 'block';
        updateTurnUI();
    } else {
        document.getElementById('turn-indicator').style.display = 'none';
    }

    if (gameMode === 'comp') {
        document.getElementById('players-progress').style.display = 'block';
        updateProgressUI();
    } else {
        document.getElementById('players-progress').style.display = 'none';
    }

    if (gameMode === 'solo') {
        createEmptyBoard();
    }

    document.getElementById('btn-retry-solo').style.display = 'none';
    document.getElementById('modal-multi-summary').classList.remove('active');
    document.getElementById('spectator-controls').style.display = 'none';
    isSpectator = false;
    spectatingId = null;
    spectateStates = {};
    currentHoverIdx = -1;
    playerHovers = {};

    // Configurar Grid CSS
    const boardEl = document.getElementById('board');
    boardEl.style.gridTemplateColumns = `repeat(${cols}, var(--cell-size))`;
    boardEl.style.gridTemplateRows = `repeat(${rows}, var(--cell-size))`;

    renderBoard();
}

function updateTurnUI() {
    if (gameMode !== 'coop') return;
    const currentId = turnOrder[currentTurnIndex];
    const player = players.find(p => p.id === currentId);
    const nameEl = document.getElementById('current-turn-name');
    nameEl.innerText = player ? player.nickname : "Desconocido";

    if (currentId === myId) {
        nameEl.style.color = "var(--primary)";
        nameEl.innerText += " (TÚ)";
    } else {
        nameEl.style.color = "var(--secondary)";
    }
}

// ----------------------------------------------------
// Lógica de Interacción en el Tablero
// ----------------------------------------------------
function renderBoard() {
    const boardEl = document.getElementById('board');
    boardEl.innerHTML = "";

    board.forEach((cell, idx) => {
        const div = document.createElement('div');
        div.className = 'cell';
        if (cell.isRevealed) {
            div.classList.add('revealed');
            if (cell.isMine) {
                div.classList.add('mine');
                div.innerText = '💣';
            } else if (cell.neighborMines > 0) {
                div.innerText = cell.neighborMines;
                div.classList.add(`num-${cell.neighborMines}`);
            }
        } else if (cell.isFlagged) {
            div.classList.add('flag');
            div.innerText = '🚩';
        }

        // Eventos
        div.addEventListener('click', () => {
            if (actionMode === 'flag') {
                handleCellClick(idx, 'flag');
            } else {
                handleCellClick(idx, 'reveal');
            }
        });
        div.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            handleCellClick(idx, 'flag');
        });
        div.addEventListener('mouseenter', () => {
            if ((gameMode === 'comp' || gameMode === 'coop_free') && !isSpectator && !gameOver) {
                currentHoverIdx = idx;
                sendHoverSync();
            }
        });
        div.addEventListener('mouseleave', () => {
            if ((gameMode === 'comp' || gameMode === 'coop_free') && !isSpectator && !gameOver && currentHoverIdx === idx) {
                currentHoverIdx = -1;
                sendHoverSync();
            }
        });

        boardEl.appendChild(div);
    });

    // Actualizar conteo de banderas local (para todos los modos)
    let fCount = board.filter(c => c.isFlagged).length;
    document.getElementById('mines-count').innerText = totalMines - fCount;

    if (gameMode === 'coop_free') {
        updateHoverDOM();
    }
}

function handleCellClick(idx, action) {
    if (gameOver) return;

    if (gameMode === 'coop' || gameMode === 'coop_free') {
        if (gameMode === 'coop') {
            const currentTurnId = turnOrder[currentTurnIndex];
            if (currentTurnId !== myId) {
                return; // No es mi turno
            }
        }

        const cell = board[idx];
        if (cell.isRevealed) return; // Ya revelada

        // Enviar acción al host
        if (isHost) {
            handleClientMove(myId, cell.c, cell.r, action);
        } else {
            hostConnection.send({ type: 'MOVE', x: cell.c, y: cell.r, action: action });
        }
    } else {
        // Solo o Competitivo (juego local)
        const cell = board[idx];
        if (cell.isRevealed) return;

        if (action === 'flag') {
            cell.isFlagged = !cell.isFlagged;
            if (window.ArcadeAudio) ArcadeAudio.place();
            renderBoard();
            if (gameMode === 'comp') sendCompSync();
            return;
        }

        if (cell.isFlagged) return; // No se puede revelar una bandera

        if (firstClick) {
            generateMinesRandomly(cell.r, cell.c);
            firstClick = false;
        }

        revealCell(cell.r, cell.c, myId);
        renderBoard();

        if (cell.isMine) {
            if (window.ArcadeAudio) ArcadeAudio.sink();
            if (gameMode === 'comp') {
                notifyCompStatus('Derrota 💀');
                startSpectating();
            } else {
                endGame(false);
            }
        } else {
            if (window.ArcadeAudio) ArcadeAudio.slide();
            checkWinCondition();
        }
        if (gameMode === 'comp' && !isSpectator) sendCompSync();
    }
}

// ----------------------------------------------------
// Host maneja los movimientos Coop
// ----------------------------------------------------
function handleClientMove(playerId, x, y, action) {
    if (gameOver || (gameMode !== 'coop' && gameMode !== 'coop_free')) return;

    // Verificar turno
    if (gameMode === 'coop') {
        if (turnOrder[currentTurnIndex] !== playerId) return;
    }

    const cell = board.find(c => c.r === y && c.c === x);
    if (!cell || cell.isRevealed) return;

    if (action === 'flag') {
        cell.isFlagged = !cell.isFlagged;
        cell.flaggedBy = cell.isFlagged ? playerId : null;
        if (window.ArcadeAudio) ArcadeAudio.place();
        broadcast({ type: 'SYNC_BOARD', board: board });
        renderBoard();
        return; // No se pasa el turno al poner bandera
    }

    if (cell.isFlagged) return;

    if (firstClick) {
        generateMinesRandomly(cell.r, cell.c);
        firstClick = false;
    }

    revealCell(cell.r, cell.c, playerId);

    if (cell.isMine) {
        // En Coop, si uno toca mina, pierden todos
        if (window.ArcadeAudio) ArcadeAudio.sink();
        gameOver = true;
        revealAllMines();
        const p = players.find(p => p.id === playerId);
        const loserName = p ? p.nickname : "Alguien";
        const coopStats = calculateCoopStats();
        broadcast({ type: 'GAME_OVER_COOP', board: board, loser: loserName, stats: coopStats });
        renderBoard();
        endGame(false, loserName, coopStats);
    } else {
        if (window.ArcadeAudio) ArcadeAudio.slide();
        broadcast({ type: 'SYNC_BOARD', board: board });
        renderBoard();
        if (!checkWinConditionCoop()) {
            if (gameMode === 'coop') nextTurn();
        }
    }
}

function nextTurn() {
    currentTurnIndex = (currentTurnIndex + 1) % turnOrder.length;
    broadcast({ type: 'NEXT_TURN', turnIndex: currentTurnIndex });
    updateTurnUI();
}

function checkWinConditionCoop() {
    const won = board.every(c => c.isMine || c.isRevealed);
    if (won) {
        gameOver = true;
        const coopStats = calculateCoopStats();
        broadcast({ type: 'WIN_COOP', board: board, stats: coopStats });
        endGame(true, null, coopStats);
        return true;
    }
    return false;
}

function calculateCoopStats() {
    let stats = {};
    players.forEach(p => {
        stats[p.id] = { name: p.nickname, revealed: 0, flagsCorrect: 0, flagsWrong: 0 };
    });

    board.forEach(c => {
        if (c.isRevealed && c.revealedBy && stats[c.revealedBy]) {
            stats[c.revealedBy].revealed++;
        }
        if (c.isFlagged && c.flaggedBy && stats[c.flaggedBy]) {
            if (c.isMine) {
                stats[c.flaggedBy].flagsCorrect++;
            } else {
                stats[c.flaggedBy].flagsWrong++;
            }
        }
    });

    // Convert to array and sort by performance
    let sortedStats = Object.values(stats);
    sortedStats.sort((a, b) => (b.revealed + b.flagsCorrect) - (a.revealed + a.flagsCorrect));
    return sortedStats;
}

// ----------------------------------------------------
// Mecánicas Núcleo Buscaminas
// ----------------------------------------------------
function revealCell(r, c, playerId = null) {
    const idx = r * cols + c;
    const cell = board[idx];

    if (cell.isRevealed || cell.isFlagged) return;

    cell.isRevealed = true;
    cell.revealedBy = playerId;

    if (cell.isMine) return; // Explota

    if (cell.neighborMines === 0) {
        // Revelar adyacentes
        for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
                const nr = r + dr;
                const nc = c + dc;
                if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
                    revealCell(nr, nc, playerId);
                }
            }
        }
    }
}

function revealAllMines() {
    board.forEach(c => {
        if (c.isMine) c.isRevealed = true;
    });
}

function checkWinCondition() {
    const won = board.every(c => c.isMine || c.isRevealed);
    if (won) {
        endGame(true);
        if (gameMode === 'comp') notifyCompStatus('¡Ganador! 🏆');
    }
}

function endGame(win, extraName = null, stats = null) {
    gameOver = true;
    clearInterval(timerInterval);
    document.getElementById('spectator-controls').style.display = 'none';

    if (window.ArcadeAudio) {
        const iWon = win && (gameMode !== 'comp' || !extraName || extraName === myNickname);
        if (iWon) ArcadeAudio.victory();
        else ArcadeAudio.defeat();
    }

    const statusEl = document.getElementById('game-status');

    if (gameMode === 'comp') {
        if (win && extraName && extraName !== myNickname) {
            statusEl.innerText = `¡${extraName} ha ganado!`;
            statusEl.style.color = "var(--primary)";
        } else if (win) {
            statusEl.innerText = "¡HAS GANADO!";
            statusEl.style.color = "var(--primary)";
        } else {
            statusEl.innerText = "¡HAS PERDIDO!";
            statusEl.style.color = "var(--danger)";
        }
    } else if (gameMode === 'coop' || gameMode === 'coop_free') {
        if (win) {
            statusEl.innerText = "¡GANARON EL JUEGO!";
            statusEl.style.color = "var(--primary)";
        } else {
            statusEl.innerText = extraName ? `¡${extraName} pisó una mina!` : "¡PERDIERON!";
            statusEl.style.color = "var(--danger)";
        }
    } else {
        if (win) {
            statusEl.innerText = "¡HAS GANADO!";
            statusEl.style.color = "var(--primary)";
        } else {
            statusEl.innerText = "¡HAS PERDIDO!";
            statusEl.style.color = "var(--danger)";
        }
    }

    if (!win && !isSpectator) {
        revealAllMines();
        renderBoard();
    }

    if (gameMode === 'solo') {
        document.getElementById('btn-retry-solo').style.display = 'inline-block';
    } else {
        setTimeout(() => {
            showMultiSummary(win, extraName, stats);
        }, 2000);
    }
}

function retryGame() {
    initGameUI();
}

function showMultiSummary(win, extraName, stats) {
    document.getElementById('modal-multi-summary').classList.add('active');
    const title = document.getElementById('summary-title');
    const content = document.getElementById('summary-content');

    if (gameMode === 'coop' || gameMode === 'coop_free') {
        title.innerText = win ? "¡Victoria Cooperativa!" : "Derrota Cooperativa";

        let html = win
            ? `<p>Han logrado limpiar el campo de minas en equipo.</p><p>Tiempo: ${timeElapsed}s</p>`
            : `<p>💥 Lamentablemente <strong>${extraName || 'alguien'}</strong> pisó una mina.</p><p>Tiempo: ${timeElapsed}s</p>`;

        if (stats) {
            html += `<hr style="border-color: rgba(255,255,255,0.1); margin: 15px 0;">`;
            html += `<h4 style="margin-bottom: 10px; color: var(--secondary);">Resumen de Jugadores</h4>`;
            html += `<ul style="list-style: none; padding: 0; font-size: 0.9rem; max-height: 250px; overflow-y: auto;">`;

            stats.forEach(s => {
                html += `<li style="margin-bottom: 10px; background: rgba(0,0,0,0.3); padding: 10px; border-radius: 8px;">
                    <strong>${s.name}</strong><br>
                    <span style="color: var(--primary);">⛏️ Casillas: ${s.revealed}</span> | 
                    <span style="color: var(--accent);">🚩 Correctas: ${s.flagsCorrect}</span> | 
                    <span style="color: var(--danger);">🚩❌ Erróneas: ${s.flagsWrong}</span>
                </li>`;
            });
            html += `</ul>`;
        }
        content.innerHTML = html;
    } else if (gameMode === 'comp') {
        title.innerText = "Fin del Torneo";
        let winnerText = win && (!extraName || extraName === myNickname) ? "¡TÚ GANASTE!" : `Ganador: ${extraName}`;
        content.innerHTML = `<p>${winnerText}</p>`;
    }

    document.getElementById('btn-return-lobby').style.display = isHost ? 'inline-block' : 'none';
    document.getElementById('summary-wait-msg').style.display = isHost ? 'none' : 'block';
}

function returnToLobbyFromSummary() {
    if (isHost) {
        broadcast({ type: 'RETURN_LOBBY' });
        backToLobbyUI();
    }
}

function backToLobbyUI() {
    document.getElementById('modal-multi-summary').classList.remove('active');
    showView('view-lobby');
}

// ----------------------------------------------------
// Competitivo
// ----------------------------------------------------
function notifyCompStatus(status) {
    if (isHost) {
        updateCompStatus(myId, status);
    } else if (hostConnection) {
        hostConnection.send({ type: 'COMP_STATUS', status: status });
    }
}

function updateCompStatus(playerId, status) {
    if (!isHost) return;
    const p = players.find(p => p.id === playerId);
    if (p) p.status = status;
    broadcast({ type: 'COMP_PROGRESS', players: players });
    updateProgressUI();

    if (status.includes('Ganador')) {
        declareCompWinner(p);
        return;
    }

    const playing = players.filter(pl => pl.status === 'playing');
    if (playing.length === 1 && players.length > 1) {
        declareCompWinner(playing[0]);
    } else if (playing.length === 0 && players.length > 0) {
        declareCompWinner(null);
    }
}

function declareCompWinner(winnerPlayer) {
    gameOver = true;
    const winnerName = winnerPlayer ? winnerPlayer.nickname : "Nadie";
    broadcast({ type: 'GAME_OVER_COMP', winner: winnerName });
    endGame(true, winnerName);
}

function sendCompSync() {
    if (gameMode !== 'comp' || isSpectator) return;
    const data = {
        type: 'COMP_SYNC',
        playerId: myId,
        board: board,
        hoverIdx: currentHoverIdx,
        actionMode: actionMode
    };
    if (isHost) {
        handleCompSync(data);
    } else {
        hostConnection.send(data);
    }
}

function handleCompSync(data) {
    const p = players.find(p => p.id === data.playerId);
    if (p) p.compState = data;
    broadcast({ type: 'SPECTATOR_SYNC', syncData: data });
}

function sendHoverSync() {
    if (gameOver || isSpectator || (gameMode !== 'comp' && gameMode !== 'coop_free')) return;
    const data = {
        type: 'HOVER_SYNC',
        playerId: myId,
        hoverIdx: currentHoverIdx,
        actionMode: actionMode
    };
    if (isHost) {
        handleHoverSync(data);
    } else {
        hostConnection.send(data);
    }
}

function handleHoverSync(data) {
    broadcast(data);
    if (data.playerId !== myId) {
        processHoverSync(data);
    }
}

function processHoverSync(data) {
    playerHovers[data.playerId] = {
        hoverIdx: data.hoverIdx,
        actionMode: data.actionMode
    };
    
    if (gameMode === 'coop_free') {
        updateHoverDOM();
    } else if (gameMode === 'comp') {
        if (spectateStates[data.playerId]) {
            spectateStates[data.playerId].hoverIdx = data.hoverIdx;
            spectateStates[data.playerId].actionMode = data.actionMode;
        }
        if (isSpectator && spectatingId === data.playerId) {
            renderSpectatorBoard();
        }
    }
}

function updateHoverDOM() {
    const cells = document.querySelectorAll('#board .cell');
    if (!cells || cells.length === 0) return;

    cells.forEach((div, idx) => {
        div.classList.remove('spectator-hover');
        const cell = board[idx];
        if (!cell.isRevealed && !cell.isFlagged) {
            div.innerHTML = "";
        }
    });

    Object.keys(playerHovers).forEach(id => {
        if (id !== myId) {
            const h = playerHovers[id];
            if (h.hoverIdx >= 0 && h.hoverIdx < board.length) {
                const cell = board[h.hoverIdx];
                const div = cells[h.hoverIdx];
                if (div) {
                    div.classList.add('spectator-hover');
                    if (!cell.isRevealed) {
                        div.innerHTML = h.actionMode === 'flag' ? '<span style="opacity:0.5">🚩</span>' : '<span style="opacity:0.5">⛏️</span>';
                    }
                }
            }
        }
    });
}

function startSpectating() {
    isSpectator = true;
    gameOver = true;
    
    document.getElementById('game-status').innerText = "💀 Eliminado - Modo Espectador";
    document.getElementById('game-status').style.color = "var(--danger)";
    
    const playing = players.filter(p => p.status === 'playing' && p.id !== myId);
    if (playing.length > 0) {
        spectatingId = playing[0].id;
    }
    
    document.getElementById('spectator-controls').style.display = 'flex';
    updateSpectatorUI();
}

function prevSpectate() {
    const playing = players.filter(p => p.status === 'playing' && p.id !== myId);
    if (playing.length === 0) return;
    let idx = playing.findIndex(p => p.id === spectatingId);
    idx = (idx - 1 + playing.length) % playing.length;
    spectatingId = playing[idx].id;
    updateSpectatorUI();
}

function nextSpectate() {
    const playing = players.filter(p => p.status === 'playing' && p.id !== myId);
    if (playing.length === 0) return;
    let idx = playing.findIndex(p => p.id === spectatingId);
    idx = (idx + 1) % playing.length;
    spectatingId = playing[idx].id;
    updateSpectatorUI();
}

function updateSpectatorUI() {
    if (!isSpectator) return;
    
    let p = players.find(p => p.id === spectatingId);
    if (!p || p.status !== 'playing') {
        const playing = players.filter(pl => pl.status === 'playing' && pl.id !== myId);
        if (playing.length > 0) {
            spectatingId = playing[0].id;
            p = playing[0];
        } else {
            spectatingId = null;
        }
    }
    
    if (spectatingId && p) {
        document.getElementById('spectate-name').innerText = "Espectando a: " + p.nickname;
        if (spectateStates[spectatingId]) {
            renderSpectatorBoard();
        }
    } else {
        document.getElementById('spectate-name').innerText = "Nadie vivo";
    }
}

function renderSpectatorBoard() {
    if (!isSpectator || !spectatingId) return;
    const state = spectateStates[spectatingId];
    if (!state) return;
    
    const boardEl = document.getElementById('board');
    boardEl.innerHTML = "";
    
    state.board.forEach((cell, idx) => {
        const div = document.createElement('div');
        div.className = 'cell';
        if (cell.isRevealed) {
            div.classList.add('revealed');
            if (cell.isMine) {
                div.classList.add('mine');
                div.innerText = '💣';
            } else if (cell.neighborMines > 0) {
                div.innerText = cell.neighborMines;
                div.classList.add(`num-${cell.neighborMines}`);
            }
        } else if (cell.isFlagged) {
            div.classList.add('flag');
            div.innerText = '🚩';
        }
        
        if (idx === state.hoverIdx) {
            div.classList.add('spectator-hover');
            if (!cell.isRevealed) {
                div.innerHTML = state.actionMode === 'flag' ? '<span style="opacity:0.5">🚩</span>' : '<span style="opacity:0.5">⛏️</span>';
            }
        }
        
        boardEl.appendChild(div);
    });
    
    let fCount = state.board.filter(c => c.isFlagged).length;
    document.getElementById('mines-count').innerText = totalMines - fCount;
}

function updateProgressUI() {
    const ul = document.getElementById('progress-list');
    ul.innerHTML = "";
    players.forEach(p => {
        const li = document.createElement('li');
        li.innerText = `${p.nickname}: ${p.status === 'playing' ? 'Jugando...' : p.status}`;
        ul.appendChild(li);
    });
}

function leaveGame() {
    if (peer) {
        peer.destroy();
        peer = null;
    }
    showView('view-main');
}
