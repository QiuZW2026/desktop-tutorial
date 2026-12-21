/* AstroLab · 贪吃蛇（AI 进化版）
   经典贪吃蛇 + BFS 寻路 / 洪水填充 AI */
'use strict';

const COLS = 20;
const ROWS = 20;
const BEST_KEY = 'av_best_snake';

const board = document.getElementById('board');
const ctx = board.getContext('2d');
const scoreEl = document.getElementById('score');
const bestEl = document.getElementById('best');
const startBtn = document.getElementById('start-btn');
const aiBtn = document.getElementById('ai-btn');
const overlay = document.getElementById('overlay');
const ovTitle = document.getElementById('ov-title');
const ovSub = document.getElementById('ov-sub');
const ovPrimary = document.getElementById('ov-primary');
const ovSecond = document.getElementById('ov-second');
const statusEl = document.getElementById('status');
const dpadBtns = document.querySelectorAll('.dpad-btn');

const DIRS = [
    { x: 0, y: -1 }, // 上
    { x: 1, y: 0 },  // 右
    { x: 0, y: 1 },  // 下
    { x: -1, y: 0 }  // 左
];
const DIR_NAMES = {
    up: { x: 0, y: -1 },
    right: { x: 1, y: 0 },
    down: { x: 0, y: 1 },
    left: { x: -1, y: 0 }
};

let snake = [];
let dir = { x: 1, y: 0 };
let pendingDirs = [];
let food = null;
let apples = 0;
let score = 0;
let best = 0;
let state = 'idle'; // idle | playing | over
let aiOn = false;
let tickTimer = null;
let session = 0;
let view = 0;
let lastFrame = 0;

/* ---------- 存档 ---------- */
function saveBest(v) {
    try { localStorage.setItem(BEST_KEY, String(v)); } catch (e) { /* ignore */ }
}
function loadBest() {
    try { return parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0; } catch (e) { return 0; }
}

function inBounds(x, y) { return x >= 0 && x < COLS && y >= 0 && y < ROWS; }
function isSame(a, b) { return a.x === b.x && a.y === b.y; }
function isReverse(a, b) { return a.x === -b.x && a.y === -b.y; }

/* ---------- 回合逻辑 ---------- */
function resetRound() {
    snake = [{ x: 9, y: 10 }, { x: 8, y: 10 }, { x: 7, y: 10 }];
    dir = { x: 1, y: 0 };
    pendingDirs = [];
    apples = 0;
    score = 0;
    scoreEl.textContent = '0';
    spawnFood();
}

function spawnFood() {
    const free = [];
    for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
            let occ = false;
            for (let i = 0; i < snake.length; i++) {
                if (snake[i].x === x && snake[i].y === y) { occ = true; break; }
            }
            if (!occ) free.push({ x, y });
        }
    }
    food = free.length ? free[Math.floor(Math.random() * free.length)] : null;
}

function stepMs() {
    if (aiOn) return 62;
    return Math.max(78, 140 - apples * 3);
}

function scheduleTick(ms) {
    clearTimeout(tickTimer);
    if (state !== 'playing') return;
    const s = session;
    tickTimer = setTimeout(() => {
        if (s !== session) return;
        tick();
    }, ms);
}

function tick() {
    if (state !== 'playing') return;
    if (aiOn) {
        const d = aiNextDir();
        if (d) pendingDirs = [d];
    }
    if (pendingDirs.length) {
        const nd = pendingDirs.shift();
        if (nd && !isReverse(nd, dir)) dir = nd;
    }
    const head = snake[0];
    const nx = head.x + dir.x;
    const ny = head.y + dir.y;
    if (!inBounds(nx, ny)) { gameOver(); return; }
    const willEat = !!(food && nx === food.x && ny === food.y);
    const limit = willEat ? snake.length : snake.length - 1;
    for (let i = 0; i < limit; i++) {
        if (snake[i].x === nx && snake[i].y === ny) { gameOver(); return; }
    }
    snake.unshift({ x: nx, y: ny });
    if (willEat) {
        apples++;
        score += 10;
        if (score > best) { best = score; saveBest(best); }
        scoreEl.textContent = score;
        bestEl.textContent = best;
        if (snake.length >= COLS * ROWS) { winGame(); return; }
        spawnFood();
    } else {
        snake.pop();
    }
    draw(lastFrame);
    scheduleTick(stepMs());
}

