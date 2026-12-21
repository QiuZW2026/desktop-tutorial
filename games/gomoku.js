/* AstroLab · 五子棋（挑战 AI）
   15×15 人机对战：启发式评估 + 极小极大搜索 */
'use strict';

const N = 15;
const EMPTY = 0;
const BLACK = 1;
const WHITE = 2;
const STATS_KEY = 'av_gomoku_stats';
const WIN_SCORE = 1e7;
const WIN_EVAL = 1000000;
const SEARCH_BUDGET = 2200;
const DIFF_LABEL = { easy: '新手', medium: '高手', hard: '大师' };
const DIRS5 = [[1, 0], [0, 1], [1, 1], [1, -1]];
const WINDOW_W = [0, 3, 80, 1200, 30000, 2000000];

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const overlay = document.getElementById('overlay');
const ovTitle = document.getElementById('ov-title');
const ovSub = document.getElementById('ov-sub');
const ovPrimary = document.getElementById('ov-primary');
const ovSecond = document.getElementById('ov-second');
const statusEl = document.getElementById('status');
const statsEl = document.getElementById('stats');
const restartBtn = document.getElementById('restart-btn');
const undoBtn = document.getElementById('undo-btn');
const diffBtns = document.querySelectorAll('.seg button');

let board = new Int8Array(N * N);
let moves = [];
let turn = BLACK;
let winner = 0; // 0 未结束；1 黑胜；2 白胜；3 平
let gameOver = false;
let thinking = false;
let difficulty = 'medium';
let winLine = null;
let hover = null;
let stats = { w: 0, l: 0, d: 0 };
let session = 0;
let view = 0;
let geom = { pad: 0, step: 0, r: 0 };
let nodes = 0;

/* ---------- 存档 ---------- */
function loadStats() {
    try {
        const o = JSON.parse(localStorage.getItem(STATS_KEY) || '{}');
        return { w: Number(o.w) || 0, l: Number(o.l) || 0, d: Number(o.d) || 0 };
    } catch (e) {
        return { w: 0, l: 0, d: 0 };
    }
}
function saveStats() {
    try { localStorage.setItem(STATS_KEY, JSON.stringify(stats)); } catch (e) { /* ignore */ }
}
function renderStats() {
    statsEl.textContent = '本机战绩：' + stats.w + ' 胜 ' + stats.l + ' 负 ' + stats.d + ' 平';
}

/* ---------- 基础工具 ---------- */
function idx(x, y) { return y * N + x; }
function inB(x, y) { return x >= 0 && x < N && y >= 0 && y < N; }

function firstEmpty() {
    for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
            if (!board[idx(x, y)]) return { x, y };
        }
    }
    return null;
}

function winLineAt(x, y, p) {
    for (let d = 0; d < 4; d++) {
        const dx = DIRS5[d][0];
        const dy = DIRS5[d][1];
        const cells = [{ x, y }];
        for (let s = 1; s < 5; s++) {
            const nx = x + dx * s;
            const ny = y + dy * s;
            if (!inB(nx, ny) || board[idx(nx, ny)] !== p) break;
            cells.push({ x: nx, y: ny });
        }
        for (let s = 1; s < 5; s++) {
            const nx = x - dx * s;
            const ny = y - dy * s;
            if (!inB(nx, ny) || board[idx(nx, ny)] !== p) break;
            cells.unshift({ x: nx, y: ny });
        }
        if (cells.length >= 5) return cells;
    }
    return null;
}

/* ---------- 棋局流程 ---------- */
function doMove(x, y, p) {
    if (gameOver || !inB(x, y) || board[idx(x, y)] !== EMPTY) return false;
    board[idx(x, y)] = p;
    moves.push({ x, y, p });
    const line = winLineAt(x, y, p);
    if (line) {
        winLine = line;
        finish(p === BLACK ? 1 : 2);
        return true;
    }
    if (moves.length >= N * N) {
        finish(3);
        return true;
    }
    turn = p === BLACK ? WHITE : BLACK;
    updateStatus();
    updateUndo();
    if (turn === WHITE) scheduleAi();
    return true;
}

