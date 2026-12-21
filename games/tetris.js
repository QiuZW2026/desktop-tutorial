/* AstroLab · 俄罗斯方块（AI 外挂版）
   经典堆叠消行 + Dellacherie 评估函数外挂 */
'use strict';

const COLS = 10;
const ROWS = 20;
const BEST_KEY = 'av_best_tetris';
const AI_STEP_MS = 55;

const board = document.getElementById('board');
const bctx = board.getContext('2d');
const nextCanvas = document.getElementById('next');
const nctx = nextCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const bestEl = document.getElementById('best');
const newBtn = document.getElementById('new-btn');
const aiBtn = document.getElementById('ai-btn');
const overlay = document.getElementById('overlay');
const ovTitle = document.getElementById('ov-title');
const ovSub = document.getElementById('ov-sub');
const ovPrimary = document.getElementById('ov-primary');
const ovSecond = document.getElementById('ov-second');
const statusEl = document.getElementById('status');
const padBtns = document.querySelectorAll('.t-pad button');

const SHAPES = {
    I: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
    O: [[1, 1], [1, 1]],
    T: [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
    S: [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
    Z: [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
    J: [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
    L: [[0, 0, 1], [1, 1, 1], [0, 0, 0]]
};
const COLORS = { I: '#22d3ee', O: '#fbbf24', T: '#a78bfa', S: '#34d399', Z: '#fb7185', J: '#60a5fa', L: '#fb923c' };
const TYPES = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];

let field = [];
let cur = null;
let nextType = null;
let bag = [];
let score = 0;
let lines = 0;
let level = 1;
let best = 0;
let state = 'idle'; // idle | playing | over
let aiOn = false;
let aiPlan = null;
let aiAcc = 0;
let aiStuck = 0;
let dropAcc = 0;
let lastT = 0;
let bw = 0;
let bh = 0;

/* ---------- 存档 ---------- */
function saveBest(v) {
    try { localStorage.setItem(BEST_KEY, String(v)); } catch (e) { /* ignore */ }
}
function loadBest() {
    try { return parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0; } catch (e) { return 0; }
}

/* ---------- 矩阵与碰撞 ---------- */
function newField() {
    return Array.from({ length: ROWS }, () => new Array(COLS).fill(''));
}

function matKey(m) {
    return m.map((r) => r.join('')).join('');
}

function rotateCW(m) {
    const n = m.length;
    const r = Array.from({ length: n }, () => new Array(n).fill(0));
    for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
            if (m[y][x]) r[x][n - 1 - y] = 1;
        }
    }
    return r;
}

function rotateCCW(m) {
    const n = m.length;
    const r = Array.from({ length: n }, () => new Array(n).fill(0));
    for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
            if (m[y][x]) r[n - 1 - x][y] = 1;
        }
    }
    return r;
}

function collide(m, px, py) {
    for (let y = 0; y < m.length; y++) {
        for (let x = 0; x < m[y].length; x++) {
            if (!m[y][x]) continue;
            const bx = px + x;
            const by = py + y;
            if (bx < 0 || bx >= COLS || by >= ROWS) return true;
            if (by >= 0 && field[by][bx]) return true;
        }
    }
    return false;
}

/* ---------- 7-bag 随机器 ---------- */
function refillBag() {
    const t = TYPES.slice();
    for (let i = t.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = t[i];
        t[i] = t[j];
        t[j] = tmp;
    }
    for (let i = 0; i < t.length; i++) bag.push(t[i]);
}

function nextFromBag() {
    if (!bag.length) refillBag();
    return bag.shift();
}

/* ---------- 游戏流程 ---------- */
function spawn(forceType) {
    const t = forceType || nextType || nextFromBag();
    if (!forceType) nextType = nextFromBag();
    const m = SHAPES[t].map((r) => r.slice());
    cur = { type: t, m, x: Math.floor((COLS - m.length) / 2), y: 0 };
    if (collide(cur.m, cur.x, cur.y)) {
        cur = null;
        gameOver();
        return false;
    }
    return true;
}

