// Chess move generator, 5-level Bot AI, and freeform Attack Line geometry
const ForestChessEngine = (() => {
  const PIECE_VALUES = {
    p: 100,
    n: 320,
    b: 330,
    r: 500,
    q: 900,
    k: 20000,
  };

  // Piece-Square Tables (from Light Green's perspective, row 0 = top, row 7 = bottom)
  const PST = {
    p: [
      [0,  0,  0,  0,  0,  0,  0,  0],
      [50, 50, 50, 50, 50, 50, 50, 50],
      [10, 10, 20, 30, 30, 20, 10, 10],
      [5,  5, 10, 25, 25, 10,  5,  5],
      [0,  0,  0, 20, 20,  0,  0,  0],
      [5, -5,-10,  0,  0,-10, -5,  5],
      [5, 10, 10,-20,-20, 10, 10,  5],
      [0,  0,  0,  0,  0,  0,  0,  0],
    ],
    n: [
      [-50,-40,-30,-30,-30,-30,-40,-50],
      [-40,-20,  0,  0,  0,  0,-20,-40],
      [-30,  0, 10, 15, 15, 10,  0,-30],
      [-30,  5, 15, 20, 20, 15,  5,-30],
      [-30,  0, 15, 20, 20, 15,  0,-30],
      [-30,  5, 10, 15, 15, 10,  5,-30],
      [-40,-20,  0,  5,  5,  0,-20,-40],
      [-50,-40,-30,-30,-30,-30,-40,-50],
    ],
    b: [
      [-20,-10,-10,-10,-10,-10,-10,-20],
      [-10,  0,  0,  0,  0,  0,  0,-10],
      [-10,  0,  5, 10, 10,  5,  0,-10],
      [-10,  5,  5, 10, 10,  5,  5,-10],
      [-10,  0, 10, 10, 10, 10,  0,-10],
      [-10, 10, 10, 10, 10, 10, 10,-10],
      [-10,  5,  0,  0,  0,  0,  5,-10],
      [-20,-10,-10,-10,-10,-10,-10,-20],
    ],
    r: [
      [0,  0,  0,  0,  0,  0,  0,  0],
      [5, 10, 10, 10, 10, 10, 10,  5],
      [-5,  0,  0,  0,  0,  0,  0, -5],
      [-5,  0,  0,  0,  0,  0,  0, -5],
      [-5,  0,  0,  0,  0,  0,  0, -5],
      [-5,  0,  0,  0,  0,  0,  0, -5],
      [-5,  0,  0,  0,  0,  0,  0, -5],
      [0,  0,  0,  5,  5,  0,  0,  0],
    ],
    q: [
      [-20,-10,-10, -5, -5,-10,-10,-20],
      [-10,  0,  0,  0,  0,  0,  0,-10],
      [-10,  0,  5,  5,  5,  5,  0,-10],
      [-5,  0,  5,  5,  5,  5,  0, -5],
      [0,  0,  5,  5,  5,  5,  0, -5],
      [-10,  5,  5,  5,  5,  5,  0,-10],
      [-10,  0,  5,  0,  0,  0,  0,-10],
      [-20,-10,-10, -5, -5,-10,-10,-20],
    ],
    k: [
      [-30,-40,-40,-50,-50,-40,-40,-30],
      [-30,-40,-40,-50,-50,-40,-40,-30],
      [-30,-40,-40,-50,-50,-40,-40,-30],
      [-30,-40,-40,-50,-50,-40,-40,-30],
      [-20,-30,-30,-40,-40,-30,-30,-20],
      [-10,-20,-20,-20,-20,-20,-20,-10],
      [20, 20,  0,  0,  0,  0, 20, 20],
      [20, 30, 10,  0,  0, 10, 30, 20],
    ],
  };

  // =========================================================================
  // Freeform Attack / Check Lines (for gridless 0..800 x 0..800 board)
  // =========================================================================
  function computeAttackLines(piece, allPieces, customRules = null) {
    if (!piece) return { rays: [], targets: [], checksKing: false };
    const rays = [];
    const targets = [];
    let checksKing = false;
    const hitRadius = 34;

    const others = allPieces.filter((p) => p.id !== piece.id);
    const custom = customRules && customRules[piece.color] && customRules[piece.color][piece.type];

    if (custom && custom.attack) {
      for (const seg of custom.attack.lines) {
        const x1 = clamp(piece.x + seg.dx1, 10, 790);
        const y1 = clamp(piece.y + seg.dy1, 10, 790);
        const x2 = clamp(piece.x + seg.dx2, 10, 790);
        const y2 = clamp(piece.y + seg.dy2, 10, 790);
        let hitEnemy = null;
        if (!custom.attack.hops) {
          for (const other of others) {
            const dist = distPointToSegment(other.x, other.y, x1, y1, x2, y2);
            if (dist <= hitRadius && other.color !== piece.color) {
              hitEnemy = other;
              break;
            }
          }
        } else {
          for (const other of others) {
            if (Math.hypot(other.x - x2, other.y - y2) <= 44 && other.color !== piece.color) {
              hitEnemy = other;
              break;
            }
          }
        }
        if (hitEnemy && hitEnemy.type === 'k') checksKing = true;
        rays.push({
          x1, y1, x2, y2,
          isEnemy: Boolean(hitEnemy),
          isBlocked: false,
          dashed: Boolean(custom.attack.hops),
        });
        if (hitEnemy) {
          targets.push({ x: hitEnemy.x, y: hitEnemy.y, isKing: hitEnemy.type === 'k', isEnemy: true });
        }
      }
      return { rays, targets, checksKing };
    }

    function castRay(dx, dy) {
      const len = Math.hypot(dx, dy);
      const ux = dx / len;
      const uy = dy / len;
      let bestT = Infinity;
      let hitPiece = null;

      // Distance to board boundary (0..800)
      if (ux > 0) bestT = Math.min(bestT, (800 - piece.x) / ux);
      else if (ux < 0) bestT = Math.min(bestT, (0 - piece.x) / ux);
      if (uy > 0) bestT = Math.min(bestT, (800 - piece.y) / uy);
      else if (uy < 0) bestT = Math.min(bestT, (0 - piece.y) / uy);

      for (const other of others) {
        const vx = other.x - piece.x;
        const vy = other.y - piece.y;
        const proj = vx * ux + vy * uy;
        if (proj <= 8 || proj >= bestT) continue;
        const perp = Math.abs(vx * (-uy) + vy * ux);
        if (perp <= hitRadius) {
          bestT = proj;
          hitPiece = other;
        }
      }

      const ex = piece.x + ux * bestT;
      const ey = piece.y + uy * bestT;
      const isEnemy = hitPiece && hitPiece.color !== piece.color;
      if (isEnemy && hitPiece.type === 'k') checksKing = true;

      rays.push({
        x1: piece.x,
        y1: piece.y,
        x2: ex,
        y2: ey,
        isEnemy: Boolean(isEnemy),
        isBlocked: Boolean(hitPiece && !isEnemy),
      });

      if (isEnemy) {
        targets.push({ x: hitPiece.x, y: hitPiece.y, isKing: hitPiece.type === 'k' });
      }
    }

    function checkPointStep(dx, dy) {
      const tx = piece.x + dx;
      const ty = piece.y + dy;
      if (tx < 10 || tx > 790 || ty < 10 || ty > 790) return;

      let hitEnemy = null;
      let hitFriend = false;
      for (const other of others) {
        if (Math.hypot(other.x - tx, other.y - ty) <= 44) {
          if (other.color !== piece.color) hitEnemy = other;
          else hitFriend = true;
        }
      }

      if (hitEnemy && hitEnemy.type === 'k') checksKing = true;
      rays.push({
        x1: piece.x,
        y1: piece.y,
        x2: tx,
        y2: ty,
        isEnemy: Boolean(hitEnemy),
        isBlocked: hitFriend && !hitEnemy,
        dashed: piece.type === 'n',
      });
      targets.push({
        x: hitEnemy ? hitEnemy.x : tx,
        y: hitEnemy ? hitEnemy.y : ty,
        isKing: Boolean(hitEnemy && hitEnemy.type === 'k'),
        isEnemy: Boolean(hitEnemy),
      });
    }

    if (piece.type === 'r' || piece.type === 'q') {
      castRay(1, 0);
      castRay(-1, 0);
      castRay(0, 1);
      castRay(0, -1);
    }
    if (piece.type === 'b' || piece.type === 'q') {
      castRay(1, 1);
      castRay(1, -1);
      castRay(-1, 1);
      castRay(-1, -1);
    }
    if (piece.type === 'n') {
      const jumps = [
        [100, 200], [200, 100], [-100, 200], [-200, 100],
        [100, -200], [200, -100], [-100, -200], [-200, -100],
      ];
      jumps.forEach(([dx, dy]) => checkPointStep(dx, dy));
    }
    if (piece.type === 'p') {
      const dir = piece.color === 'light' ? -100 : 100;
      checkPointStep(-100, dir);
      checkPointStep(100, dir);
    }
    if (piece.type === 'k') {
      for (let dx = -100; dx <= 100; dx += 100) {
        for (let dy = -100; dy <= 100; dy += 100) {
          if (dx === 0 && dy === 0) continue;
          checkPointStep(dx, dy);
        }
      }
    }

    return { rays, targets, checksKing };
  }

  // =========================================================================
  // Virtual 8x8 Chess Engine for Normal-Chess Bots
  // =========================================================================
  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function piecesToVirtualBoard(pieces) {
    const board = Array.from({ length: 8 }, () => Array(8).fill(null));
    const bestDist = Array.from({ length: 8 }, () => Array(8).fill(Infinity));
    const pieceMap = new Map();

    for (const p of pieces) {
      const col = clamp(Math.floor(p.x / 100), 0, 7);
      const row = clamp(Math.floor(p.y / 100), 0, 7);
      const cx = col * 100 + 50;
      const cy = row * 100 + 50;
      const dist = Math.hypot(p.x - cx, p.y - cy);
      if (dist < bestDist[row][col]) {
        bestDist[row][col] = dist;
        board[row][col] = { type: p.type, color: p.color, id: p.id };
        pieceMap.set(`${row},${col}`, p);
      }
    }
    return { board, pieceMap };
  }

  function cloneBoard(board) {
    return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
  }

  function inBounds(r, c) {
    return r >= 0 && r < 8 && c >= 0 && c < 8;
  }

  function generatePseudoMoves(board, color) {
    const moves = [];
    const opp = color === 'light' ? 'dark' : 'light';

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const piece = board[r][c];
        if (!piece || piece.color !== color) continue;

        if (piece.type === 'p') {
          const dir = color === 'light' ? -1 : 1;
          const startRow = color === 'light' ? 6 : 1;
          const promoRow = color === 'light' ? 0 : 7;

          if (inBounds(r + dir, c) && !board[r + dir][c]) {
            moves.push({
              fr: r, fc: c, tr: r + dir, tc: c,
              promo: r + dir === promoRow ? 'q' : null,
              captured: null,
            });
            if (r === startRow && inBounds(r + 2 * dir, c) && !board[r + 2 * dir][c]) {
              moves.push({ fr: r, fc: c, tr: r + 2 * dir, tc: c, promo: null, captured: null });
            }
          }
          for (const dc of [-1, 1]) {
            const nr = r + dir;
            const nc = c + dc;
            if (inBounds(nr, nc) && board[nr][nc] && board[nr][nc].color === opp) {
              moves.push({
                fr: r, fc: c, tr: nr, tc: nc,
                promo: nr === promoRow ? 'q' : null,
                captured: board[nr][nc],
              });
            }
          }
        } else if (piece.type === 'n') {
          const jumps = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
          for (const [dr, dc] of jumps) {
            const nr = r + dr;
            const nc = c + dc;
            if (!inBounds(nr, nc)) continue;
            const target = board[nr][nc];
            if (!target || target.color === opp) {
              moves.push({ fr: r, fc: c, tr: nr, tc: nc, promo: null, captured: target || null });
            }
          }
        } else if (piece.type === 'k') {
          for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
              if (dr === 0 && dc === 0) continue;
              const nr = r + dr;
              const nc = c + dc;
              if (!inBounds(nr, nc)) continue;
              const target = board[nr][nc];
              if (!target || target.color === opp) {
                moves.push({ fr: r, fc: c, tr: nr, tc: nc, promo: null, captured: target || null });
              }
            }
          }
        } else {
          const dirs = [];
          if (piece.type === 'r' || piece.type === 'q') {
            dirs.push([1, 0], [-1, 0], [0, 1], [0, -1]);
          }
          if (piece.type === 'b' || piece.type === 'q') {
            dirs.push([1, 1], [1, -1], [-1, 1], [-1, -1]);
          }
          for (const [dr, dc] of dirs) {
            let nr = r + dr;
            let nc = c + dc;
            while (inBounds(nr, nc)) {
              const target = board[nr][nc];
              if (!target) {
                moves.push({ fr: r, fc: c, tr: nr, tc: nc, promo: null, captured: null });
              } else {
                if (target.color === opp) {
                  moves.push({ fr: r, fc: c, tr: nr, tc: nc, promo: null, captured: target });
                }
                break;
              }
              nr += dr;
              nc += dc;
            }
          }
        }
      }
    }
    return moves;
  }

  function applyMove(board, move) {
    const next = cloneBoard(board);
    const moving = next[move.fr][move.fc];
    next[move.fr][move.fc] = null;
    next[move.tr][move.tc] = move.promo ? { ...moving, type: move.promo } : moving;
    return next;
  }

  function isKingAttacked(board, color) {
    let kr = -1;
    let kc = -1;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        if (board[r][c] && board[r][c].color === color && board[r][c].type === 'k') {
          kr = r;
          kc = c;
          break;
        }
      }
    }
    if (kr === -1) return false;
    const opp = color === 'light' ? 'dark' : 'light';
    const oppMoves = generatePseudoMoves(board, opp);
    return oppMoves.some((m) => m.tr === kr && m.tc === kc);
  }

  function generateLegalMoves(board, color) {
    const pseudo = generatePseudoMoves(board, color);
    const legal = pseudo.filter((m) => !isKingAttacked(applyMove(board, m), color));
    return legal.length > 0 ? legal : pseudo;
  }

  function evaluateBoard(board, perspectiveColor) {
    let score = 0;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = board[r][c];
        if (!p) continue;
        const pstRow = p.color === 'light' ? r : 7 - r;
        const val = PIECE_VALUES[p.type] + (PST[p.type]?.[pstRow]?.[c] || 0);
        score += p.color === perspectiveColor ? val : -val;
      }
    }
    return score;
  }

  function orderMoves(moves, board) {
    return moves.sort((a, b) => {
      const aCap = a.captured ? PIECE_VALUES[a.captured.type] * 10 - PIECE_VALUES[board[a.fr][a.fc].type] : 0;
      const bCap = b.captured ? PIECE_VALUES[b.captured.type] * 10 - PIECE_VALUES[board[b.fr][b.fc].type] : 0;
      const aPromo = a.promo ? 800 : 0;
      const bPromo = b.promo ? 800 : 0;
      return (bCap + bPromo) - (aCap + aPromo);
    });
  }

  function quiescence(board, alpha, beta, color, perspective, qDepth) {
    const standPat = evaluateBoard(board, perspective) * (color === perspective ? 1 : -1);
    if (qDepth <= 0) return standPat;
    if (standPat >= beta) return beta;
    if (alpha < standPat) alpha = standPat;

    const captures = orderMoves(
      generateLegalMoves(board, color).filter((m) => m.captured || m.promo),
      board
    );
    const opp = color === 'light' ? 'dark' : 'light';

    for (const move of captures) {
      const score = -quiescence(applyMove(board, move), -beta, -alpha, opp, perspective, qDepth - 1);
      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
    }
    return alpha;
  }

  function negamax(board, depth, alpha, beta, color, perspective, useQuiescence) {
    if (depth === 0) {
      if (useQuiescence) {
        return quiescence(board, alpha, beta, color, perspective, 2);
      }
      return evaluateBoard(board, perspective) * (color === perspective ? 1 : -1);
    }

    const moves = orderMoves(generateLegalMoves(board, color), board);
    if (moves.length === 0) {
      return isKingAttacked(board, color) ? -19000 - depth : 0;
    }

    const opp = color === 'light' ? 'dark' : 'light';
    let best = -Infinity;

    for (const move of moves) {
      const next = applyMove(board, move);
      const val = -negamax(next, depth - 1, -beta, -alpha, opp, perspective, useQuiescence);
      if (val > best) best = val;
      if (val > alpha) alpha = val;
      if (alpha >= beta) break;
    }
    return best;
  }

  function pickBotMove(pieces, botColor, difficulty) {
    const { board, pieceMap } = piecesToVirtualBoard(pieces);
    const legalMoves = generateLegalMoves(board, botColor);
    if (legalMoves.length === 0) return null;

    let chosen = null;

    if (difficulty === 'losefish') {
      // Actively seeks the worst possible move (blunders pieces!)
      const opp = botColor === 'light' ? 'dark' : 'light';
      let worstScore = Infinity;
      const shuffled = [...legalMoves].sort(() => Math.random() - 0.5);
      for (const move of shuffled) {
        const next = applyMove(board, move);
        const score = -negamax(next, 1, -Infinity, Infinity, opp, botColor, false);
        if (score < worstScore) {
          worstScore = score;
          chosen = move;
        }
      }
    } else if (difficulty === 'martin') {
      // Mostly random, 30% chance to spot an immediate capture
      const captures = legalMoves.filter((m) => m.captured);
      if (captures.length > 0 && Math.random() < 0.3) {
        chosen = captures[Math.floor(Math.random() * captures.length)];
      } else {
        chosen = legalMoves[Math.floor(Math.random() * legalMoves.length)];
      }
    } else {
      const config = {
        oakley: { depth: 2, noise: 45, q: false },
        sylvan: { depth: 3, noise: 10, q: false },
        stockleaf: { depth: 3, noise: 0, q: true },
      }[difficulty] || { depth: 2, noise: 20, q: false };

      const opp = botColor === 'light' ? 'dark' : 'light';
      const ordered = orderMoves([...legalMoves], board);
      let bestScore = -Infinity;

      for (const move of ordered) {
        const next = applyMove(board, move);
        let score = -negamax(next, config.depth - 1, -Infinity, Infinity, opp, botColor, config.q);
        if (config.noise > 0) {
          score += (Math.random() * 2 - 1) * config.noise;
        }
        if (score > bestScore) {
          bestScore = score;
          chosen = move;
        }
      }
    }

    if (!chosen) chosen = legalMoves[0];
    const sourcePiece = pieceMap.get(`${chosen.fr},${chosen.fc}`);
    if (!sourcePiece) return null;

    // Slight natural tabletop offset (±3px) so bot feels like it dropped the piece on the felt
    const jitterX = (Math.random() - 0.5) * 6;
    const jitterY = (Math.random() - 0.5) * 6;

    return {
      pieceId: sourcePiece.id,
      toX: clamp(chosen.tc * 100 + 50 + jitterX, 36, 764),
      toY: clamp(chosen.tr * 100 + 50 + jitterY, 36, 764),
      promo: chosen.promo,
      fromSq: `${'abcdefgh'[chosen.fc]}${8 - chosen.fr}`,
      toSq: `${'abcdefgh'[chosen.tc]}${8 - chosen.tr}`,
    };
  }

  // =========================================================================
  // Line-Constrained Sliding & Collision Blocking (Normal / Custom Rules)
  // =========================================================================
  function distPointToSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - x1, py - y1);
    const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function projectOntoSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return { x: x1, y: y1, t: 0 };
    const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
    return { x: x1 + t * dx, y: y1 + t * dy, t };
  }

  function getMovementTracks(piece, allPieces, customRules = null) {
    const others = allPieces.filter((p) => p.id !== piece.id);
    const tracks = [];
    const blockRadius = 40;
    const clearance = 48; // minimum gap before touching a friendly piece

    const custom = customRules && customRules[piece.color] && customRules[piece.color][piece.type];

    function buildCustomTracks(ruleObj, allowCapture) {
      for (const seg of ruleObj.lines) {
        const sx = clamp(piece.x + seg.dx1, 24, 776);
        const sy = clamp(piece.y + seg.dy1, 24, 776);
        let ex = clamp(piece.x + seg.dx2, 24, 776);
        let ey = clamp(piece.y + seg.dy2, 24, 776);

        if (!ruleObj.hops) {
          const dx = ex - sx;
          const dy = ey - sy;
          const len = Math.hypot(dx, dy);
          if (len > 4) {
            const ux = dx / len;
            const uy = dy / len;
            let bestT = len;
            for (const other of others) {
              const vx = other.x - sx;
              const vy = other.y - sy;
              const proj = vx * ux + vy * uy;
              if (proj <= 6 || proj >= bestT + 20) continue;
              const perp = Math.abs(vx * (-uy) + vy * ux);
              if (perp <= blockRadius) {
                const canLand = allowCapture && other.color !== piece.color;
                const limit = canLand ? proj : Math.max(0, proj - clearance);
                if (limit < bestT) bestT = limit;
              }
            }
            ex = sx + ux * bestT;
            ey = sy + uy * bestT;
          }
        }
        tracks.push({ x1: sx, y1: sy, x2: ex, y2: ey, hops: Boolean(ruleObj.hops), allowCapture });
      }
    }

    function addRayTrack(dx, dy, maxDist = 1200, allowCapture = true) {
      const len = Math.hypot(dx, dy);
      const ux = dx / len;
      const uy = dy / len;
      let bestT = maxDist;

      // Clamp to board edges [28..772]
      if (ux > 0) bestT = Math.min(bestT, (772 - piece.x) / ux);
      else if (ux < 0) bestT = Math.min(bestT, (28 - piece.x) / ux);
      if (uy > 0) bestT = Math.min(bestT, (772 - piece.y) / uy);
      else if (uy < 0) bestT = Math.min(bestT, (28 - piece.y) / uy);

      for (const other of others) {
        const vx = other.x - piece.x;
        const vy = other.y - piece.y;
        const proj = vx * ux + vy * uy;
        if (proj <= 6 || proj >= bestT + 20) continue;
        const perp = Math.abs(vx * (-uy) + vy * ux);
        if (perp <= blockRadius) {
          const canLandOnEnemy = allowCapture && other.color !== piece.color;
          const limit = canLandOnEnemy ? proj : Math.max(0, proj - clearance);
          if (limit < bestT) bestT = limit;
        }
      }

      if (bestT > 4) {
        tracks.push({
          x1: piece.x,
          y1: piece.y,
          x2: piece.x + ux * bestT,
          y2: piece.y + uy * bestT,
          hops: false,
          allowCapture,
        });
      }
    }

    function addStandardTracks(allowCapture) {
      if (piece.type === 'r' || piece.type === 'q') {
        addRayTrack(1, 0, 1200, allowCapture);
        addRayTrack(-1, 0, 1200, allowCapture);
        addRayTrack(0, 1, 1200, allowCapture);
        addRayTrack(0, -1, 1200, allowCapture);
      }
      if (piece.type === 'b' || piece.type === 'q') {
        addRayTrack(1, 1, 1200, allowCapture);
        addRayTrack(1, -1, 1200, allowCapture);
        addRayTrack(-1, 1, 1200, allowCapture);
        addRayTrack(-1, -1, 1200, allowCapture);
      }
      if (piece.type === 'k') {
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            if (dx === 0 && dy === 0) continue;
            const dist = dx !== 0 && dy !== 0 ? 142 : 100;
            addRayTrack(dx, dy, dist, allowCapture);
          }
        }
      }
      if (piece.type === 'p') {
        const dir = piece.color === 'light' ? -1 : 1;
        if (!allowCapture) {
          const isStart = piece.color === 'light' ? piece.y >= 580 : piece.y <= 220;
          addRayTrack(0, dir, isStart ? 200 : 100, false);
        } else {
          for (const sx of [-100, 100]) {
            const tx = piece.x + sx;
            const ty = piece.y + dir * 100;
            const enemyThere = others.some(
              (o) => o.color !== piece.color && Math.hypot(o.x - tx, o.y - ty) <= 52
            );
            if (enemyThere) {
              addRayTrack(sx, dir * 100, 145, true);
            }
          }
        }
      }
      if (piece.type === 'n') {
        const jumps = [
          [100, 200], [200, 100], [-100, 200], [-200, 100],
          [100, -200], [200, -100], [-100, -200], [-200, -100],
        ];
        for (const [dx, dy] of jumps) {
          const tx = piece.x + dx;
          const ty = piece.y + dy;
          if (tx < 24 || tx > 776 || ty < 24 || ty > 776) continue;
          const friendlyAtDest = others.some(
            (o) => o.color === piece.color && Math.hypot(o.x - tx, o.y - ty) <= 44
          );
          const enemyAtDest = others.some(
            (o) => o.color !== piece.color && Math.hypot(o.x - tx, o.y - ty) <= 44
          );
          if (friendlyAtDest) continue;
          if (!allowCapture && enemyAtDest) continue;
          if (allowCapture && !enemyAtDest) continue;
          tracks.push({ x1: piece.x, y1: piece.y, x2: tx, y2: ty, hops: true, snapEnd: true, allowCapture });
        }
      }
    }

    if (custom?.move) {
      buildCustomTracks(custom.move, false);
    } else {
      addStandardTracks(false);
    }

    if (custom?.attack) {
      buildCustomTracks(custom.attack, true);
    } else {
      addStandardTracks(true);
    }

    return tracks;
  }

  function constrainToTracks(startX, startY, cursorX, cursorY, tracks, piece, allPieces) {
    if (!tracks || tracks.length === 0) return { x: startX, y: startY };

    let bestPt = { x: startX, y: startY };
    let bestDist = Math.hypot(cursorX - startX, cursorY - startY);

    for (const tr of tracks) {
      let pt;
      if (tr.snapEnd) {
        const dEnd = Math.hypot(cursorX - tr.x2, cursorY - tr.y2);
        const dStart = Math.hypot(cursorX - tr.x1, cursorY - tr.y1);
        pt = dEnd < dStart ? { x: tr.x2, y: tr.y2 } : { x: tr.x1, y: tr.y1 };
      } else {
        pt = projectOntoSegment(cursorX, cursorY, tr.x1, tr.y1, tr.x2, tr.y2);
      }

      // Never allow resting on top of a friendly piece
      const touchesFriend = allPieces.some(
        (o) => o.id !== piece.id && o.color === piece.color && Math.hypot(o.x - pt.x, o.y - pt.y) < 38
      );
      if (touchesFriend) continue;

      // Move-only tracks cannot land on enemy pieces
      if (tr.allowCapture === false) {
        const touchesEnemy = allPieces.some(
          (o) => o.id !== piece.id && o.color !== piece.color && Math.hypot(o.x - pt.x, o.y - pt.y) < 38
        );
        if (touchesEnemy) continue;
      }

      const d = Math.hypot(cursorX - pt.x, cursorY - pt.y);
      if (d < bestDist) {
        bestDist = d;
        bestPt = pt;
      }
    }

    return {
      x: clamp(bestPt.x, 28, 772),
      y: clamp(bestPt.y, 28, 772),
    };
  }

  return {
    computeAttackLines,
    getMovementTracks,
    constrainToTracks,
    pickBotMove,
  };
})();