function finish(result) {
    winner = result;
    gameOver = true;
    thinking = false;
    if (result === 1) stats.w++;
    else if (result === 2) stats.l++;
    else stats.d++;
    saveStats();
    renderStats();
    updateStatus();
    updateUndo();
    const s = session;
    setTimeout(() => {
        if (s !== session) return;
        showEndOverlay();
    }, 650);
}

function showEndOverlay() {
    if (winner === 1) {
        let sub = '你用黑棋战胜了「' + DIFF_LABEL[difficulty] + '」AI！';
        if (difficulty === 'hard') sub = '你战胜了大师级 AI！太强了！';
        showOverlay('🎉 你赢了！', sub, '🔁 再来一局', () => restart(), null, null);
    } else if (winner === 2) {
        showOverlay('AI 赢了', '别灰心，再来一局？也可以把难度调低试试。', '🔁 再来一局', () => restart(), null, null);
    } else {
        showOverlay('平局', '棋盘下满了，势均力敌！', '🔁 再来一局', () => restart(), null, null);
    }
}

function showOverlay(title, sub, pLabel, pFn, sLabel, sFn) {
    ovTitle.textContent = title;
    ovSub.textContent = sub;
    ovPrimary.textContent = pLabel;
    ovPrimary.onclick = pFn;
    if (sLabel) {
        ovSecond.hidden = false;
        ovSecond.textContent = sLabel;
        ovSecond.onclick = sFn;
    } else {
        ovSecond.hidden = true;
        ovSecond.onclick = null;
    }
    overlay.hidden = false;
}

function updateStatus() {
    statusEl.classList.toggle('live', thinking && !gameOver);
    if (gameOver) {
        if (winner === 1) statusEl.textContent = '🎉 你赢了！点「重新开始」再来一局';
        else if (winner === 2) statusEl.textContent = '🤖 AI 赢了这局，点「重新开始」再战';
        else statusEl.textContent = '平局！势均力敌';
    } else if (thinking || turn === WHITE) {
        statusEl.textContent = '🤖 AI 思考中…';
    } else {
        statusEl.textContent = '轮到你落子（● 黑棋）';
    }
}

function updateUndo() {
    undoBtn.disabled = thinking || gameOver || moves.length === 0;
}

function scheduleAi() {
    if (gameOver) return;
    thinking = true;
    updateStatus();
    updateUndo();
    const s = session;
    setTimeout(() => {
        if (s !== session || gameOver) return;
        const mv = chooseAiMove();
        thinking = false;
        if (!mv) {
            finish(3);
            return;
        }
        doMove(mv.x, mv.y, WHITE);
    }, 160);
}

function undo() {
    if (thinking || gameOver || !moves.length) return;
    session++;
    while (moves.length && moves[moves.length - 1].p === WHITE) {
        const m = moves.pop();
        board[idx(m.x, m.y)] = EMPTY;
    }
    if (moves.length && moves[moves.length - 1].p === BLACK) {
        const m = moves.pop();
        board[idx(m.x, m.y)] = EMPTY;
    }
    winLine = null;
    turn = BLACK;
    updateStatus();
    updateUndo();
    draw(performance.now());
}

function restart() {
    session++;
    board = new Int8Array(N * N);
    moves = [];
    turn = BLACK;
    winner = 0;
    gameOver = false;
    thinking = false;
    winLine = null;
    hover = null;
    overlay.hidden = true;
    updateStatus();
    updateUndo();
    draw(performance.now());
}

/* ---------- 评估函数 ---------- */
function lineScore(count, open) {
    if (count >= 5) return WIN_SCORE;
    if (count === 4) return open === 2 ? 1000000 : (open === 1 ? 60000 : 0);
    if (count === 3) return open === 2 ? 40000 : (open === 1 ? 1500 : 0);
    if (count === 2) return open === 2 ? 1200 : (open === 1 ? 180 : 0);
    if (count === 1) return open === 2 ? 40 : (open === 1 ? 10 : 0);
    return 0;
}