function updateHud() {
    if (score > best) { best = score; saveBest(best); }
    scoreEl.textContent = score;
    linesEl.textContent = lines;
    levelEl.textContent = level;
    bestEl.textContent = best;
}

function dropInterval() {
    return Math.max(70, 780 - (level - 1) * 65);
}

function clearRows() {
    let cleared = 0;
    const kept = [];
    for (let y = 0; y < ROWS; y++) {
        let full = true;
        for (let x = 0; x < COLS; x++) {
            if (!field[y][x]) { full = false; break; }
        }
        if (full) cleared++;
        else kept.push(field[y]);
    }
    while (kept.length < ROWS) kept.unshift(new Array(COLS).fill(''));
    field = kept;
    if (cleared) {
        lines += cleared;
        score += [0, 100, 300, 500, 800][cleared] * level;
        level = Math.floor(lines / 10) + 1;
        updateHud();
    }
}

function lockPiece() {
    if (!cur) return;
    const m = cur.m;
    for (let y = 0; y < m.length; y++) {
        for (let x = 0; x < m[y].length; x++) {
            if (!m[y][x]) continue;
            const bx = cur.x + x;
            const by = cur.y + y;
            if (by >= 0 && by < ROWS && bx >= 0 && bx < COLS) field[by][bx] = cur.type;
        }
    }
    cur = null;
    clearRows();
    if (state !== 'playing') return;
    spawn(null);
    draw();
    drawNext();
}

