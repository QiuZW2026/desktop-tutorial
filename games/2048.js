/* AstroLab · 2048（AI 版）
   棋盘逻辑 + 期望最大化 AI 代打 */
'use strict';

const SIZE = 4;
const SLIDE_MS = 110;
const BEST_KEY = 'av_best_2048';
const AI_DEPTH = 2;

const boardEl = document.getElementById('board');
const scoreEl = document.getElementById('score');
const bestEl = document.getElementById('best');
const newBtn = document.getElementById('new-btn');
const aiBtn = document.getElementById('ai-btn');
const overlay = document.getElementById('overlay');
const ovTitle = document.getElementById('ov-title');
const ovSub = document.getElementById('ov-sub');
const ovPrimary = document.getElementById('ov-primary');
const ovSecond = document.getElementById('ov-second');
const statusEl = document.getElementById('ai-status');

const DIRS = [
    { r: -1, c: 0 }, // 0 上
    { r: 0, c: 1 },  // 1 右
    { r: 1, c: 0 },  // 2 下
    { r: 0, c: -1 }  // 3 左
];

let grid = [];
let tiles = new Map();
let nextId = 1;
let score = 0;
let best = 0;
let busy = false;
let over = false;
let won = false;
let keepPlaying = false;
let aiOn = false;
let aiTimer = null;
let gameId = 0;

/* ---------- 存档 ---------- */
function saveBest(v) {
    try { localStorage.setItem(BEST_KEY, String(v)); } catch (e) { /* ignore */ }
}
function loadBest() {
    try { return parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0; } catch (e) { return 0; }
}

function emptyGrid() {
    return Array.from({ length: SIZE }, () => new Array(SIZE).fill(null));
}
function matrix() {
    return grid.map((row) => row.map((t) => (t ? t.value : 0)));
}

/* ---------- 棋盘滑动（带 tile 身份，用于 DOM 动画） ---------- */
function slide(dir) {
    const v = DIRS[dir];
    const merged = new Set();
    const victims = [];
    const survivors = [];
    let moved = false;
    let gained = 0;
    const order = [0, 1, 2, 3];
    const rowOrder = v.r > 0 ? order.slice().reverse() : order;
    const colOrder = v.c > 0 ? order.slice().reverse() : order;

    for (const r of rowOrder) {
        for (const c of colOrder) {
            const t = grid[r][c];
            if (!t) continue;
            grid[r][c] = null;
            let nr = r;
            let nc = c;
            let didMerge = false;
            while (true) {
                const tr = nr + v.r;
                const tc = nc + v.c;
                if (tr < 0 || tr >= SIZE || tc < 0 || tc >= SIZE) break;
                const o = grid[tr][tc];
                if (!o) { nr = tr; nc = tc; continue; }
                if (o.value === t.value && !merged.has(o)) {
                    merged.add(o);
                    survivors.push(o);
                    victims.push(t);
                    t.r = tr;
                    t.c = tc;
                    t.dead = true;
                    gained += o.value * 2;
                    moved = true;
                    didMerge = true;
                }
                break;
            }
            if (!didMerge) {
                grid[nr][nc] = t;
                if (nr !== r || nc !== c) { t.r = nr; t.c = nc; moved = true; }
            }
        }
    }
    return { moved, gained, victims, survivors };
}

/* ---------- 值矩阵滑动（AI 推演用，纯数据） ---------- */
function slideMatrix(m, dir) {
    const v = DIRS[dir];
    const res = m.map((row) => row.slice());
    const merged = new Set();
    let moved = false;
    let gained = 0;
    const order = [0, 1, 2, 3];
    const rowOrder = v.r > 0 ? order.slice().reverse() : order;
    const colOrder = v.c > 0 ? order.slice().reverse() : order;

    for (const r of rowOrder) {
        for (const c of colOrder) {
            let val = res[r][c];
            if (!val) continue;
            res[r][c] = 0;
            let nr = r;
            let nc = c;
            while (true) {
                const tr = nr + v.r;
                const tc = nc + v.c;
                if (tr < 0 || tr >= SIZE || tc < 0 || tc >= SIZE) break;
                const o = res[tr][tc];
                if (o === 0) { nr = tr; nc = tc; continue; }
                if (o === val && !merged.has(tr + ',' + tc)) {
                    res[tr][tc] = val * 2;
                    merged.add(tr + ',' + tc);
                    gained += val * 2;
                    moved = true;
                    val = 0;
                }
                break;
            }
            if (val) {
                res[nr][nc] = val;
                if (nr !== r || nc !== c) moved = true;
            }
        }
    }
    return { board: res, moved, gained };
}

/* ---------- 期望最大化 AI ---------- */
let tt = new Map();

function keyOf(b) {
    let s = '';
    for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) {
            const v = b[r][c];
            s += String.fromCharCode(v ? Math.log2(v) : 0);
        }
    }
    return s;
}