function pointScore(x, y, p) {
    let total = 0;
    for (let d = 0; d < 4; d++) {
        const dx = DIRS5[d][0];
        const dy = DIRS5[d][1];
        let count = 1;
        let open = 0;
        for (let s = 1; s < 5; s++) {
            const nx = x + dx * s;
            const ny = y + dy * s;
            if (!inB(nx, ny)) break;
            const v = board[idx(nx, ny)];
            if (v === p) count++;
            else { if (v === EMPTY) open++; break; }
        }
        for (let s = 1; s < 5; s++) {
            const nx = x - dx * s;
            const ny = y - dy * s;
            if (!inB(nx, ny)) break;
            const v = board[idx(nx, ny)];
            if (v === p) count++;
            else { if (v === EMPTY) open++; break; }
        }
        total += lineScore(count, open);
    }
    return total;
}

function hasNeighbor(x, y, radius) {
    for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
            if (!dx && !dy) continue;
            const nx = x + dx;
            const ny = y + dy;
            if (inB(nx, ny) && board[idx(nx, ny)]) return true;
        }
    }
    return false;
}

function genCandidates(radius) {
    const out = [];
    for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
            if (board[idx(x, y)]) continue;
            if (hasNeighbor(x, y, radius)) out.push({ x, y });
        }
    }
    return out;
}

/* ---------- 三档 AI ---------- */
function chooseEasy() {
    const cands = genCandidates(1);
    if (!cands.length) return firstEmpty();
    if (Math.random() < 0.28) {
        const all = [];
        for (let y = 0; y < N; y++) {
            for (let x = 0; x < N; x++) if (!board[idx(x, y)]) all.push({ x, y });
        }
        return all[Math.floor(Math.random() * all.length)];
    }
    const scored = cands.map((c) => ({
        c,
        sc: pointScore(c.x, c.y, WHITE) + pointScore(c.x, c.y, BLACK) * 0.4 + Math.random() * 320
    }));
    scored.sort((a, b) => b.sc - a.sc);
    const pool = scored.slice(0, Math.min(3, scored.length));
    return pool[Math.floor(Math.random() * pool.length)].c;
}

function chooseGreedy() {
    const cands = genCandidates(2);
    if (!cands.length) return firstEmpty();
    let best = null;
    let bestSc = -Infinity;
    for (let i = 0; i < cands.length; i++) {
        const c = cands[i];
        const atk = pointScore(c.x, c.y, WHITE);
        const def = pointScore(c.x, c.y, BLACK);
        const sc = atk + def * 0.85 + Math.random() * 5;
        if (sc > bestSc) { bestSc = sc; best = c; }
    }
    return best;
}

function evalPosition() {
    let sc = 0;
    for (let y = 0; y < N; y++) {
        for (let x = 0; x <= N - 5; x++) sc += windowScore(x, y, 1, 0);
    }
    for (let x = 0; x < N; x++) {
        for (let y = 0; y <= N - 5; y++) sc += windowScore(x, y, 0, 1);
    }
    for (let y = 0; y <= N - 5; y++) {
        for (let x = 0; x <= N - 5; x++) sc += windowScore(x, y, 1, 1);
    }
    for (let y = 0; y <= N - 5; y++) {
        for (let x = 4; x < N; x++) sc += windowScore(x, y, -1, 1);
    }
    return sc;
}

function windowScore(x, y, dx, dy) {
    let w = 0;
    let b = 0;
    for (let i = 0; i < 5; i++) {
        const v = board[idx(x + dx * i, y + dy * i)];
        if (v === WHITE) w++;
        else if (v === BLACK) b++;
    }
    if (w && b) return 0;
    if (w) return WINDOW_W[w];
    if (b) return -WINDOW_W[b] * 1.15;
    return 0;
}

function localMoves(lx, ly, me) {
    const opp = me === WHITE ? BLACK : WHITE;
    const out = [];
    for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
            const x = lx + dx;
            const y = ly + dy;
            if (!inB(x, y) || board[idx(x, y)]) continue;
            const atk = pointScore(x, y, me);
            const def = pointScore(x, y, opp);
            out.push({ x, y, sc: atk + def * 0.85 });
        }
    }
    out.sort((a, b) => b.sc - a.sc);
    return out;
}