function gameOver() {
    state = 'over';
    aiOn = false;
    aiPlan = null;
    cur = null;
    updateButtons();
    draw();
    showOverlay(
        '游戏结束',
        '本局得分 ' + score + ' · 消行 ' + lines + ' · 最高分 ' + best,
        '🔁 再来一局', () => startGame(false),
        '🤖 AI 外挂代打', () => startGame(true)
    );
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

function updateButtons() {
    aiBtn.classList.toggle('on', aiOn);
    aiBtn.setAttribute('aria-pressed', aiOn ? 'true' : 'false');
    aiBtn.textContent = aiOn ? '⏹ 停止外挂' : '🤖 AI 外挂';
    if (aiOn && state === 'playing') {
        statusEl.hidden = false;
        statusEl.classList.add('live');
        statusEl.textContent = '🤖 AI 外挂运行中… 按任意方向键可随时接管';
    } else {
        statusEl.hidden = true;
        statusEl.classList.remove('live');
    }
}

function startGame(withAi) {
    field = newField();
    bag = [];
    nextType = nextFromBag();
    score = 0;
    lines = 0;
    level = 1;
    aiPlan = null;
    aiAcc = 0;
    aiStuck = 0;
    dropAcc = 0;
    state = 'playing';
    overlay.hidden = true;
    aiOn = !!withAi;
    cur = null;
    updateButtons();
    updateHud();
    spawn(null);
    draw();
    drawNext();
    lastT = performance.now();
}

/* ---------- 玩家 / AI 动作 ---------- */
function applyMove(dx) {
    if (!cur) return false;
    if (!collide(cur.m, cur.x + dx, cur.y)) {
        cur.x += dx;
        draw();
        return true;
    }
    return false;
}

function applyRotate(dir) {
    if (!cur) return false;
    const nm = dir > 0 ? rotateCW(cur.m) : rotateCCW(cur.m);
    const kicks = [0, -1, 1, -2, 2];
    for (let i = 0; i < kicks.length; i++) {
        const k = kicks[i];
        if (!collide(nm, cur.x + k, cur.y)) {
            cur.m = nm;
            cur.x += k;
            draw();
            return true;
        }
    }
    return false;
}

function applySoftDrop() {
    if (state !== 'playing' || !cur) return;
    if (!collide(cur.m, cur.x, cur.y + 1)) {
        cur.y += 1;
        score += 1;
        updateHud();
        draw();
    } else {
        lockPiece();
    }
}

function applyHardDrop() {
    if (state !== 'playing' || !cur) return;
    let d = 0;
    while (!collide(cur.m, cur.x, cur.y + 1)) { cur.y++; d++; }
    score += d * 2;
    updateHud();
    draw();
    lockPiece();
}

function manualAct(act) {
    if (state !== 'playing') return;
    if (aiOn) {
        aiOn = false;
        aiPlan = null;
        dropAcc = 0;
        updateButtons();
    }
    if (act === 'left') applyMove(-1);
    else if (act === 'right') applyMove(1);
    else if (act === 'down') applySoftDrop();
    else if (act === 'rotate') applyRotate(1);
    else if (act === 'rotateCCW') applyRotate(-1);
    else if (act === 'drop') applyHardDrop();
    draw();
}

/* ---------- AI 外挂：Dellacherie 评估 ---------- */
function dropYFor(m, x) {
    let y = -m.length;
    if (collide(m, x, y)) return null;
    while (!collide(m, x, y + 1)) y++;
    return y;
}

function aiChoose(type) {
    let bestScore = -Infinity;
    let bestPlan = null;
    const seen = new Set();
    let m = SHAPES[type].map((r) => r.slice());
    for (let r = 0; r < 4; r++) {
        const key = matKey(m);
        if (!seen.has(key)) {
            seen.add(key);
            for (let x = -m.length; x <= COLS; x++) {
                const y = dropYFor(m, x);
                if (y === null) continue;
                const tmp = [];
                for (let yy = 0; yy < ROWS; yy++) tmp.push(field[yy].slice());
                let ok = true;
                let maxY = -1;
                const pieceRows = [];
                for (let yy = 0; yy < m.length; yy++) {
                    for (let xx = 0; xx < m[yy].length; xx++) {
                        if (!m[yy][xx]) continue;
                        const bx = x + xx;
                        const by = y + yy;
                        if (bx < 0 || bx >= COLS || by < 0 || by >= ROWS) { ok = false; break; }
                        tmp[by][bx] = type;
                        if (by > maxY) maxY = by;
                        pieceRows.push(by);
                    }
                    if (!ok) break;
                }
                if (!ok) continue;

                // 找出填满的行
                const fullSet = new Set();
                for (let yy = 0; yy < ROWS; yy++) {
                    let full = true;
                    for (let xx = 0; xx < COLS; xx++) if (!tmp[yy][xx]) { full = false; break; }
                    if (full) fullSet.add(yy);
                }
                let pieceInCleared = 0;
                if (fullSet.size) {
                    for (let i = 0; i < pieceRows.length; i++) {
                        if (fullSet.has(pieceRows[i])) pieceInCleared++;
                    }
                }
                const eroded = fullSet.size * pieceInCleared;
                const landingHeight = ROWS - maxY;

                // 消行后的棋盘
                const b2 = [];
                for (let yy = 0; yy < ROWS; yy++) {
                    if (!fullSet.has(yy)) b2.push(tmp[yy]);
                }
                while (b2.length < ROWS) b2.unshift(new Array(COLS).fill(''));

                // 行变换
                let rowT = 0;
                for (let yy = 0; yy < ROWS; yy++) {
                    let prev = 1;
                    for (let xx = 0; xx < COLS; xx++) {
                        const c = b2[yy][xx] ? 1 : 0;
                        if (c !== prev) rowT++;
                        prev = c;
                    }
                    if (prev !== 1) rowT++;
                }
                // 列变换 + 空洞
                let colT = 0;
                let holes = 0;
                for (let xx = 0; xx < COLS; xx++) {
                    let prev = 1;
                    let seenBlock = false;
                    for (let yy = ROWS - 1; yy >= 0; yy--) {
                        const c = b2[yy][xx] ? 1 : 0;
                        if (c !== prev) colT++;
                        prev = c;
                    }
                    if (prev !== 0) colT++;
                    // 空洞：同一列中被上方方块盖住的空格
                    for (let yy = 0; yy < ROWS; yy++) {
                        if (b2[yy][xx]) seenBlock = true;
                        else if (seenBlock) holes++;
                    }
                }
                // 井
                let wellSum = 0;
                for (let xx = 0; xx < COLS; xx++) {
                    let depth = 0;
                    for (let yy = 0; yy < ROWS; yy++) {
                        const empty = !b2[yy][xx];
                        const lf = xx === 0 ? true : !!b2[yy][xx - 1];
                        const rf = xx === COLS - 1 ? true : !!b2[yy][xx + 1];
                        if (empty && lf && rf) {
                            depth++;
                            wellSum += depth;
                        } else {
                            depth = 0;
                        }
                    }
                }

                const sc = -4.500158825082766 * landingHeight
                    + 3.4181268101392694 * eroded
                    - 3.2178882868487753 * rowT
                    - 9.348695305445199 * colT
                    - 7.899265427351652 * holes
                    - 3.3855972247263626 * wellSum;
                if (sc > bestScore) {
                    bestScore = sc;
                    bestPlan = { type: type, m: m.map((row) => row.slice()), x: x };
                }
            }
        }
        m = rotateCW(m);
    }
    return bestPlan;
}

function aiAct() {
    if (state !== 'playing' || !cur) return;
    if (!aiPlan || aiPlan.type !== cur.type) {
        aiPlan = aiChoose(cur.type);
        aiStuck = 0;
        if (!aiPlan) applyHardDrop();
        return;
    }
    if (matKey(cur.m) !== matKey(aiPlan.m)) {
        if (!applyRotate(1)) aiStuck++;
        else aiStuck = 0;
        if (aiStuck > 8) { aiPlan = null; aiStuck = 0; applyHardDrop(); }
        return;
    }
    if (cur.x < aiPlan.x) {
        if (!applyMove(1)) { aiPlan = null; applyHardDrop(); }
        return;
    }
    if (cur.x > aiPlan.x) {
        if (!applyMove(-1)) { aiPlan = null; applyHardDrop(); }
        return;
    }
    aiPlan = null;
    aiStuck = 0;
    applyHardDrop();
}

/* ---------- 绘制 ---------- */
function roundRect(c, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + rr, y);
    c.arcTo(x + w, y, x + w, y + h, rr);
    c.arcTo(x + w, y + h, x, y + h, rr);
    c.arcTo(x, y + h, x, y, rr);
    c.arcTo(x, y, x + w, y, rr);
    c.closePath();
}

