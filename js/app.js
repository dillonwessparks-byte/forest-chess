(() => {
  const SECRET_CODE = 'forestlaw';

  const BOT_META = {
    losefish: { name: 'Losefish', elo: 100, avatar: '🐟' },
    martin: { name: 'Martin', elo: 250, avatar: '👨' },
    oakley: { name: 'Oakley', elo: 900, avatar: '🌳' },
    sylvan: { name: 'Sylvan', elo: 1500, avatar: '🦉' },
    stockleaf: { name: 'Stockleaf', elo: 2400, avatar: '🌿' },
  };

  const state = {
    mode: 'local', // 'local' | 'bot' | 'online'
    botDifficulty: null,
    localColor: 'light',
    turn: 'light',
    flipped: false,
    showAttackLines: true,
    creatorUnlocked: false,
    creatorMode: false,
    creatorOverride: true,
    bookPage: 1,
    swapMode: false,
    swapFirstId: null,
    selectedPieceId: null,
    hoveredPieceId: null,
    pieces: ForestPieces.createInitialPieces(),
    captured: { light: [], dark: [] },
    customRules: { light: {}, dark: {} }, // e.g. { dark: { p: { lines: [...], hops: false } } }
    history: [],
    logs: [],
    gameOver: false,
    nextId: 100,
    botTimer: null,
  };

  // DOM References
  const forestTable = document.getElementById('forestTable');
  const piecesLayer = document.getElementById('piecesLayer');
  const attackLinesSvg = document.getElementById('attackLinesSvg');
  const offboardHint = document.getElementById('offboardHint');
  const opponentCursor = document.getElementById('opponentCursor');
  const opponentCursorLabel = document.getElementById('opponentCursorLabel');
  const forestLawBanner = document.getElementById('forestLawBanner');
  const forestLawText = document.getElementById('forestLawText');

  const topPlayerName = document.getElementById('topPlayerName');
  const topPlayerRating = document.getElementById('topPlayerRating');
  const topAvatar = document.getElementById('topAvatar');
  const topCaptured = document.getElementById('topCaptured');
  const topTurnPill = document.getElementById('topTurnPill');

  const bottomPlayerName = document.getElementById('bottomPlayerName');
  const bottomPlayerRating = document.getElementById('bottomPlayerRating');
  const bottomAvatar = document.getElementById('bottomAvatar');
  const bottomCaptured = document.getElementById('bottomCaptured');
  const bottomTurnPill = document.getElementById('bottomTurnPill');

  const gameStatusText = document.getElementById('gameStatusText');
  const movesLog = document.getElementById('movesLog');
  const linesStateLabel = document.getElementById('linesStateLabel');

  const secretCodePopover = document.getElementById('secretCodePopover');
  const secretCodeInput = document.getElementById('secretCodeInput');
  const secretCodeError = document.getElementById('secretCodeError');
  const creatorDot = document.getElementById('creatorDot');

  const rulebookWindow = document.getElementById('rulebookWindow');
  const bookPageIndicator = document.getElementById('bookPageIndicator');
  const creatorFreeMoveToggle = document.getElementById('creatorFreeMoveToggle');
  const swapPiecesBtn = document.getElementById('swapPiecesBtn');

  const alterPieceTypeSelect = document.getElementById('alterPieceTypeSelect');
  const togglePatternWindowCheck = document.getElementById('togglePatternWindowCheck');
  const bookHopsToggle = document.getElementById('bookHopsToggle');

  const patternDrawerWindow = document.getElementById('patternDrawerWindow');
  const patternWindowTitle = document.getElementById('patternWindowTitle');
  const patternCanvas = document.getElementById('patternCanvas');
  const patternCtx = patternCanvas.getContext('2d');
  const patternHopsToggle = document.getElementById('patternHopsToggle');

  const victoryModal = document.getElementById('victoryModal');
  const victoryTitle = document.getElementById('victoryTitle');
  const victoryReason = document.getElementById('victoryReason');

  // =========================================================================
  // Coordinate & Permission Helpers
  // =========================================================================
  function toVisual(x, y) {
    return state.flipped ? { x: 800 - x, y: 800 - y } : { x, y };
  }

  function toLogical(vx, vy) {
    return state.flipped ? { x: 800 - vx, y: 800 - vy } : { x: vx, y: vy };
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function isGuestOnline() {
    return state.mode === 'online' && ForestNetwork.getRole() === 'guest';
  }

  function canUseCreatorPowers() {
    return !isGuestOnline() && state.creatorUnlocked && state.creatorMode && state.creatorOverride;
  }

  function canMovePiece(piece) {
    if (state.gameOver) return false;
    if (canUseCreatorPowers()) return true;

    if (state.mode === 'online') {
      return piece.color === state.localColor && state.turn === state.localColor;
    }
    if (state.mode === 'bot') {
      return piece.color === 'light' && state.turn === 'light';
    }
    return piece.color === state.turn;
  }

  function pushHistory() {
    state.history.push({
      pieces: state.pieces.map((p) => ({ ...p })),
      captured: {
        light: state.captured.light.map((c) => ({ ...c })),
        dark: state.captured.dark.map((c) => ({ ...c })),
      },
      turn: state.turn,
      logs: state.logs.map((l) => ({ ...l })),
    });
    if (state.history.length > 30) state.history.shift();
  }

  // =========================================================================
  // Rendering
  // =========================================================================
  function renderPieces() {
    piecesLayer.innerHTML = '';

    for (const piece of state.pieces) {
      const el = document.createElement('div');
      el.className = 'chess-piece';
      if (piece.id === state.selectedPieceId) el.classList.add('selected');
      if (piece.id === state.swapFirstId) el.classList.add('swap-selected');
      if (!canMovePiece(piece) && !state.swapMode) el.classList.add('locked-piece');
      el.dataset.id = piece.id;

      const vis = toVisual(piece.x, piece.y);
      el.style.left = `${(vis.x / 800) * 100}%`;
      el.style.top = `${(vis.y / 800) * 100}%`;
      el.innerHTML = ForestPieces.getSvg(piece.type, piece.color);

      el.addEventListener('pointerdown', (e) => handlePiecePointerDown(e, piece.id));
      el.addEventListener('pointerenter', () => {
        state.hoveredPieceId = piece.id;
        renderAttackLines();
      });
      el.addEventListener('pointerleave', () => {
        if (state.hoveredPieceId === piece.id) {
          state.hoveredPieceId = null;
          renderAttackLines();
        }
      });

      piecesLayer.appendChild(el);
    }
  }

  let activeDragTracks = null;

  function renderAttackLines() {
    attackLinesSvg.innerHTML = '';

    // If dragging under normal rules, render the active sliding tracks
    if (activeDragTracks && activeDragTracks.length > 0) {
      for (const tr of activeDragTracks) {
        const p1 = toVisual(tr.x1, tr.y1);
        const p2 = toVisual(tr.x2, tr.y2);
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.setAttribute('x1', p1.x);
        line.setAttribute('y1', p1.y);
        line.setAttribute('x2', p2.x);
        line.setAttribute('y2', p2.y);
        line.setAttribute('stroke', 'rgba(245, 197, 66, 0.55)');
        line.setAttribute('stroke-width', '3.5');
        if (tr.hops) line.setAttribute('stroke-dasharray', '7 6');
        attackLinesSvg.appendChild(line);
      }
      return;
    }

    if (!state.showAttackLines) return;

    const targetId = state.selectedPieceId || state.hoveredPieceId;
    if (!targetId) return;
    const piece = state.pieces.find((p) => p.id === targetId);
    if (!piece) return;

    const { rays, targets } = ForestChessEngine.computeAttackLines(piece, state.pieces, state.customRules);

    for (const ray of rays) {
      const p1 = toVisual(ray.x1, ray.y1);
      const p2 = toVisual(ray.x2, ray.y2);
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', p1.x);
      line.setAttribute('y1', p1.y);
      line.setAttribute('x2', p2.x);
      line.setAttribute('y2', p2.y);
      line.setAttribute('stroke', ray.isEnemy ? 'rgba(235, 87, 87, 0.78)' : 'rgba(169, 223, 124, 0.48)');
      line.setAttribute('stroke-width', ray.isEnemy ? '4' : '2.5');
      if (ray.dashed || !ray.isEnemy) {
        line.setAttribute('stroke-dasharray', '8 6');
      }
      attackLinesSvg.appendChild(line);
    }

    for (const t of targets) {
      const pt = toVisual(t.x, t.y);
      const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      circle.setAttribute('cx', pt.x);
      circle.setAttribute('cy', pt.y);
      circle.setAttribute('r', t.isKing ? '34' : t.isEnemy ? '28' : '9');
      circle.setAttribute('fill', t.isEnemy ? 'rgba(235, 87, 87, 0.16)' : 'rgba(169, 223, 124, 0.25)');
      circle.setAttribute('stroke', t.isKing ? '#ff4d4d' : t.isEnemy ? '#eb5757' : 'rgba(169, 223, 124, 0.75)');
      circle.setAttribute('stroke-width', t.isKing ? '4' : '2.5');
      attackLinesSvg.appendChild(circle);
    }
  }

  function renderCapturedStrip(container, list) {
    container.innerHTML = '';
    for (const item of list) {
      const span = document.createElement('span');
      span.className = 'captured-mini';
      span.innerHTML = ForestPieces.getSvg(item.type, item.color);
      container.appendChild(span);
    }
  }

  function renderPlayerBars() {
    const bottomColor = state.flipped ? 'dark' : 'light';
    const topColor = state.flipped ? 'light' : 'dark';

    topAvatar.className = `player-avatar ${topColor === 'light' ? 'light-green-avatar' : 'dark-green-avatar'}`;
    bottomAvatar.className = `player-avatar ${bottomColor === 'light' ? 'light-green-avatar' : 'dark-green-avatar'}`;

    if (state.mode === 'bot' && state.botDifficulty) {
      const bot = BOT_META[state.botDifficulty];
      topPlayerName.textContent = `${bot.avatar} ${bot.name}`;
      topPlayerRating.textContent = `(${bot.elo})`;
      bottomPlayerName.textContent = 'You (Light Green)';
      bottomPlayerRating.textContent = '';
    } else if (state.mode === 'online') {
      const isHost = ForestNetwork.getRole() === 'host';
      bottomPlayerName.textContent = isHost ? 'You (Light Green)' : 'You (Dark Green)';
      bottomPlayerRating.textContent = isHost ? 'Host' : 'Guest';
      topPlayerName.textContent = isHost ? 'Friend (Dark Green)' : 'Host (Light Green)';
      topPlayerRating.textContent = '';
    } else {
      topPlayerName.textContent = topColor === 'dark' ? 'Dark Green' : 'Light Green';
      topPlayerRating.textContent = 'Pass & Play';
      bottomPlayerName.textContent = bottomColor === 'light' ? 'Light Green' : 'Dark Green';
      bottomPlayerRating.textContent = 'Pass & Play';
    }

    topAvatar.textContent = topColor === 'light' ? 'L' : 'D';
    bottomAvatar.textContent = bottomColor === 'light' ? 'L' : 'D';

    renderCapturedStrip(topCaptured, state.captured[topColor]);
    renderCapturedStrip(bottomCaptured, state.captured[bottomColor]);

    const topActive = state.turn === topColor && !state.gameOver;
    const bottomActive = state.turn === bottomColor && !state.gameOver;
    topTurnPill.className = `turn-pill${topActive ? ' active' : ''}`;
    topTurnPill.textContent = topActive ? 'To Move' : 'Waiting';
    bottomTurnPill.className = `turn-pill${bottomActive ? ' active' : ''}`;
    bottomTurnPill.textContent = bottomActive ? 'To Move' : 'Waiting';

    const turnLabel = state.turn === 'light' ? 'Light Green' : 'Dark Green';
    const modeLabel =
      state.mode === 'bot'
        ? `vs ${BOT_META[state.botDifficulty]?.name || 'Bot'}`
        : state.mode === 'online'
        ? 'Online Match'
        : 'Pass & Play';
    gameStatusText.textContent = state.gameOver
      ? 'Game Over'
      : `${modeLabel} — ${turnLabel} to move`;
  }

  function renderLogs() {
    if (state.logs.length === 0) {
      movesLog.innerHTML = '<div class="log-empty">No moves yet. Pick up a piece and drop it anywhere.</div>';
      return;
    }
    movesLog.innerHTML = '';
    state.logs.forEach((entry, idx) => {
      const div = document.createElement('div');
      div.className = `log-entry${entry.isLaw ? ' law-entry' : ''}`;
      div.innerHTML = `<span>${idx + 1}. ${escapeHtml(entry.text)}</span><span>${entry.tag || ''}</span>`;
      movesLog.appendChild(div);
    });
    movesLog.scrollTop = movesLog.scrollHeight;
  }

  function escapeHtml(str) {
    return str.replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[ch]));
  }

  function renderAll() {
    renderPieces();
    renderAttackLines();
    renderPlayerBars();
    renderLogs();
  }

  // =========================================================================
  // Drag & Drop (Free-Move for Creator, Line-Sliding + Collision for Normal)
  // =========================================================================
  let dragState = null;

  function handlePiecePointerDown(e, pieceId) {
    // Handle Swap Two Pieces cheat mode
    if (state.swapMode && !isGuestOnline() && state.creatorUnlocked) {
      e.preventDefault();
      if (!state.swapFirstId) {
        state.swapFirstId = pieceId;
        renderPieces();
        return;
      }
      if (state.swapFirstId !== pieceId) {
        const p1 = state.pieces.find((p) => p.id === state.swapFirstId);
        const p2 = state.pieces.find((p) => p.id === pieceId);
        if (p1 && p2) {
          pushHistory();
          [p1.x, p2.x] = [p2.x, p1.x];
          [p1.y, p2.y] = [p2.y, p1.y];
          ForestAudio.playDrop(false);
          addLog(`Swapped ${ForestPieces.PIECE_NAMES[p1.type]} & ${ForestPieces.PIECE_NAMES[p2.type]}`, 'LAW', true);
          syncAndRender();
        }
      }
      state.swapMode = false;
      state.swapFirstId = null;
      swapPiecesBtn.classList.remove('active-swap');
      swapPiecesBtn.textContent = 'Swap Two Pieces (Click 2 on Board)';
      renderPieces();
      return;
    }

    startDrag(e, pieceId);
  }

  function startDrag(e, pieceId) {
    const piece = state.pieces.find((p) => p.id === pieceId);
    if (!piece) return;

    state.selectedPieceId = pieceId;
    renderAttackLines();

    if (!canMovePiece(piece)) {
      renderPieces();
      return;
    }

    e.preventDefault();
    const el = piecesLayer.querySelector(`[data-id="${pieceId}"]`);
    if (!el) return;

    const freeMove = canUseCreatorPowers();
    const tracks = freeMove ? null : ForestChessEngine.getMovementTracks(piece, state.pieces, state.customRules);
    activeDragTracks = tracks;

    ForestAudio.playPickup();
    el.classList.add('dragging');
    el.setPointerCapture(e.pointerId);

    const rect = forestTable.getBoundingClientRect();
    dragState = {
      pieceId,
      el,
      rect,
      pointerId: e.pointerId,
      startX: piece.x,
      startY: piece.y,
      freeMove,
      tracks,
    };

    renderAttackLines();
  }

  function moveDrag(e) {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const { rect, el, pieceId, startX, startY, freeMove, tracks } = dragState;
    const vx = ((e.clientX - rect.left) / rect.width) * 800;
    const vy = ((e.clientY - rect.top) / rect.height) * 800;
    const logical = toLogical(vx, vy);

    const piece = state.pieces.find((p) => p.id === pieceId);
    if (!piece) return;

    if (freeMove) {
      el.style.left = `${(vx / 800) * 100}%`;
      el.style.top = `${(vy / 800) * 100}%`;
      const isOff = vx < -25 || vx > 825 || vy < -25 || vy > 825;
      offboardHint.classList.toggle('visible', isOff);
      piece.x = logical.x;
      piece.y = logical.y;
    } else {
      const constrained = ForestChessEngine.constrainToTracks(
        startX,
        startY,
        logical.x,
        logical.y,
        tracks,
        piece,
        state.pieces
      );
      piece.x = constrained.x;
      piece.y = constrained.y;
      const vis = toVisual(piece.x, piece.y);
      el.style.left = `${(vis.x / 800) * 100}%`;
      el.style.top = `${(vis.y / 800) * 100}%`;
    }
  }

  function endDrag(e) {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const { rect, el, pieceId, startX, startY, freeMove } = dragState;
    dragState = null;
    activeDragTracks = null;

    el.classList.remove('dragging');
    offboardHint.classList.remove('visible');

    const vx = ((e.clientX - rect.left) / rect.width) * 800;
    const vy = ((e.clientY - rect.top) / rect.height) * 800;
    const logical = toLogical(vx, vy);

    const pieceIdx = state.pieces.findIndex((p) => p.id === pieceId);
    if (pieceIdx === -1) return;
    const piece = state.pieces[pieceIdx];

    // Snapshot before committing move
    const prevSnapshot = {
      pieces: state.pieces.map((p) => (p.id === piece.id ? { ...p, x: startX, y: startY } : { ...p })),
      captured: {
        light: state.captured.light.map((c) => ({ ...c })),
        dark: state.captured.dark.map((c) => ({ ...c })),
      },
      turn: state.turn,
      logs: state.logs.map((l) => ({ ...l })),
    };

    // Off-board removal (only in Free-Move Creator mode)
    if (freeMove && (vx < -25 || vx > 825 || vy < -25 || vy > 825)) {
      state.history.push(prevSnapshot);
      state.pieces.splice(pieceIdx, 1);
      state.selectedPieceId = null;
      ForestAudio.playDrop(true);
      triggerTableThud();
      addLog(`Removed ${colorLabel(piece.color)} ${ForestPieces.PIECE_NAMES[piece.type]} off the table`, 'OFF');
      advanceTurnAfterMove(piece);
      syncAndRender();
      maybeTriggerBot();
      return;
    }

    if (freeMove) {
      piece.x = clamp(logical.x, 30, 770);
      piece.y = clamp(logical.y, 30, 770);
    } else {
      // Under normal rules, if piece didn't actually move (> 8px), cancel cleanly
      if (Math.hypot(piece.x - startX, piece.y - startY) < 8) {
        piece.x = startX;
        piece.y = startY;
        renderAll();
        return;
      }
    }

    state.history.push(prevSnapshot);

    // Check capture on drop
    let capturedPiece = null;
    for (let i = 0; i < state.pieces.length; i++) {
      const other = state.pieces[i];
      if (other.id === piece.id || other.color === piece.color) continue;
      if (Math.hypot(other.x - piece.x, other.y - piece.y) <= 44) {
        capturedPiece = other;
        state.pieces.splice(i, 1);
        break;
      }
    }

    ForestAudio.playDrop(Boolean(capturedPiece));
    triggerTableThud();

    if (capturedPiece) {
      state.captured[piece.color].push({ type: capturedPiece.type, color: capturedPiece.color });
      addLog(
        `${colorLabel(piece.color)} ${ForestPieces.PIECE_NAMES[piece.type]} captured ${ForestPieces.PIECE_NAMES[capturedPiece.type]}`,
        'CAP'
      );
      if (capturedPiece.type === 'k') {
        const winner = piece.color === 'light' ? 'Light Green' : 'Dark Green';
        endGame(`${winner} Won!`, 'by King Capture');
        syncAndRender();
        return;
      }
    } else {
      addLog(`Moved ${colorLabel(piece.color)} ${ForestPieces.PIECE_NAMES[piece.type]}`, '');
    }

    advanceTurnAfterMove(piece);
    syncAndRender();
    maybeTriggerBot();
  }

  window.addEventListener('pointermove', moveDrag);
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);

  function advanceTurnAfterMove(movedPiece) {
    if (canUseCreatorPowers()) {
      if (state.turn === 'dark' && movedPiece.color === 'dark') {
        state.turn = 'light';
      }
      return;
    }
    state.turn = state.turn === 'light' ? 'dark' : 'light';
  }

  function triggerTableThud() {
    forestTable.classList.remove('table-thud');
    void forestTable.offsetWidth;
    forestTable.classList.add('table-thud');
  }

  function colorLabel(c) {
    return c === 'light' ? 'Light' : 'Dark';
  }

  function addLog(text, tag = '', isLaw = false) {
    state.logs.push({ text, tag, isLaw });
    if (state.logs.length > 80) state.logs.shift();
  }

  // =========================================================================
  // Bot Loop (5 Difficulty Levels)
  // =========================================================================
  function maybeTriggerBot() {
    if (state.mode !== 'bot' || state.gameOver || state.turn !== 'dark') return;
    clearTimeout(state.botTimer);

    const delay = state.botDifficulty === 'stockleaf' ? 520 : 380;
    state.botTimer = setTimeout(() => {
      if (state.mode !== 'bot' || state.gameOver || state.turn !== 'dark') return;

      const move = ForestChessEngine.pickBotMove(state.pieces, 'dark', state.botDifficulty);
      if (!move) {
        addLog('Bot has no moves!', 'BOT');
        state.turn = 'light';
        renderAll();
        return;
      }

      const piece = state.pieces.find((p) => p.id === move.pieceId);
      if (!piece) return;

      pushHistory();

      const el = piecesLayer.querySelector(`[data-id="${piece.id}"]`);
      if (el) {
        el.classList.add('bot-animating');
        const vis = toVisual(move.toX, move.toY);
        el.style.left = `${(vis.x / 800) * 100}%`;
        el.style.top = `${(vis.y / 800) * 100}%`;
      }

      setTimeout(() => {
        piece.x = move.toX;
        piece.y = move.toY;
        if (move.promo) piece.type = move.promo;

        let captured = null;
        for (let i = 0; i < state.pieces.length; i++) {
          const other = state.pieces[i];
          if (other.id !== piece.id && other.color !== piece.color && Math.hypot(other.x - piece.x, other.y - piece.y) <= 46) {
            captured = other;
            state.pieces.splice(i, 1);
            break;
          }
        }

        ForestAudio.playDrop(Boolean(captured));
        triggerTableThud();

        const botName = BOT_META[state.botDifficulty]?.name || 'Bot';
        if (captured) {
          state.captured.dark.push({ type: captured.type, color: captured.color });
          addLog(`${botName}: ${move.fromSq}→${move.toSq} (captured ${ForestPieces.PIECE_NAMES[captured.type]})`, 'BOT');
          if (captured.type === 'k') {
            endGame('Dark Green Won!', `by ${botName} (Checkmate / King Capture)`);
            renderAll();
            return;
          }
        } else {
          addLog(`${botName}: ${move.fromSq}→${move.toSq}`, 'BOT');
        }

        state.turn = 'light';
        renderAll();
      }, 280);
    }, delay);
  }

  // =========================================================================
  // Online Sync & Live Cursor
  // =========================================================================
  function syncAndRender() {
    renderAll();
    if (state.mode === 'online' && ForestNetwork.isConnected()) {
      ForestNetwork.send({
        type: 'state_sync',
        pieces: state.pieces,
        captured: state.captured,
        customRules: state.customRules,
        turn: state.turn,
        logs: state.logs,
        gameOver: state.gameOver,
      });
    }
  }

  let lastCursorSent = 0;
  forestTable.addEventListener('pointermove', (e) => {
    if (state.mode !== 'online' || !ForestNetwork.isConnected()) return;
    const now = performance.now();
    if (now - lastCursorSent < 40) return;
    lastCursorSent = now;

    const rect = forestTable.getBoundingClientRect();
    const vx = ((e.clientX - rect.left) / rect.width) * 800;
    const vy = ((e.clientY - rect.top) / rect.height) * 800;
    const logical = toLogical(vx, vy);
    ForestNetwork.send({ type: 'cursor', x: logical.x, y: logical.y });
  });

  forestTable.addEventListener('pointerleave', () => {
    if (state.mode === 'online' && ForestNetwork.isConnected()) {
      ForestNetwork.send({ type: 'cursor_hide' });
    }
  });

  ForestNetwork.setHandlers({
    onStatus: (msg) => {
      document.getElementById('networkStatus').textContent = msg;
    },
    onConnected: (role) => {
      state.mode = 'online';
      state.localColor = role === 'host' ? 'light' : 'dark';
      state.flipped = role === 'guest';
      opponentCursorLabel.textContent = role === 'host' ? 'Friend' : 'Host';

      if (role === 'guest') {
        state.creatorUnlocked = false;
        state.creatorMode = false;
        rulebookWindow.classList.add('hidden');
        patternDrawerWindow.classList.add('hidden');
        secretCodePopover.classList.add('hidden');
        creatorDot.classList.remove('creator-on');
      } else {
        document.getElementById('hostWaitText').textContent = 'Friend joined! Game is live.';
        ForestNetwork.send({
          type: 'state_sync',
          pieces: state.pieces,
          captured: state.captured,
          customRules: state.customRules,
          turn: state.turn,
          logs: state.logs,
          gameOver: state.gameOver,
        });
      }
      renderAll();
    },
    onDisconnected: () => {
      opponentCursor.classList.add('hidden');
      renderPlayerBars();
    },
    onMessage: (data) => {
      if (data.type === 'state_sync') {
        state.pieces = data.pieces;
        state.captured = data.captured;
        if (data.customRules) state.customRules = data.customRules;
        state.turn = data.turn;
        state.logs = data.logs;
        state.gameOver = data.gameOver;
        ForestAudio.playDrop(false);
        renderAll();
      } else if (data.type === 'cursor') {
        const vis = toVisual(data.x, data.y);
        opponentCursor.classList.remove('hidden');
        opponentCursor.style.left = `${(vis.x / 800) * 100}%`;
        opponentCursor.style.top = `${(vis.y / 800) * 100}%`;
      } else if (data.type === 'cursor_hide') {
        opponentCursor.classList.add('hidden');
      } else if (data.type === 'forest_law') {
        showForestLawBanner(data.text);
      } else if (data.type === 'victory') {
        endGame(data.title, data.reason, false);
      } else if (data.type === 'reset') {
        resetBoard(false);
      }
    },
  });

  // =========================================================================
  // Secret Code Unlock & Draggable Floating Rulebook
  // =========================================================================
  document.getElementById('secretCreatorBtn').addEventListener('click', () => {
    if (isGuestOnline()) return;
    if (state.creatorUnlocked) {
      state.creatorMode = !state.creatorMode;
      rulebookWindow.classList.toggle('hidden', !state.creatorMode);
      creatorDot.classList.toggle('creator-on', state.creatorMode);
      renderPieces();
      return;
    }
    secretCodePopover.classList.toggle('hidden');
    secretCodeError.classList.add('hidden');
    if (!secretCodePopover.classList.contains('hidden')) {
      secretCodeInput.value = '';
      secretCodeInput.focus();
    }
  });

  function tryUnlockSecretCode() {
    const val = secretCodeInput.value.trim().toLowerCase();
    if (val === SECRET_CODE) {
      state.creatorUnlocked = true;
      state.creatorMode = true;
      secretCodePopover.classList.add('hidden');
      rulebookWindow.classList.remove('hidden');
      creatorDot.classList.add('creator-on');
      ForestAudio.playLawChime();
      renderPieces();
    } else {
      secretCodeError.classList.remove('hidden');
    }
  }

  document.getElementById('secretCodeSubmitBtn').addEventListener('click', tryUnlockSecretCode);
  secretCodeInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') tryUnlockSecretCode();
    if (e.key === 'Escape') secretCodePopover.classList.add('hidden');
  });

  document.getElementById('closeRulebookBtn').addEventListener('click', () => {
    state.creatorMode = false;
    rulebookWindow.classList.add('hidden');
    creatorDot.classList.remove('creator-on');
    renderPieces();
  });

  function setBookPage(pageNum) {
    state.bookPage = clamp(pageNum, 1, 4);
    bookPageIndicator.textContent = `Page ${state.bookPage} / 4`;
    document.querySelectorAll('.book-page').forEach((p) => {
      p.classList.toggle('active', Number(p.dataset.page) === state.bookPage);
    });
    document.querySelectorAll('.b-dot').forEach((d) => {
      d.classList.toggle('active', Number(d.dataset.page) === state.bookPage);
    });
    document.getElementById('bookPrevBtn').disabled = state.bookPage === 1;
    document.getElementById('bookNextBtn').disabled = state.bookPage === 4;
  }

  document.getElementById('bookPrevBtn').addEventListener('click', () => setBookPage(state.bookPage - 1));
  document.getElementById('bookNextBtn').addEventListener('click', () => setBookPage(state.bookPage + 1));
  document.querySelectorAll('.b-dot').forEach((dot) => {
    dot.addEventListener('click', () => setBookPage(Number(dot.dataset.page)));
  });

  // Make floating windows draggable
  function makeWindowDraggable(winEl, handleEl) {
    let winDrag = null;
    handleEl.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      e.preventDefault();
      const rect = winEl.getBoundingClientRect();
      winDrag = { offsetX: e.clientX - rect.left, offsetY: e.clientY - rect.top };
      winEl.style.right = 'auto';
      winEl.style.left = `${rect.left}px`;
      winEl.style.top = `${rect.top}px`;
    });
    window.addEventListener('pointermove', (e) => {
      if (!winDrag) return;
      winEl.style.left = `${clamp(e.clientX - winDrag.offsetX, 0, window.innerWidth - 120)}px`;
      winEl.style.top = `${clamp(e.clientY - winDrag.offsetY, 0, window.innerHeight - 60)}px`;
    });
    window.addEventListener('pointerup', () => {
      winDrag = null;
    });
  }

  makeWindowDraggable(rulebookWindow, document.getElementById('rulebookDragHandle'));
  makeWindowDraggable(patternDrawerWindow, document.getElementById('patternDragHandle'));

  // =========================================================================
  // Rulebook Cheats (Pages 1–4)
  // =========================================================================
  creatorFreeMoveToggle.addEventListener('change', (e) => {
    state.creatorOverride = e.target.checked;
    renderPieces();
  });

  document.getElementById('forcePassTurnBtn').addEventListener('click', () => {
    if (!state.creatorUnlocked || isGuestOnline()) return;
    pushHistory();
    state.turn = state.turn === 'light' ? 'dark' : 'light';
    addLog('Turn passed by Forest Law', 'LAW', true);
    syncAndRender();
    maybeTriggerBot();
  });

  document.getElementById('undoOpponentBtn').addEventListener('click', () => {
    if (!state.creatorUnlocked || isGuestOnline() || state.history.length === 0) return;
    const prev = state.history.pop();
    state.pieces = prev.pieces;
    state.captured = prev.captured;
    state.turn = prev.turn;
    state.logs = prev.logs;
    state.gameOver = false;
    addLog('Opponent move undone by Forest Law', 'LAW', true);
    ForestAudio.playLawChime();
    syncAndRender();
  });

  document.getElementById('spawnPieceBtn').addEventListener('click', () => {
    if (!state.creatorUnlocked || isGuestOnline()) return;
    pushHistory();
    const color = document.getElementById('spawnColorSelect').value;
    const type = document.getElementById('spawnTypeSelect').value;
    state.pieces.push({
      id: `p_${state.nextId++}`,
      type,
      color,
      x: 370 + (Math.random() - 0.5) * 80,
      y: 370 + (Math.random() - 0.5) * 80,
    });
    ForestAudio.playDrop(false);
    addLog(`Spawned ${colorLabel(color)} ${ForestPieces.PIECE_NAMES[type]}`, 'LAW', true);
    syncAndRender();
  });

  document.getElementById('transformPieceBtn').addEventListener('click', () => {
    if (!state.creatorUnlocked || isGuestOnline()) return;
    const piece = state.pieces.find((p) => p.id === state.selectedPieceId);
    if (!piece) {
      showForestLawBanner('Click a piece on the board first to transform it!');
      return;
    }
    pushHistory();
    const newType = document.getElementById('transformTypeSelect').value;
    const oldName = ForestPieces.PIECE_NAMES[piece.type];
    piece.type = newType;
    ForestAudio.playLawChime();
    addLog(`Transformed ${oldName} into ${ForestPieces.PIECE_NAMES[newType]}`, 'LAW', true);
    syncAndRender();
  });

  swapPiecesBtn.addEventListener('click', () => {
    if (!state.creatorUnlocked || isGuestOnline()) return;
    state.swapMode = !state.swapMode;
    state.swapFirstId = null;
    swapPiecesBtn.classList.toggle('active-swap', state.swapMode);
    swapPiecesBtn.textContent = state.swapMode
      ? 'Click 2 Pieces on Board... (Cancel)'
      : 'Swap Two Pieces (Click 2 on Board)';
    renderPieces();
  });

  document.getElementById('declareVictoryBtn').addEventListener('click', () => {
    if (!state.creatorUnlocked || isGuestOnline()) return;
    endGame('Light Green Won!', 'by Creator’s Decree (Forest Law)');
  });

  document.getElementById('announceLawBtn').addEventListener('click', () => {
    if (!state.creatorUnlocked || isGuestOnline()) return;
    const input = document.getElementById('forestLawInput');
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    showForestLawBanner(text);
    addLog(`Forest Law: "${text}"`, 'LAW', true);
    if (state.mode === 'online' && ForestNetwork.isConnected()) {
      ForestNetwork.send({ type: 'forest_law', text });
    }
    syncAndRender();
  });

  // =========================================================================
  // Movement & Attack Pattern Drawing Window (Page 3)
  // =========================================================================
  const PATTERN_SCALE = 2.5; // 1px on 240x240 canvas = 2.5 board units
  let patternMode = 'move'; // 'move' | 'attack'
  let draftMoveLines = [];
  let draftAttackLines = [];
  let currentStroke = null;
  const patternHintText = document.getElementById('patternHintText');

  function setPatternMode(mode) {
    patternMode = mode === 'attack' ? 'attack' : 'move';
    document.querySelectorAll('[data-pmode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.pmode === patternMode);
    });
    const type = alterPieceTypeSelect.value;
    const name = ForestPieces.PIECE_NAMES[type];
    patternWindowTitle.textContent =
      patternMode === 'move' ? `Draw Move: Opponent ${name}` : `Draw Attack: Opponent ${name}`;
    patternHintText.textContent =
      patternMode === 'move'
        ? 'Click & drag from the center to draw how this piece moves (Gold).'
        : 'Click & drag from the center to draw where this piece can attack/capture (Red).';

    const existing = state.customRules.dark[type]?.[patternMode];
    const hops = existing ? Boolean(existing.hops) : false;
    bookHopsToggle.checked = hops;
    patternHopsToggle.checked = hops;
    redrawPatternCanvas();
  }

  document.querySelectorAll('[data-pmode]').forEach((btn) => {
    btn.addEventListener('click', () => setPatternMode(btn.dataset.pmode));
  });

  function loadPatternDraftForSelectedType() {
    const type = alterPieceTypeSelect.value;
    const rule = state.customRules.dark[type] || {};
    draftMoveLines = rule.move ? rule.move.lines.map((l) => ({ ...l })) : [];
    draftAttackLines = rule.attack ? rule.attack.lines.map((l) => ({ ...l })) : [];
    setPatternMode(patternMode);
  }

  function drawLineSet(lines, color, alpha = 1) {
    const cx = patternCanvas.width / 2;
    const cy = patternCanvas.height / 2;
    patternCtx.save();
    patternCtx.globalAlpha = alpha;
    patternCtx.strokeStyle = color;
    patternCtx.fillStyle = color;
    patternCtx.lineWidth = 3;
    patternCtx.lineCap = 'round';
    for (const seg of lines) {
      const x1 = cx + seg.dx1 / PATTERN_SCALE;
      const y1 = cy + seg.dy1 / PATTERN_SCALE;
      const x2 = cx + seg.dx2 / PATTERN_SCALE;
      const y2 = cy + seg.dy2 / PATTERN_SCALE;
      patternCtx.beginPath();
      patternCtx.moveTo(x1, y1);
      patternCtx.lineTo(x2, y2);
      patternCtx.stroke();

      patternCtx.beginPath();
      patternCtx.arc(x2, y2, 4, 0, Math.PI * 2);
      patternCtx.fill();
    }
    patternCtx.restore();
  }

  function redrawPatternCanvas() {
    const w = patternCanvas.width;
    const h = patternCanvas.height;
    const cx = w / 2;
    const cy = h / 2;

    patternCtx.clearRect(0, 0, w, h);
    patternCtx.fillStyle = '#253c1e';
    patternCtx.fillRect(0, 0, w, h);

    // Subtle concentric distance rings (1 square = 40px on canvas = 100 board units)
    patternCtx.strokeStyle = 'rgba(163, 217, 119, 0.16)';
    patternCtx.lineWidth = 1;
    [40, 80, 120].forEach((r) => {
      patternCtx.beginPath();
      patternCtx.arc(cx, cy, r, 0, Math.PI * 2);
      patternCtx.stroke();
    });

    // Crosshair
    patternCtx.beginPath();
    patternCtx.moveTo(cx, 0);
    patternCtx.lineTo(cx, h);
    patternCtx.moveTo(0, cy);
    patternCtx.lineTo(w, cy);
    patternCtx.stroke();

    // Center piece marker
    patternCtx.fillStyle = '#1f4925';
    patternCtx.strokeStyle = '#a3d977';
    patternCtx.lineWidth = 2;
    patternCtx.beginPath();
    patternCtx.arc(cx, cy, 12, 0, Math.PI * 2);
    patternCtx.fill();
    patternCtx.stroke();

    // Draw inactive layer faintly in background, active layer bright
    if (patternMode === 'move') {
      drawLineSet(draftAttackLines, '#eb5757', 0.28);
      const active = currentStroke ? [...draftMoveLines, currentStroke] : draftMoveLines;
      drawLineSet(active, '#f5c542', 1);
    } else {
      drawLineSet(draftMoveLines, '#f5c542', 0.28);
      const active = currentStroke ? [...draftAttackLines, currentStroke] : draftAttackLines;
      drawLineSet(active, '#eb5757', 1);
    }
  }

  patternCanvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const rect = patternCanvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const cx = patternCanvas.width / 2;
    const cy = patternCanvas.height / 2;
    const distCenter = Math.hypot(px - cx, py - cy);
    const sx = distCenter < 22 ? 0 : (px - cx) * PATTERN_SCALE;
    const sy = distCenter < 22 ? 0 : (py - cy) * PATTERN_SCALE;
    currentStroke = { dx1: sx, dy1: sy, dx2: sx, dy2: sy };
    patternCanvas.setPointerCapture(e.pointerId);
    redrawPatternCanvas();
  });

  patternCanvas.addEventListener('pointermove', (e) => {
    if (!currentStroke) return;
    const rect = patternCanvas.getBoundingClientRect();
    const cx = patternCanvas.width / 2;
    const cy = patternCanvas.height / 2;
    currentStroke.dx2 = clamp((e.clientX - rect.left - cx) * PATTERN_SCALE, -300, 300);
    currentStroke.dy2 = clamp((e.clientY - rect.top - cy) * PATTERN_SCALE, -300, 300);
    redrawPatternCanvas();
  });

  patternCanvas.addEventListener('pointerup', () => {
    if (!currentStroke) return;
    if (Math.hypot(currentStroke.dx2 - currentStroke.dx1, currentStroke.dy2 - currentStroke.dy1) > 15) {
      if (patternMode === 'move') draftMoveLines.push(currentStroke);
      else draftAttackLines.push(currentStroke);
    }
    currentStroke = null;
    redrawPatternCanvas();
  });

  alterPieceTypeSelect.addEventListener('change', loadPatternDraftForSelectedType);

  togglePatternWindowCheck.addEventListener('change', (e) => {
    patternDrawerWindow.classList.toggle('hidden', !e.target.checked);
    if (e.target.checked) loadPatternDraftForSelectedType();
  });

  document.getElementById('closePatternBtn').addEventListener('click', () => {
    patternDrawerWindow.classList.add('hidden');
    togglePatternWindowCheck.checked = false;
  });

  function syncHopsToggles(val) {
    bookHopsToggle.checked = val;
    patternHopsToggle.checked = val;
    const type = alterPieceTypeSelect.value;
    if (state.customRules.dark[type]?.[patternMode]) {
      state.customRules.dark[type][patternMode].hops = val;
      syncAndRender();
    }
  }
  bookHopsToggle.addEventListener('change', (e) => syncHopsToggles(e.target.checked));
  patternHopsToggle.addEventListener('change', (e) => syncHopsToggles(e.target.checked));

  document.getElementById('clearPatternBtn').addEventListener('click', () => {
    if (patternMode === 'move') draftMoveLines = [];
    else draftAttackLines = [];
    redrawPatternCanvas();
  });

  function resetPieceRule() {
    const type = alterPieceTypeSelect.value;
    delete state.customRules.dark[type];
    draftMoveLines = [];
    draftAttackLines = [];
    bookHopsToggle.checked = false;
    patternHopsToggle.checked = false;
    redrawPatternCanvas();
    addLog(`Restored normal move & attack for Opponent ${ForestPieces.PIECE_NAMES[type]}`, 'LAW', true);
    syncAndRender();
  }

  document.getElementById('resetPieceRuleBtn').addEventListener('click', resetPieceRule);
  document.getElementById('resetPatternBtn').addEventListener('click', resetPieceRule);

  document.getElementById('applyPatternBtn').addEventListener('click', () => {
    const type = alterPieceTypeSelect.value;
    if (!state.customRules.dark[type]) {
      state.customRules.dark[type] = { move: null, attack: null };
    }

    const activeLines = patternMode === 'move' ? draftMoveLines : draftAttackLines;
    // Note: if Attack is explicitly applied with 0 lines, that disables attacking!
    // If Move is applied with 0 lines, restore normal move.
    if (patternMode === 'move' && activeLines.length === 0) {
      state.customRules.dark[type].move = null;
    } else {
      state.customRules.dark[type][patternMode] = {
        lines: activeLines.map((l) => ({ ...l })),
        hops: patternHopsToggle.checked,
      };
    }

    if (!state.customRules.dark[type].move && !state.customRules.dark[type].attack) {
      delete state.customRules.dark[type];
    }

    const name = ForestPieces.PIECE_NAMES[type];
    const actionWord = patternMode === 'move' ? 'movement' : 'attack pattern';
    const msg = `New Rule: Opponent ${name}s now have a custom ${actionWord}!`;
    showForestLawBanner(msg);
    addLog(`Altered Opponent ${name} ${actionWord}${patternHopsToggle.checked ? ' (Hops)' : ''}`, 'LAW', true);
    if (state.mode === 'online' && ForestNetwork.isConnected()) {
      ForestNetwork.send({ type: 'forest_law', text: msg });
    }
    syncAndRender();
  });

  // =========================================================================
  // Forest Law Banner, Victory & Reset
  // =========================================================================
  let lawTimer = null;
  function showForestLawBanner(text) {
    forestLawText.textContent = text;
    forestLawBanner.classList.remove('hidden');
    ForestAudio.playLawChime();
    clearTimeout(lawTimer);
    lawTimer = setTimeout(() => {
      forestLawBanner.classList.add('hidden');
    }, 5500);
  }

  function endGame(title, reason, broadcast = true) {
    state.gameOver = true;
    victoryTitle.textContent = title;
    victoryReason.textContent = reason;
    victoryModal.classList.remove('hidden');
    ForestAudio.playVictory();

    if (broadcast && state.mode === 'online' && ForestNetwork.isConnected()) {
      ForestNetwork.send({ type: 'victory', title, reason });
    }
  }

  function resetBoard(broadcast = true) {
    clearTimeout(state.botTimer);
    state.pieces = ForestPieces.createInitialPieces();
    state.captured = { light: [], dark: [] };
    state.customRules = { light: {}, dark: {} };
    state.history = [];
    state.logs = [];
    state.turn = 'light';
    state.gameOver = false;
    state.selectedPieceId = null;
    state.swapMode = false;
    state.swapFirstId = null;
    victoryModal.classList.add('hidden');
    renderAll();

    if (broadcast && state.mode === 'online' && ForestNetwork.isConnected()) {
      ForestNetwork.send({ type: 'reset' });
    }
  }

  // =========================================================================
  // Navigation Tabs, Bots & Online Room Buttons
  // =========================================================================
  function switchTab(tabName) {
    document.querySelectorAll('.panel-tab').forEach((t) => {
      t.classList.toggle('active', t.dataset.panel === tabName);
    });
    document.querySelectorAll('.tab-pane').forEach((p) => {
      p.classList.toggle('active', p.id === `pane-${tabName}`);
    });
    document.querySelectorAll('.nav-btn[data-tab]').forEach((n) => {
      n.classList.toggle('active', n.dataset.tab === tabName);
    });
  }

  document.querySelectorAll('.panel-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.panel));
  });
  document.querySelectorAll('.nav-btn[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  document.getElementById('quickOnlineBtn').addEventListener('click', () => switchTab('online'));
  document.getElementById('quickBotsBtn').addEventListener('click', () => switchTab('bots'));
  document.getElementById('localPassBtn').addEventListener('click', () => {
    ForestNetwork.disconnect();
    state.mode = 'local';
    state.botDifficulty = null;
    state.flipped = false;
    document.querySelectorAll('.bot-card').forEach((c) => c.classList.remove('active-bot'));
    resetBoard(false);
  });

  document.querySelectorAll('.bot-card').forEach((card) => {
    card.addEventListener('click', () => {
      ForestNetwork.disconnect();
      const diff = card.dataset.bot;
      state.mode = 'bot';
      state.botDifficulty = diff;
      state.localColor = 'light';
      state.flipped = false;
      document.querySelectorAll('.bot-card').forEach((c) => c.classList.toggle('active-bot', c === card));
      resetBoard(false);
      switchTab('moves');
    });
  });

  document.getElementById('createRoomBtn').addEventListener('click', () => {
    const code = ForestNetwork.createRoom();
    if (!code) return;
    document.getElementById('roomShareBox').classList.remove('hidden');
    document.getElementById('roomCodeDisplay').value = code;
    const url = new URL(window.location.href);
    url.searchParams.set('room', code);
    document.getElementById('inviteLinkDisplay').value = url.toString();
  });

  document.getElementById('copyCodeBtn').addEventListener('click', () => {
    navigator.clipboard?.writeText(document.getElementById('roomCodeDisplay').value);
  });

  document.getElementById('copyLinkBtn').addEventListener('click', () => {
    navigator.clipboard?.writeText(document.getElementById('inviteLinkDisplay').value);
  });

  document.getElementById('joinRoomBtn').addEventListener('click', () => {
    const code = document.getElementById('joinCodeInput').value;
    if (code) ForestNetwork.joinRoom(code);
  });

  document.getElementById('toggleLinesBtn').addEventListener('click', () => {
    state.showAttackLines = !state.showAttackLines;
    linesStateLabel.textContent = state.showAttackLines ? 'On' : 'Off';
    renderAttackLines();
  });

  function flipBoard() {
    state.flipped = !state.flipped;
    renderAll();
  }
  document.getElementById('flipBoardBtn').addEventListener('click', flipBoard);
  document.getElementById('movesFlipBtn').addEventListener('click', flipBoard);
  document.getElementById('resetBoardBtn').addEventListener('click', () => resetBoard(true));
  document.getElementById('movesResetBtn').addEventListener('click', () => resetBoard(true));
  document.getElementById('rematchBtn').addEventListener('click', () => resetBoard(true));
  document.getElementById('closeModalBtn').addEventListener('click', () => victoryModal.classList.add('hidden'));

  document.getElementById('resignBtn').addEventListener('click', () => {
    const winner = state.turn === 'light' ? 'Dark Green' : 'Light Green';
    endGame(`${winner} Won!`, 'by Resignation');
  });

  document.getElementById('soundToggleBtn').addEventListener('click', (e) => {
    const next = !ForestAudio.isEnabled();
    ForestAudio.setEnabled(next);
    e.currentTarget.querySelector('span').textContent = `Sound: ${next ? 'On' : 'Off'}`;
  });

  // Auto-join if ?room=CODE is in the URL
  const params = new URLSearchParams(window.location.search);
  const autoRoom = params.get('room');
  if (autoRoom) {
    switchTab('online');
    document.getElementById('joinCodeInput').value = autoRoom;
    ForestNetwork.joinRoom(autoRoom);
  }

  setBookPage(1);
  redrawPatternCanvas();
  renderAll();
})();