function minimax(depth, alpha, beta, isWhite, lx, ly) {
    nodes++;
    const sc = evalPosition();
    if (depth === 0 || Math.abs(sc) >= WIN_EVAL || nodes > SEARCH_BUDGET) return sc;
    const me = isWhite ? WHITE : BLACK;
    const list = localMoves(lx, ly, me).slice(0, depth >= 2 ? 8 : 6);
    if (!list.length) return sc;
    if (isWhite) {
        let best = -Infinity;
        for (let i = 0; i < list.length; i++) {
            const mv = list[i];
            const k = idx(mv.x, mv.y);
            board[k] = WHITE;
            const v = minimax(depth - 1, alpha, beta, false, mv.x, mv.y);
            board[k] = EMPTY;
            if (v > best) best = v;
            if (best > alpha) alpha = best;
            if (alpha >= beta) break;
        }
        return best;
    }
    let best = Infinity;
    for (let i = 0; i < list.length; i++) {
        const mv = list[i];
        const k = idx(mv.x, mv.y);
        board[k] = BLACK;
        const v = minimax(depth - 1, alpha, beta, true, mv.x, mv.y);
        board[k] = EMPTY;
        if (v < best) best = v;
        if (best < beta) beta = best;
        if (alpha >= beta) break;
    }
    return best;
}

function chooseHard() {
    const cands = genCandidates(2);
    if (!cands.length) return firstEmpty();
    const scored = cands.map((c) => ({
        c,
        atk: pointScore(c.x, c.y, WHITE),
        def: pointScore(c.x, c.y, BLACK)
    }));
    for (let i = 0; i < scored.length; i++) {
        if (scored[i].atk >= WIN_SCORE) return scored[i].c;
    }
    const blocks = scored.filter((s) => s.def >= WIN_SCORE);
    if (blocks.length) {
        blocks.sort((a, b) => b.atk - a.atk);
        return blocks[0].c;
    }
    scored.sort((a, b) => (b.atk + b.def * 0.9) - (a.atk + a.def * 0.9));
    const top = scored.slice(0, 10).map((s) => s.c);
    let best = top[0];
    let bestVal = -Infinity;
    let alpha = -Infinity;
    nodes = 0;
    for (let i = 0; i < top.length; i++) {
        if (nodes > SEARCH_BUDGET) break;
        const mv = top[i];
        const k = idx(mv.x, mv.y);
        board[k] = WHITE;
        const v = minimax(3, alpha, Infinity, false, mv.x, mv.y);
        board[k] = EMPTY;
        if (v > bestVal) { bestVal = v; best = mv; }
        if (v > alpha) alpha = v;
    }
    return best;
}

function chooseAiMove() {
    if (!moves.length) return { x: 7, y: 7 };
    if (difficulty === 'easy') return chooseEasy();
    if (difficulty === 'hard') return chooseHard();
    return chooseGreedy();
}

/* ---------- 绘制 ---------- */
function drawStone(x, y, p, alpha) {
    const cx = geom.pad + x * geom.step;
    const cy = geom.pad + y * geom.step;
    const r = geom.r;
    ctx.save();
    if (alpha !== undefined) ctx.globalAlpha = alpha;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = r * 0.5;
    ctx.shadowOffsetY = r * 0.18;
    const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r * 1.05);
    if (p === BLACK) {
        g.addColorStop(0, '#94a3b8');
        g.addColorStop(0.45, '#1e293b');
        g.addColorStop(1, '#020617');
    } else {
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.55, '#e2e8f0');
        g.addColorStop(1, '#94a3b8');
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
}