function drawBlock(c, px, py, cw, ch, color, alpha) {
    const pad = Math.max(1, cw * 0.07);
    const x = px + pad;
    const y = py + pad;
    const w = cw - pad * 2;
    const h = ch - pad * 2;
    c.save();
    if (alpha !== undefined) c.globalAlpha = alpha;
    roundRect(c, x, y, w, h, cw * 0.18);
    c.fillStyle = color;
    c.fill();
    const g = c.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, 'rgba(255,255,255,0.4)');
    g.addColorStop(0.42, 'rgba(255,255,255,0.06)');
    g.addColorStop(1, 'rgba(0,0,0,0.24)');
    c.fillStyle = g;
    c.fill();
    c.restore();
}

function draw() {
    if (!bw) return;
    const c = bctx;
    const cw = bw / COLS;
    const ch = bh / ROWS;
    c.clearRect(0, 0, bw, bh);

    c.fillStyle = 'rgba(148, 163, 184, 0.055)';
    for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
            if ((x + y) % 2 === 0) {
                roundRect(c, x * cw + 1, y * ch + 1, cw - 2, ch - 2, cw * 0.16);
                c.fill();
            }
        }
    }
    for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
            const t = field[y] && field[y][x];
            if (t) drawBlock(c, x * cw, y * ch, cw, ch, COLORS[t]);
        }
    }
    if (cur) {
        let gy = cur.y;
        while (!collide(cur.m, cur.x, gy + 1)) gy++;
        if (gy > cur.y) {
            for (let yy = 0; yy < cur.m.length; yy++) {
                for (let xx = 0; xx < cur.m[yy].length; xx++) {
                    if (!cur.m[yy][xx]) continue;
                    const by = gy + yy;
                    if (by >= 0) drawBlock(c, (cur.x + xx) * cw, by * ch, cw, ch, COLORS[cur.type], 0.22);
                }
            }
        }
        for (let yy = 0; yy < cur.m.length; yy++) {
            for (let xx = 0; xx < cur.m[yy].length; xx++) {
                if (!cur.m[yy][xx]) continue;
                const by = cur.y + yy;
                if (by >= 0) drawBlock(c, (cur.x + xx) * cw, by * ch, cw, ch, COLORS[cur.type]);
            }
        }
    }
}