function evalBoard(b) {
    let empty = 0;
    let smooth = 0;
    let mono = 0;
    let maxE = 0;
    const e = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
    for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) {
            const v = b[r][c];
            if (!v) { empty++; continue; }
            const x = Math.log2(v);
            e[r][c] = x;
            if (x > maxE) maxE = x;
        }
    }
    for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) {
            if (!e[r][c]) continue;
            if (c < SIZE - 1 && e[r][c + 1]) smooth -= Math.abs(e[r][c] - e[r][c + 1]);
            if (r < SIZE - 1 && e[r + 1][c]) smooth -= Math.abs(e[r][c] - e[r + 1][c]);
        }
    }
    for (let r = 0; r < SIZE; r++) {
        let inc = 0;
        let dec = 0;
        for (let c = 1; c < SIZE; c++) {
            const d = e[r][c - 1] - e[r][c];
            if (d > 0) inc += d; else dec -= d;
        }
        mono -= Math.min(inc, dec);
    }
    for (let c = 0; c < SIZE; c++) {
        let inc = 0;
        let dec = 0;
        for (let r = 1; r < SIZE; r++) {
            const d = e[r - 1][c] - e[r][c];
            if (d > 0) inc += d; else dec -= d;
        }
        mono -= Math.min(inc, dec);
    }
    return empty * 2.7 + smooth * 0.6 + mono * 1.0 + maxE * 1.0;
}

/* k = 之后还要推演的 AI 步数；k 为 0 时直接评估当前局面 */
function chanceNode(b, k) {
    if (k <= 0) return evalBoard(b);
    const key = 'c' + k + '|' + keyOf(b);
    const hit = tt.get(key);
    if (hit !== undefined) return hit;
    const empties = [];
    for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) if (!b[r][c]) empties.push([r, c]);
    }
    if (!empties.length) { const v0 = evalBoard(b); tt.set(key, v0); return v0; }
    let total = 0;
    for (let i = 0; i < empties.length; i++) {
        const r = empties[i][0];
        const c = empties[i][1];
        b[r][c] = 2;
        const v2 = maxNode(b, k);
        b[r][c] = 4;
        const v4 = maxNode(b, k);
        b[r][c] = 0;
        total += v2 * 0.9 + v4 * 0.1;
    }
    const out = total / empties.length;
    tt.set(key, out);
    return out;
}

function maxNode(b, k) {
    if (k <= 0) return evalBoard(b);
    const key = 'm' + k + '|' + keyOf(b);
    const hit = tt.get(key);
    if (hit !== undefined) return hit;
    let best = -Infinity;
    for (let d = 0; d < 4; d++) {
        const res = slideMatrix(b, d);
        if (!res.moved) continue;
        const v = res.gained * 0.25 + chanceNode(res.board, k - 1);
        if (v > best) best = v;
    }
    if (best === -Infinity) best = -1e9;
    tt.set(key, best);
    return best;
}

function aiBestMove(m) {
    tt = new Map();
    let bestDir = -1;
    let bestScore = -Infinity;
    for (let d = 0; d < 4; d++) {
        const res = slideMatrix(m, d);
        if (!res.moved) continue;
        const sc = res.gained * 0.25 + chanceNode(res.board, AI_DEPTH);
        if (sc > bestScore) { bestScore = sc; bestDir = d; }
    }
    return bestDir;
}

/* ---------- DOM 渲染 ---------- */
function paintTile(el, value) {
    el.textContent = value;
    el.dataset.v = value;
    el.dataset.len = String(value).length;
}

function createTileEl(t, isNew) {
    const el = document.createElement('div');
    el.className = 'tile';
    paintTile(el, t.value);
    el.style.setProperty('--x', t.c);
    el.style.setProperty('--y', t.r);
    boardEl.appendChild(el);
    t.el = el;
    if (isNew) {
        void el.offsetWidth;
        el.classList.add('new');
    }
}

function moveTileEl(t) {
    if (!t.el) return;
    t.el.style.setProperty('--x', t.c);
    t.el.style.setProperty('--y', t.r);
}

function spawn(force) {
    const empties = [];
    for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) if (!grid[r][c]) empties.push([r, c]);
    }
    if (!empties.length) return null;
    const pick = empties[Math.floor(Math.random() * empties.length)];
    const value = force || (Math.random() < 0.9 ? 2 : 4);
    const t = { id: nextId++, value, r: pick[0], c: pick[1], el: null, dead: false };
    grid[t.r][t.c] = t;
    tiles.set(t.id, t);
    createTileEl(t, true);
    return t;
}

function canMove() {
    for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) {
            const t = grid[r][c];
            if (!t) return true;
            if (c < SIZE - 1 && grid[r][c + 1] && grid[r][c + 1].value === t.value) return true;
            if (r < SIZE - 1 && grid[r + 1][c] && grid[r + 1][c].value === t.value) return true;
        }
    }
    return false;
}