function draw(now) {
    if (!view) return;
    const c = ctx;
    const S = view;
    c.clearRect(0, 0, S, S);

    const bgGrad = c.createLinearGradient(0, 0, S, S);
    bgGrad.addColorStop(0, 'rgba(30, 41, 74, 0.55)');
    bgGrad.addColorStop(1, 'rgba(15, 23, 42, 0.55)');
    c.fillStyle = bgGrad;
    c.fillRect(0, 0, S, S);

    c.strokeStyle = 'rgba(148, 163, 184, 0.42)';
    c.lineWidth = 1;
    c.beginPath();
    const a = Math.round(geom.pad) + 0.5;
    const b = Math.round(S - geom.pad) + 0.5;
    for (let i = 0; i < N; i++) {
        const p = Math.round(geom.pad + i * geom.step) + 0.5;
        c.moveTo(a, p);
        c.lineTo(b, p);
        c.moveTo(p, a);
        c.lineTo(p, b);
    }
    c.stroke();

    const stars = [[3, 3], [11, 3], [7, 7], [3, 11], [11, 11]];
    c.fillStyle = 'rgba(148, 163, 184, 0.7)';
    for (let i = 0; i < stars.length; i++) {
        c.beginPath();
        c.arc(geom.pad + stars[i][0] * geom.step, geom.pad + stars[i][1] * geom.step, geom.step * 0.1, 0, Math.PI * 2);
        c.fill();
    }

    if (hover && !gameOver && !thinking && turn === BLACK && board[idx(hover.x, hover.y)] === EMPTY) {
        drawStone(hover.x, hover.y, BLACK, 0.3);
    }

    for (let i = 0; i < moves.length; i++) {
        const m = moves[i];
        drawStone(m.x, m.y, m.p);
    }

    if (moves.length) {
        const lm = moves[moves.length - 1];
        const cx = geom.pad + lm.x * geom.step;
        const cy = geom.pad + lm.y * geom.step;
        c.save();
        c.strokeStyle = lm.p === BLACK ? 'rgba(103, 232, 249, 0.95)' : 'rgba(249, 168, 212, 0.95)';
        c.lineWidth = Math.max(1.5, geom.step * 0.06);
        c.beginPath();
        c.arc(cx, cy, geom.r * 0.42, 0, Math.PI * 2);
        c.stroke();
        c.restore();
    }

    if (winLine && winLine.length) {
        const wa = winLine[0];
        const wb = winLine[winLine.length - 1];
        const pulse = 0.65 + 0.35 * Math.sin((now || 0) / 180);
        c.save();
        c.strokeStyle = 'rgba(253, 224, 71, ' + (0.75 + 0.25 * pulse).toFixed(3) + ')';
        c.shadowColor = 'rgba(253, 224, 71, 0.9)';
        c.shadowBlur = 16 * pulse;
        c.lineWidth = Math.max(3, geom.step * 0.13);
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(geom.pad + wa.x * geom.step, geom.pad + wa.y * geom.step);
        c.lineTo(geom.pad + wb.x * geom.step, geom.pad + wb.y * geom.step);
        c.stroke();
        c.restore();
    }
}

function fit() {
    const rect = canvas.getBoundingClientRect();
    const size = Math.round(rect.width || 560);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    view = size;
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    geom.pad = size * 0.055;
    geom.step = (size - geom.pad * 2) / (N - 1);
    geom.r = geom.step * 0.43;
    draw(performance.now());
}

function frame(now) {
    draw(now || 0);
    requestAnimationFrame(frame);
}

/* ---------- 输入 ---------- */
function toCell(e) {
    const rect = canvas.getBoundingClientRect();
    const px = (e.clientX - rect.left) * (view / rect.width);
    const py = (e.clientY - rect.top) * (view / rect.height);
    const x = Math.round((px - geom.pad) / geom.step);
    const y = Math.round((py - geom.pad) / geom.step);
    if (!inB(x, y)) return null;
    const cx = geom.pad + x * geom.step;
    const cy = geom.pad + y * geom.step;
    if (Math.hypot(px - cx, py - cy) > geom.step * 0.48) return null;
    return { x, y };
}

canvas.addEventListener('pointerdown', (e) => {
    if (gameOver || thinking || turn !== BLACK) return;
    const c = toCell(e);
    if (!c) return;
    if (board[idx(c.x, c.y)] !== EMPTY) return;
    hover = null;
    doMove(c.x, c.y, BLACK);
});

canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    if (gameOver || thinking || turn !== BLACK) { hover = null; return; }
    hover = toCell(e);
});

canvas.addEventListener('pointerleave', () => { hover = null; });

restartBtn.addEventListener('click', () => restart());
undoBtn.addEventListener('click', () => undo());

diffBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
        difficulty = btn.dataset.diff;
        diffBtns.forEach((b) => b.classList.toggle('active', b === btn));
    });
});

window.addEventListener('resize', fit);

/* ---------- 启动 ---------- */
stats = loadStats();
renderStats();
updateStatus();
updateUndo();
fit();
requestAnimationFrame(frame);