function gameOver() {
    state = 'over';
    clearTimeout(tickTimer);
    aiOn = false;
    updateButtons();
    draw(lastFrame);
    showOverlay(
        '游戏结束',
        '吃到 ' + apples + ' 个苹果 · 得分 ' + score + ' · 最高分 ' + best,
        '🔁 再来一局', () => startGame(false),
        '🤖 看 AI 玩', () => startGame(true)
    );
}

function winGame() {
    state = 'over';
    clearTimeout(tickTimer);
    aiOn = false;
    updateButtons();
    draw(lastFrame);
    showOverlay(
        '🏆 通关！',
        '你填满了整个棋盘！得分 ' + score,
        '🔁 再来一局', () => startGame(false),
        '🤖 看 AI 玩', () => startGame(true)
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
    aiBtn.textContent = aiOn ? '⏹ 停止 AI' : '🤖 看 AI 玩';
    startBtn.textContent = state === 'playing' ? '🔁 重开' : '▶ 开始';
    if (aiOn && state === 'playing') {
        statusEl.hidden = false;
        statusEl.classList.add('live');
        statusEl.textContent = '🤖 AI 正在看路… 按方向键 / 方向按钮可随时接管';
    } else {
        statusEl.hidden = true;
        statusEl.classList.remove('live');
    }
}

function startGame(withAi) {
    session++;
    clearTimeout(tickTimer);
    resetRound();
    state = 'playing';
    overlay.hidden = true;
    aiOn = !!withAi;
    updateButtons();
    draw(lastFrame);
    scheduleTick(aiOn ? 70 : 150);
}

/* ---------- AI 寻路 ---------- */
function dirOf(a, b) {
    if (b.x > a.x) return DIR_NAMES.right;
    if (b.x < a.x) return DIR_NAMES.left;
    if (b.y > a.y) return DIR_NAMES.down;
    return DIR_NAMES.up;
}

function bfsPath() {
    if (!food) return null;
    const head = snake[0];
    const blocked = new Uint8Array(COLS * ROWS);
    // 尾巴下一步会让位，因此不封锁（蛇头所在格也放行，作为起点）
    for (let i = 0; i < snake.length - 1; i++) blocked[snake[i].y * COLS + snake[i].x] = 1;
    const start = head.y * COLS + head.x;
    const target = food.y * COLS + food.x;
    if (start === target) return null;
    const prev = new Int32Array(COLS * ROWS).fill(-2);
    prev[start] = -1;
    const queue = [start];
    let qi = 0;
    while (qi < queue.length) {
        const cur = queue[qi++];
        if (cur === target) break;
        const cx = cur % COLS;
        const cy = (cur / COLS) | 0;
        for (let k = 0; k < 4; k++) {
            const nx = cx + DIRS[k].x;
            const ny = cy + DIRS[k].y;
            if (!inBounds(nx, ny)) continue;
            const ni = ny * COLS + nx;
            if (prev[ni] !== -2 || blocked[ni]) continue;
            prev[ni] = cur;
            queue.push(ni);
        }
    }
    if (prev[target] === -2) return null;
    const cells = [];
    let cur = target;
    while (cur !== start && cur >= 0) {
        cells.push({ x: cur % COLS, y: (cur / COLS) | 0 });
        cur = prev[cur];
    }
    cells.reverse();
    return cells;
}

function simulatePath(path) {
    let sn = snake.map((c) => ({ x: c.x, y: c.y }));
    for (let i = 0; i < path.length; i++) {
        const cell = path[i];
        const eat = i === path.length - 1 && food && cell.x === food.x && cell.y === food.y;
        const limit = eat ? sn.length : sn.length - 1;
        for (let j = 0; j < limit; j++) {
            if (sn[j].x === cell.x && sn[j].y === cell.y) return null;
        }
        sn.unshift({ x: cell.x, y: cell.y });
        if (!eat) sn.pop();
    }
    return sn;
}

function canReachTail(sn) {
    if (sn.length <= 2) return true;
    const blocked = new Uint8Array(COLS * ROWS);
    for (let i = 0; i < sn.length - 1; i++) blocked[sn[i].y * COLS + sn[i].x] = 1;
    const start = sn[0].y * COLS + sn[0].x;
    const target = sn[sn.length - 1].y * COLS + sn[sn.length - 1].x;
    const seen = new Uint8Array(COLS * ROWS);
    seen[start] = 1;
    const queue = [start];
    let qi = 0;
    while (qi < queue.length) {
        const cur = queue[qi++];
        if (cur === target) return true;
        const cx = cur % COLS;
        const cy = (cur / COLS) | 0;
        for (let k = 0; k < 4; k++) {
            const nx = cx + DIRS[k].x;
            const ny = cy + DIRS[k].y;
            if (!inBounds(nx, ny)) continue;
            const ni = ny * COLS + nx;
            if (seen[ni] || blocked[ni]) continue;
            seen[ni] = 1;
            queue.push(ni);
        }
    }
    return false;
}

function floodCount(sn) {
    const blocked = new Uint8Array(COLS * ROWS);
    for (let i = 0; i < sn.length - 1; i++) blocked[sn[i].y * COLS + sn[i].x] = 1;
    const start = sn[0].y * COLS + sn[0].x;
    const seen = new Uint8Array(COLS * ROWS);
    seen[start] = 1;
    const queue = [start];
    let qi = 0;
    while (qi < queue.length) {
        const cur = queue[qi++];
        const cx = cur % COLS;
        const cy = (cur / COLS) | 0;
        for (let k = 0; k < 4; k++) {
            const nx = cx + DIRS[k].x;
            const ny = cy + DIRS[k].y;
            if (!inBounds(nx, ny)) continue;
            const ni = ny * COLS + nx;
            if (seen[ni] || blocked[ni]) continue;
            seen[ni] = 1;
            queue.push(ni);
        }
    }
    return queue.length;
}

function stepSnake(sn, d, eat) {
    const out = [{ x: sn[0].x + d.x, y: sn[0].y + d.y }];
    const keep = eat ? sn.length : sn.length - 1;
    for (let i = 0; i < keep; i++) out.push({ x: sn[i].x, y: sn[i].y });
    return out;
}

function aiNextDir() {
    const head = snake[0];
    const path = bfsPath();
    if (path && path.length) {
        const sim = simulatePath(path);
        if (sim && canReachTail(sim)) return dirOf(head, path[0]);
    }
    let bestD = null;
    let bestScore = -Infinity;
    for (let k = 0; k < 4; k++) {
        const d = DIRS[k];
        if (isReverse(d, dir)) continue;
        const nx = head.x + d.x;
        const ny = head.y + d.y;
        if (!inBounds(nx, ny)) continue;
        const eat = !!(food && nx === food.x && ny === food.y);
        const limit = eat ? snake.length : snake.length - 1;
        let hit = false;
        for (let i = 0; i < limit; i++) {
            if (snake[i].x === nx && snake[i].y === ny) { hit = true; break; }
        }
        if (hit) continue;
        const sim = stepSnake(snake, d, eat);
        let sc = floodCount(sim) * 10 + Math.random();
        if (canReachTail(sim)) sc += 100000;
        if (sc > bestScore) { bestScore = sc; bestD = d; }
    }
    return bestD;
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

function draw(now) {
    if (!view) return;
    const W = view;
    const cs = W / COLS;
    ctx.clearRect(0, 0, W, W);

    for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
            if ((x + y) % 2 === 0) {
                ctx.fillStyle = 'rgba(148, 163, 184, 0.055)';
                roundRect(ctx, x * cs + 1.5, y * cs + 1.5, cs - 3, cs - 3, cs * 0.22);
                ctx.fill();
            }
        }
    }

    if (food) {
        const pulse = 0.5 + 0.5 * Math.sin((now || 0) / 220);
        const fx = (food.x + 0.5) * cs;
        const fy = (food.y + 0.5) * cs;
        const rad = cs * (0.3 + 0.05 * pulse);
        ctx.save();
        ctx.shadowColor = 'rgba(251, 113, 133, 0.9)';
        ctx.shadowBlur = 10 + pulse * 10;
        const g = ctx.createRadialGradient(fx - rad * 0.3, fy - rad * 0.35, rad * 0.1, fx, fy, rad);
        g.addColorStop(0, '#fecdd3');
        g.addColorStop(0.35, '#fb7185');
        g.addColorStop(1, '#e11d48');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(fx, fy, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
        ctx.beginPath();
        ctx.arc(fx - rad * 0.32, fy - rad * 0.32, rad * 0.2, 0, Math.PI * 2);
        ctx.fill();
    }

    const n = snake.length;
    for (let i = n - 1; i >= 0; i--) {
        const seg = snake[i];
        const t = n > 1 ? i / (n - 1) : 0;
        const cr = Math.round(0 + 129 * t);
        const cg = Math.round(212 + (140 - 212) * t);
        const cb = Math.round(255 + (248 - 255) * t);
        const pad = cs * 0.08 + t * cs * 0.03;
        ctx.save();
        if (i === 0) {
            ctx.shadowColor = 'rgba(0, 212, 255, 0.65)';
            ctx.shadowBlur = 14;
        }
        ctx.fillStyle = 'rgb(' + cr + ',' + cg + ',' + cb + ')';
        roundRect(ctx, seg.x * cs + pad, seg.y * cs + pad, cs - pad * 2, cs - pad * 2, cs * 0.3);
        ctx.fill();
        ctx.restore();
        if (i === 0) {
            const cx = (seg.x + 0.5) * cs;
            const cy = (seg.y + 0.5) * cs;
            const px = -dir.y;
            const py = dir.x;
            const eo = cs * 0.17;
            const es = cs * 0.085;
            ctx.fillStyle = '#04101f';
            ctx.beginPath();
            ctx.arc(cx + dir.x * eo + px * cs * 0.2, cy + dir.y * eo + py * cs * 0.2, es, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(cx + dir.x * eo - px * cs * 0.2, cy + dir.y * eo - py * cs * 0.2, es, 0, Math.PI * 2);
            ctx.fill();
        }
    }
}

function fit() {
    const rect = board.getBoundingClientRect();
    const size = Math.round(rect.width || 470);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    view = size;
    board.width = Math.round(size * dpr);
    board.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(lastFrame);
}

function frame(now) {
    lastFrame = now || 0;
    draw(lastFrame);
    requestAnimationFrame(frame);
}

/* ---------- 输入 ---------- */
function queueDir(d) {
    if (!d) return;
    const ref = pendingDirs.length ? pendingDirs[pendingDirs.length - 1] : dir;
    if (isSame(d, ref) || isReverse(d, ref)) return;
    if (pendingDirs.length >= 2) return;
    pendingDirs.push(d);
}

function humanDir(name) {
    if (state !== 'playing') return;
    if (aiOn) {
        aiOn = false;
        updateButtons();
        scheduleTick(stepMs());
    }
    queueDir(DIR_NAMES[name]);
}

window.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const map = { ArrowUp: 'up', KeyW: 'up', ArrowRight: 'right', KeyD: 'right', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left' };
    const name = map[e.code];
    if (!name) return;
    e.preventDefault();
    humanDir(name);
});

dpadBtns.forEach((btn) => {
    btn.addEventListener('click', () => humanDir(btn.dataset.dir));
});

let ptr = null;
board.addEventListener('pointerdown', (e) => {
    ptr = { x: e.clientX, y: e.clientY, id: e.pointerId };
    if (board.setPointerCapture) {
        try { board.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    }
});
board.addEventListener('pointerup', (e) => {
    if (!ptr || e.pointerId !== ptr.id) return;
    const dx = e.clientX - ptr.x;
    const dy = e.clientY - ptr.y;
    ptr = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    humanDir(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
});
board.addEventListener('pointercancel', () => { ptr = null; });

startBtn.addEventListener('click', () => {
    startGame(state === 'playing' ? aiOn : false);
});

aiBtn.addEventListener('click', () => {
    if (aiOn) {
        aiOn = false;
        updateButtons();
        if (state === 'playing') scheduleTick(stepMs());
    } else if (state === 'playing') {
        aiOn = true;
        pendingDirs = [];
        updateButtons();
        scheduleTick(70);
    } else {
        startGame(true);
    }
});

window.addEventListener('resize', fit);

/* ---------- 启动 ---------- */
best = loadBest();
bestEl.textContent = best;
resetRound();
state = 'idle';
updateButtons();
fit();
showOverlay(
    '准备好了吗？',
    '吃掉苹果变长，别撞墙也别咬到自己',
    '▶ 开始游戏', () => startGame(false),
    '🤖 看 AI 玩', () => startGame(true)
);
requestAnimationFrame(frame);