function addScore(g) {
    if (!g) return;
    score += g;
    if (score > best) { best = score; saveBest(best); }
    scoreEl.textContent = score;
    bestEl.textContent = best;
}

function shake() {
    boardEl.classList.remove('shake');
    void boardEl.offsetWidth;
    boardEl.classList.add('shake');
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

function gameOver() {
    over = true;
    stopAi();
    showOverlay(
        '游戏结束',
        '本局得分 ' + score + ' · 最高分 ' + best,
        '🔁 再试一次', () => newGame(),
        '🤖 让 AI 试试', () => { newGame(); startAi(); }
    );
}

function checkWin() {
    if (won || keepPlaying) return false;
    for (const t of tiles.values()) {
        if (!t.dead && t.value >= 2048) {
            won = true;
            stopAi();
            showOverlay(
                '🎉 达成 2048！',
                '得分 ' + score + ' · 要不要继续挑战 4096？',
                '继续挑战', () => { keepPlaying = true; overlay.hidden = true; },
                '🔁 新游戏', () => newGame()
            );
            return true;
        }
    }
    return false;
}

function doMove(dir) {
    if (busy || over || !overlay.hidden) return false;
    const res = slide(dir);
    if (!res.moved) { shake(); return false; }
    busy = true;
    const myGame = gameId;
    for (const t of tiles.values()) moveTileEl(t);

    setTimeout(() => {
        if (myGame !== gameId) return;
        for (const v of res.victims) {
            if (v.el) v.el.remove();
            tiles.delete(v.id);
        }
        for (const o of res.survivors) {
            o.value *= 2;
            paintTile(o.el, o.value);
            o.el.classList.remove('new', 'pop');
            void o.el.offsetWidth;
            o.el.classList.add('pop');
        }
        addScore(res.gained);
        spawn(null);
        busy = false;
        if (!checkWin()) {
            if (!canMove()) gameOver();
        }
    }, SLIDE_MS);
    return true;
}

function newGame() {
    gameId++;
    busy = false;
    over = false;
    won = false;
    keepPlaying = false;
    overlay.hidden = true;
    for (const t of tiles.values()) { if (t.el) t.el.remove(); }
    tiles.clear();
    grid = emptyGrid();
    score = 0;
    scoreEl.textContent = '0';
    spawn(null);
    spawn(null);
}

/* ---------- AI 代打控制 ---------- */
function stopAi() {
    aiOn = false;
    clearTimeout(aiTimer);
    aiTimer = null;
    aiBtn.classList.remove('on');
    aiBtn.setAttribute('aria-pressed', 'false');
    aiBtn.textContent = '🤖 AI 代打';
    statusEl.hidden = true;
}

function scheduleAi(delay) {
    clearTimeout(aiTimer);
    if (!aiOn) return;
    aiTimer = setTimeout(aiStep, delay === undefined ? 190 : delay);
}

function aiStep() {
    if (!aiOn) return;
    if (busy || over || !overlay.hidden) { scheduleAi(120); return; }
    const dir = aiBestMove(matrix());
    if (dir < 0) { stopAi(); return; }
    if (doMove(dir)) scheduleAi(190);
    else scheduleAi(100);
}

function startAi() {
    if (over || !overlay.hidden) { stopAi(); newGame(); }
    aiOn = true;
    aiBtn.classList.add('on');
    aiBtn.setAttribute('aria-pressed', 'true');
    aiBtn.textContent = '⏹ 停止代打';
    statusEl.hidden = false;
    scheduleAi(120);
}

/* ---------- 输入 ---------- */
window.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const map = { ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3 };
    const dir = map[e.code];
    if (dir === undefined) return;
    e.preventDefault();
    if (aiOn) stopAi();
    doMove(dir);
});

let ptr = null;
boardEl.addEventListener('pointerdown', (e) => {
    ptr = { x: e.clientX, y: e.clientY, id: e.pointerId };
    if (boardEl.setPointerCapture) {
        try { boardEl.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    }
});
boardEl.addEventListener('pointerup', (e) => {
    if (!ptr || e.pointerId !== ptr.id) return;
    const dx = e.clientX - ptr.x;
    const dy = e.clientY - ptr.y;
    ptr = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0);
    if (aiOn) stopAi();
    doMove(dir);
});
boardEl.addEventListener('pointercancel', () => { ptr = null; });

newBtn.addEventListener('click', () => {
    const wasAi = aiOn;
    stopAi();
    newGame();
    if (wasAi) startAi();
});

aiBtn.addEventListener('click', () => {
    if (aiOn) stopAi();
    else startAi();
});

/* ---------- 启动 ---------- */
best = loadBest();
bestEl.textContent = best;
grid = emptyGrid();
newGame();