function drawNext() {
    const c = nctx;
    const W = nextCanvas.width;
    const H = nextCanvas.height;
    c.clearRect(0, 0, W, H);
    if (!nextType) return;
    const m = SHAPES[nextType];
    let minX = 9, maxX = -1, minY = 9, maxY = -1;
    for (let y = 0; y < m.length; y++) {
        for (let x = 0; x < m[y].length; x++) {
            if (!m[y][x]) continue;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
        }
    }
    const cols = maxX - minX + 1;
    const rows = maxY - minY + 1;
    const cn = Math.floor(Math.min((W - 18) / cols, (H - 18) / rows, 28));
    const ox = (W - cols * cn) / 2;
    const oy = (H - rows * cn) / 2;
    for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
            if (!m[y][x]) continue;
            drawBlock(c, ox + (x - minX) * cn, oy + (y - minY) * cn, cn, cn, COLORS[nextType]);
        }
    }
}

function fitBoard() {
    const rect = board.getBoundingClientRect();
    const w = Math.round(rect.width || 320);
    const h = Math.round(rect.height || w * 2);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    bw = w;
    bh = h;
    board.width = Math.max(1, Math.round(w * dpr));
    board.height = Math.max(1, Math.round(h * dpr));
    bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
}

/* ---------- 主循环 ---------- */
function tick() {
    const now = performance.now();
    let dt = now - lastT;
    lastT = now;
    if (!(dt > 0)) dt = 16;
    if (dt > 100) dt = 100;
    if (state !== 'playing') return;
    if (aiOn) {
        aiAcc += dt;
        let guard = 0;
        while (state === 'playing' && aiAcc >= AI_STEP_MS && guard < 4) {
            aiAcc -= AI_STEP_MS;
            aiAct();
            guard++;
        }
    } else {
        dropAcc += dt;
        const interval = dropInterval();
        while (state === 'playing' && dropAcc >= interval) {
            dropAcc -= interval;
            if (!cur) break;
            if (!collide(cur.m, cur.x, cur.y + 1)) {
                cur.y += 1;
            } else {
                lockPiece();
            }
        }
        if (state !== 'playing') dropAcc = 0;
    }
    draw();
}

/* ---------- 输入 ---------- */
window.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const code = e.code;
    let act = null;
    if (code === 'ArrowLeft' || code === 'KeyA') act = 'left';
    else if (code === 'ArrowRight' || code === 'KeyD') act = 'right';
    else if (code === 'ArrowDown' || code === 'KeyS') act = 'down';
    else if (code === 'ArrowUp' || code === 'KeyW' || code === 'KeyX') act = 'rotate';
    else if (code === 'KeyZ') act = 'rotateCCW';
    else if (code === 'Space') act = 'drop';
    if (!act) return;
    if (state !== 'playing') return;
    e.preventDefault();
    manualAct(act);
});

padBtns.forEach((btn) => {
    btn.addEventListener('click', () => manualAct(btn.dataset.act));
});

newBtn.addEventListener('click', () => {
    startGame(state === 'playing' ? aiOn : false);
});

aiBtn.addEventListener('click', () => {
    if (state !== 'playing') {
        startGame(true);
        return;
    }
    if (aiOn) {
        aiOn = false;
        aiPlan = null;
        dropAcc = 0;
        updateButtons();
    } else {
        aiOn = true;
        aiPlan = null;
        aiAcc = 0;
        updateButtons();
    }
});

window.addEventListener('resize', fitBoard);

/* ---------- 启动 ---------- */
best = loadBest();
field = newField();
state = 'idle';
updateHud();
updateButtons();
fitBoard();
drawNext();
showOverlay(
    '准备好了吗？',
    '经典堆叠消行；也可以开启外挂，让 AI 自动帮你玩',
    '▶ 开始游戏', () => startGame(false),
    '🤖 AI 外挂代打', () => startGame(true)
);
lastT = performance.now();
setInterval(tick, 33);
