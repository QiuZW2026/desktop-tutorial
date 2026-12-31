/* =========================================================
   足迹地图 · 交互脚本
   - 彩色中国地图（省份数据见 map-data.js）/ 示例记忆卡
   - 角落口袋抽屉：游戏角 / 收音机（Web Audio 实时合成 + 实时频谱）
   ========================================================= */
(() => {
    'use strict';

    const $ = (sel, root = document) => root.querySelector(sel);
    const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
    const reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    /* ---------- 轻提示 ---------- */
    let toastTimer = null;
    function toast(msg, ms = 2600) {
        const el = $('#toast');
        if (!el) return;
        el.textContent = msg;
        el.classList.add('show');
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(() => el.classList.remove('show'), ms);
    }

    function syncScrollLock() {
        const locked = $$('.drawer.open').length > 0 || $$('.modal').some((m) => !m.hidden);
        document.body.classList.toggle('no-scroll', locked);
    }

    /* ---------- 导航栏 + 移动端菜单 ---------- */
    function initHeader() {
        const header = $('#site-header');
        if (!header) return;
        const btn = $('#menu-btn');
        if (btn) {
            btn.addEventListener('click', () => {
                const open = header.classList.toggle('open');
                btn.setAttribute('aria-expanded', open ? 'true' : 'false');
            });
        }
        $$('.nav-links a').forEach((a) => a.addEventListener('click', () => {
            header.classList.remove('open');
            if (btn) btn.setAttribute('aria-expanded', 'false');
        }));
    }

    /* ---------- 滚动显现 ---------- */
    function initReveal() {
        const els = $$('.reveal');
        if (!els.length) return;
        if (reduceMotion || !('IntersectionObserver' in window)) {
            els.forEach((el) => el.classList.add('visible'));
            return;
        }
        const io = new IntersectionObserver((entries) => {
            entries.forEach((en) => {
                if (en.isIntersecting) {
                    en.target.classList.add('visible');
                    io.unobserve(en.target);
                }
            });
        }, { threshold: 0.08, rootMargin: '0px 0px -30px 0px' });
        els.forEach((el) => io.observe(el));
    }

    /* =========================================================
       足迹地图：彩色中国地图 + 示例记忆卡
       ========================================================= */
    const DEMO_PINS = [
        { city: '北京', prov: '北京市', emoji: '🏮', title: '胡同里的第一场雪', place: '北京 · 东城区', time: '2026.01.18 14:20', desc: '下雪的午后，胡同口飘着糖炒栗子的味道。房东阿姨说，这是今年最像冬天的一天。', dur: '0:12', g: ['#8B5CF6', '#FF5FA8'] },
        { city: '哈尔滨', prov: '黑龙江省', emoji: '❄️', title: '冰雪大世界冻红了鼻子', place: '黑龙江 · 哈尔滨', time: '2026.01.05 19:40', desc: '零下 26 度，手里举着马迭尔冰棍，四周全是会发光的冰城堡。', dur: '0:09', g: ['#2F6BFF', '#22B8E6'] },
        { city: '西安', prov: '陕西省', emoji: '🥟', title: '回民街的肉夹馍', place: '陕西 · 西安', time: '2026.04.12 12:10', desc: '排了二十分钟的队，第一口就觉得值。老板说，馍要现烤的才脆。', dur: '0:07', g: ['#FF4B4B', '#FF7A1A'] },
        { city: '成都', prov: '四川省', emoji: '🐼', title: '熊猫基地的早晨', place: '四川 · 成都', time: '2026.05.03 09:30', desc: '八点半，两只滚滚刚开始啃竹子，围观群众比熊猫还激动。', dur: '0:15', g: ['#25C685', '#22B8E6'] },
        { city: '拉萨', prov: '西藏自治区', emoji: '🏔️', title: '布达拉宫下的阳光', place: '西藏 · 拉萨', time: '2026.07.21 16:05', desc: '云很低，阳光很晒，转经的人走得不紧不慢。', dur: '0:11', g: ['#FFB81F', '#FF4B4B'] },
        { city: '上海', prov: '上海市', emoji: '🌃', title: '外滩的晚风', place: '上海 · 黄浦', time: '2026.03.02 19:45', desc: '轮渡靠岸的时候，对岸的灯刚好全亮起来。风有点大，但值得。', dur: '0:08', g: ['#7C4DFF', '#2F6BFF'] },
        { city: '广州', prov: '广东省', emoji: '🍵', title: '一盅两件的早茶', place: '广东 · 广州', time: '2026.08.09 08:40', desc: '虾饺、凤爪、流沙包，一壶普洱喝到中午。阿姨说，慢慢饮啦。', dur: '0:10', g: ['#FF7A1A', '#FFB81F'] }
    ];

    function initMap() {
        const stage = $('#map-stage');
        const data = window.CHINA_MAP;
        if (!stage || !data) return;

        const NS = 'http://www.w3.org/2000/svg';
        const mk = (tag, attrs) => {
            const el = document.createElementNS(NS, tag);
            if (attrs) Object.keys(attrs).forEach((k) => el.setAttribute(k, attrs[k]));
            return el;
        };

        const svg = mk('svg', {
            viewBox: '0 0 ' + data.w + ' ' + data.h,
            id: 'china-map',
            role: 'img',
            'aria-label': '中国地图：点击省份查看，点击彩色圆点打开示例记忆卡'
        });

        const gProv = mk('g');
        data.provinces.forEach((p) => {
            const g = mk('g', { 'class': 'prov' });
            g.dataset.id = p.id;
            g.dataset.name = p.name;
            g.dataset.short = p.short;
            const path = mk('path', { d: p.d, fill: p.color, 'fill-rule': 'evenodd' });
            g.appendChild(path);
            gProv.appendChild(g);
        });
        svg.appendChild(gProv);

        /* 南海诸岛插图 */
        const inset = data.inset;
        const ig = mk('g', { 'class': 'inset-box', transform: 'translate(' + (data.w - inset.w - 10) + ',' + (data.h - inset.h - 10) + ')' });
        ig.appendChild(mk('rect', { 'class': 'inset-bg', x: 0, y: 0, width: inset.w, height: inset.h, rx: 8 }));
        inset.frame.forEach((d) => ig.appendChild(mk('path', { 'class': 'inset-jd', d: d })));
        inset.dots.forEach((pt) => ig.appendChild(mk('circle', { 'class': 'inset-dot', cx: pt[0], cy: pt[1], r: 1.3 })));
        const label = mk('text', { 'class': 'inset-label', x: inset.w / 2, y: inset.h - 6, 'text-anchor': 'middle' });
        label.textContent = '南海诸岛';
        ig.appendChild(label);
        svg.appendChild(ig);

        stage.appendChild(svg);

        /* 示例记忆点图层 */
        const layer = document.createElement('div');
        layer.className = 'pin-layer';
        layer.style.position = 'absolute';
        layer.style.inset = '0';
        stage.appendChild(layer);

        const provPins = {};
        const pinEls = [];
        DEMO_PINS.forEach((pin, i) => {
            const xy = data.cities[pin.city];
            if (!xy) return;
            provPins[pin.prov] = (provPins[pin.prov] || 0) + 1;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'map-pin';
            btn.style.left = (xy[0] / data.w * 100) + '%';
            btn.style.top = (xy[1] / data.h * 100) + '%';
            btn.style.animationDelay = (0.15 + i * 0.08) + 's';
            btn.setAttribute('aria-label', '示例记忆：' + pin.title);
            btn.innerHTML = '<span class="pin-pulse"></span><span class="pin-bubble" style="background:' + pin.g[0] + '">' + pin.emoji + '</span>';
            layer.appendChild(btn);
            pinEls.push({ btn: btn, pin: pin });
        });

        const provEls = $$('.prov', svg);
        const tooltip = $('#map-tooltip');
        const picked = $('#prov-picked');
        const wrap = tooltip ? tooltip.parentElement : null;
        const memoryModal = $('#memory-modal');

        function provShort(name) {
            const g = provEls.find((el) => el.dataset.name === name);
            return g ? g.dataset.short : name;
        }

        function selectProvince(name) {
            provEls.forEach((g) => g.classList.toggle('active', g.dataset.name === name));
            const count = provPins[name] || 0;
            if (picked) {
                picked.textContent = '当前选中：' + provShort(name) + (count ? ' · 示例记忆 ' + count + ' 个' : ' · 还没点亮 🌱');
            }
        }

        function clearPinActive() {
            pinEls.forEach((o) => o.btn.classList.remove('active'));
        }

        function openMemory(pin, btn) {
            if (!memoryModal) return;
            clearPinActive();
            if (btn) btn.classList.add('active');
            $('#memory-emoji').textContent = pin.emoji;
            $('#memory-title').textContent = pin.title;
            $('#memory-place').textContent = '📍 ' + pin.place;
            $('#memory-time').textContent = '🕒 ' + pin.time;
            $('#memory-desc').textContent = pin.desc;
            $('#memory-dur').textContent = pin.dur;
            const cover = $('#memory-cover');
            cover.style.setProperty('--g1', pin.g[0]);
            cover.style.setProperty('--g2', pin.g[1]);
            memoryModal.hidden = false;
            syncScrollLock();
        }

        function closeMemory() {
            if (memoryModal) memoryModal.hidden = true;
            clearPinActive();
            syncScrollLock();
        }

        pinEls.forEach((o) => o.btn.addEventListener('click', (e) => {
            e.stopPropagation();
            selectProvince(o.pin.prov);
            openMemory(o.pin, o.btn);
        }));

        if (memoryModal) {
            const mc = $('#memory-close');
            if (mc) mc.addEventListener('click', closeMemory);
            memoryModal.addEventListener('click', (e) => { if (e.target === memoryModal) closeMemory(); });
        }

        provEls.forEach((g) => {
            g.addEventListener('mousemove', (e) => {
                if (!tooltip || !wrap) return;
                const name = g.dataset.name;
                const count = provPins[name] || 0;
                tooltip.innerHTML = g.dataset.short + '<small>' + (count ? '✨ 示例记忆 ' + count + ' 个' : '还没点亮') + '</small>';
                tooltip.hidden = false;
                const r = wrap.getBoundingClientRect();
                tooltip.style.left = (e.clientX - r.left) + 'px';
                tooltip.style.top = (e.clientY - r.top) + 'px';
            });
            g.addEventListener('mouseleave', () => { if (tooltip) tooltip.hidden = true; });
            g.addEventListener('click', () => selectProvince(g.dataset.name));
        });

        /* 离开地图区域时隐藏提示 */
        svg.addEventListener('mouseleave', () => { if (tooltip) tooltip.hidden = true; });
    }

    /* =========================================================
       角落口袋：游戏角 / 收音机 抽屉
       ========================================================= */
    function initDrawers() {
        const mask = $('#drawer-mask');
        const drawers = { games: $('#drawer-games'), radio: $('#drawer-radio') };
        const btns = { games: $('#dock-games'), radio: $('#dock-radio') };

        function closeAll() {
            Object.keys(drawers).forEach((k) => {
                if (!drawers[k]) return;
                drawers[k].classList.remove('open');
                drawers[k].setAttribute('aria-hidden', 'true');
                if (btns[k]) btns[k].setAttribute('aria-expanded', 'false');
            });
            if (mask) mask.hidden = true;
            syncScrollLock();
        }

        function open(k) {
            Object.keys(drawers).forEach((n) => {
                if (!drawers[n]) return;
                const on = n === k;
                drawers[n].classList.toggle('open', on);
                drawers[n].setAttribute('aria-hidden', on ? 'false' : 'true');
                if (btns[n]) btns[n].setAttribute('aria-expanded', on ? 'true' : 'false');
            });
            if (mask) mask.hidden = false;
            syncScrollLock();
        }

        Object.keys(btns).forEach((k) => {
            if (!btns[k] || !drawers[k]) return;
            btns[k].addEventListener('click', () => {
                if (drawers[k].classList.contains('open')) closeAll();
                else open(k);
            });
        });

        if (mask) mask.addEventListener('click', closeAll);
        $$('[data-close-drawer]').forEach((b) => b.addEventListener('click', closeAll));
        closeAll();
    }

    /* ---------- 游戏大厅：读取本机最高分 / 战绩 ---------- */
    function initArcade() {
        const cards = $$('.game-best[data-game]');
        if (!cards.length) return;
        const ls = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
        const fmtNum = (v) => Number(v).toLocaleString('en-US');
        const best = (key) => {
            const v = parseInt(ls(key) || '0', 10) || 0;
            return v > 0 ? '🏆 本机最高分 ' + fmtNum(v) : '';
        };
        const fmt = {
            '2048': () => best('av_best_2048'),
            snake: () => best('av_best_snake'),
            tetris: () => best('av_best_tetris'),
            gomoku: () => {
                try {
                    const s = JSON.parse(ls('av_gomoku_stats') || '{}');
                    if (s && (s.w || s.l || s.d)) return '🏆 本机战绩 ' + (s.w || 0) + ' 胜 ' + (s.l || 0) + ' 负';
                } catch (e) { /* ignore */ }
                return '';
            }
        };
        cards.forEach((el) => {
            const f = fmt[el.dataset.game];
            let txt = '';
            try { txt = f ? f() : ''; } catch (e) { txt = ''; }
            if (txt) el.textContent = txt;
        });
    }

    /* ---------- 提示弹窗：登录 / 定位（即将开放） ---------- */
    function initNotices() {
        const modal = $('#notice-modal');
        if (!modal) return;
        const hide = () => {
            modal.hidden = true;
            syncScrollLock();
        };
        const show = (emoji, title, text) => {
            $('#notice-emoji').textContent = emoji;
            $('#notice-title').textContent = title;
            $('#notice-text').textContent = text;
            modal.hidden = false;
            syncScrollLock();
        };
        const closeBtn = $('#notice-close');
        const okBtn = $('#notice-ok');
        if (closeBtn) closeBtn.addEventListener('click', hide);
        if (okBtn) okBtn.addEventListener('click', hide);
        modal.addEventListener('click', (e) => { if (e.target === modal) hide(); });

        const loginBtn = $('#login-btn');
        if (loginBtn) {
            loginBtn.addEventListener('click', () => show(
                '🔐', '账号登录正在搭建中',
                '下一版会接入真正的账号密码登录（方案 B · 云端存档）：登录后，你的足迹、照片和语音跟着账号走，手机和电脑自动同步。现在先逛逛地图和游戏角吧！'
            ));
        }
        const locateBtn = $('#locate-btn');
        if (locateBtn) {
            locateBtn.addEventListener('click', () => show(
                '📍', '定位打卡正在搭建中',
                '下一步会上线真正的定位 + 上传照片/语音 + 自动时间地点戳。到时候点一下「定位我的位置」，你的第一枚足迹就会钉在地图上！'
            ));
        }

        document.addEventListener('keydown', (e) => {
            if (e.key !== 'Escape') return;
            if (!modal.hidden) { hide(); return; }
            const mem = $('#memory-modal');
            if (mem && !mem.hidden) {
                const mc = $('#memory-close');
                if (mc) mc.click();
                return;
            }
            const opened = $('.drawer.open');
            if (opened) {
                const c = $('[data-close-drawer]', opened);
                if (c) c.click();
            }
        });
    }

    /* =========================================================
       收音机：Web Audio 实时合成（没有任何音频文件）
       ========================================================= */
    const radio = (() => {
        const AC = window.AudioContext || window.webkitAudioContext;
        const tracks = {
            space: {
                name: '云海日出',
                desc: '温暖的合成器长音 + 和声垫，像清晨漫过山顶的云海',
                build: buildSpace
            },
            rain: {
                name: '雨夜窗边',
                desc: '细雨白噪 + 随机落下的五声音阶风铃，适合发呆',
                build: buildRain
            },
            neon: {
                name: '霓虹街角',
                desc: '合成器琶音在 Am–F–C–G 间循环，复古夜行曲',
                build: buildNeon
            },
            ocean: {
                name: '深海潮汐',
                desc: '缓慢起伏的海浪白噪 + 远处的鲸歌滑音，适合放空',
                build: buildOcean
            }
        };

        let ctx = null;
        let master = null;
        let analyser = null;
        let currentKey = 'space';
        let playing = false;
        let active = null;
        let volume = 0.7;

        const volGain = () => Math.pow(volume, 1.6) * 0.9;

        function ensureCtx() {
            if (ctx) {
                if (ctx.state === 'suspended') ctx.resume();
                return;
            }
            ctx = new AC();
            master = ctx.createGain();
            master.gain.value = volGain();
            analyser = ctx.createAnalyser();
            analyser.fftSize = 64;
            analyser.smoothingTimeConstant = 0.78;
            analyser.minDecibels = -85;
            analyser.maxDecibels = -15;
            master.connect(analyser);
            if (ctx.createDynamicsCompressor) {
                const comp = ctx.createDynamicsCompressor();
                comp.threshold.value = -20;
                comp.knee.value = 24;
                comp.ratio.value = 4;
                comp.attack.value = 0.008;
                comp.release.value = 0.28;
                const makeup = ctx.createGain();
                makeup.gain.value = 1.8;
                analyser.connect(comp);
                comp.connect(makeup);
                if (ctx.createWaveShaper) {
                    /* tanh 软限幅：音量拉满时也只会圆滑地压缩波峰，不会破音 */
                    const shaper = ctx.createWaveShaper();
                    const curve = new Float32Array(1024);
                    for (let i = 0; i < 1024; i++) {
                        curve[i] = Math.tanh(((i / 1023) * 2) - 1);
                    }
                    shaper.curve = curve;
                    makeup.connect(shaper);
                    shaper.connect(ctx.destination);
                } else {
                    makeup.connect(ctx.destination);
                }
            } else {
                analyser.connect(ctx.destination);
            }
        }

        function noiseSource(seconds = 3) {
            const len = Math.floor(ctx.sampleRate * seconds);
            const buf = ctx.createBuffer(1, len, ctx.sampleRate);
            const data = buf.getChannelData(0);
            for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
            const src = ctx.createBufferSource();
            src.buffer = buf;
            src.loop = true;
            return src;
        }

        function makeOut() {
            const out = ctx.createGain();
            const now = ctx.currentTime;
            out.gain.setValueAtTime(0.0001, now);
            out.gain.exponentialRampToValueAtTime(1, now + 1.0);
            out.connect(master);
            return out;
        }

        function createHandle(out) {
            const sources = [];
            const timers = [];
            let stopped = false;
            return {
                addSource(s) { sources.push(s); return s; },
                every(fn, ms) { timers.push(setInterval(fn, ms)); },
                stop() {
                    if (stopped) return;
                    stopped = true;
                    timers.forEach((id) => { clearInterval(id); clearTimeout(id); });
                    const now = ctx.currentTime;
                    try {
                        out.gain.cancelScheduledValues(now);
                        out.gain.setTargetAtTime(0.0001, now, 0.07);
                    } catch (e) { /* ignore */ }
                    setTimeout(() => {
                        sources.forEach((s) => {
                            try { s.stop(); } catch (e) { /* ignore */ }
                            try { s.disconnect(); } catch (e) { /* ignore */ }
                        });
                        try { out.disconnect(); } catch (e) { /* ignore */ }
                    }, 450);
                }
            };
        }

        /* 曲目 1：宇宙低鸣 */
        function buildSpace() {
            const out = makeOut();
            const t = createHandle(out);

            const drone = ctx.createBiquadFilter();
            drone.type = 'lowpass';
            drone.frequency.value = 760;
            drone.Q.value = 0.8;
            const droneGain = ctx.createGain();
            droneGain.gain.value = 0.42;
            drone.connect(droneGain);
            droneGain.connect(out);

            const notes = [55, 82.41, 110, 164.81, 246.94];
            notes.forEach((f, i) => {
                for (let k = 0; k < 2; k++) {
                    const o = ctx.createOscillator();
                    o.type = i % 2 ? 'triangle' : 'sawtooth';
                    o.frequency.value = f;
                    o.detune.value = (k ? 1 : -1) * (3 + i * 2.5);
                    const g = ctx.createGain();
                    g.gain.value = 0.34 / notes.length;
                    o.connect(g);
                    g.connect(drone);
                    o.start();
                    t.addSource(o);
                }
            });

            const lfo = ctx.createOscillator();
            lfo.frequency.value = 0.05;
            const lfoGain = ctx.createGain();
            lfoGain.gain.value = 260;
            lfo.connect(lfoGain);
            lfoGain.connect(drone.frequency);
            lfo.start();
            t.addSource(lfo);

            /* 中频和声垫：让手机 / 笔记本的小喇叭也能听到温度 */
            const pad = ctx.createBiquadFilter();
            pad.type = 'lowpass';
            pad.frequency.value = 1300;
            pad.Q.value = 0.5;
            const padGain = ctx.createGain();
            padGain.gain.value = 0.55;
            pad.connect(padGain);
            padGain.connect(out);
            [220, 261.63, 329.63, 440].forEach((f) => {
                for (let k = 0; k < 2; k++) {
                    const o = ctx.createOscillator();
                    o.type = 'triangle';
                    o.frequency.value = f * (k ? 1.003 : 0.997);
                    const g = ctx.createGain();
                    g.gain.value = 0.07;
                    o.connect(g);
                    g.connect(pad);
                    o.start();
                    t.addSource(o);
                }
            });
            const padLfo = ctx.createOscillator();
            padLfo.frequency.value = 0.04;
            const padLfoGain = ctx.createGain();
            padLfoGain.gain.value = 320;
            padLfo.connect(padLfoGain);
            padLfoGain.connect(pad.frequency);
            padLfo.start();
            t.addSource(padLfo);

            const shimmer = ctx.createOscillator();
            shimmer.type = 'sine';
            shimmer.frequency.value = 659.25;
            const shimmerGain = ctx.createGain();
            shimmerGain.gain.value = 0.045;
            const trem = ctx.createOscillator();
            trem.frequency.value = 0.12;
            const tremGain = ctx.createGain();
            tremGain.gain.value = 0.03;
            trem.connect(tremGain);
            tremGain.connect(shimmerGain.gain);
            shimmer.connect(shimmerGain);
            shimmerGain.connect(out);
            shimmer.start();
            trem.start();
            t.addSource(shimmer);
            t.addSource(trem);

            const air = noiseSource(4);
            const bp = ctx.createBiquadFilter();
            bp.type = 'bandpass';
            bp.frequency.value = 1100;
            bp.Q.value = 0.7;
            const airGain = ctx.createGain();
            airGain.gain.value = 0.11;
            air.connect(bp);
            bp.connect(airGain);
            airGain.connect(out);
            air.start();
            t.addSource(air);

            return t;
        }

        /* 曲目 2：星雨 */
        function buildRain() {
            const out = makeOut();
            const t = createHandle(out);

            const rain = noiseSource(3);
            const hp = ctx.createBiquadFilter();
            hp.type = 'highpass';
            hp.frequency.value = 500;
            const lp = ctx.createBiquadFilter();
            lp.type = 'lowpass';
            lp.frequency.value = 5200;
            const rainGain = ctx.createGain();
            rainGain.gain.value = 0.19;
            const swell = ctx.createOscillator();
            swell.frequency.value = 0.07;
            const swellGain = ctx.createGain();
            swellGain.gain.value = 0.06;
            swell.connect(swellGain);
            swellGain.connect(rainGain.gain);
            rain.connect(hp);
            hp.connect(lp);
            lp.connect(rainGain);
            rainGain.connect(out);
            rain.start();
            swell.start();
            t.addSource(rain);
            t.addSource(swell);

            const delay = ctx.createDelay(1.0);
            delay.delayTime.value = 0.42;
            const fb = ctx.createGain();
            fb.gain.value = 0.42;
            const wet = ctx.createGain();
            wet.gain.value = 0.55;
            const wetLp = ctx.createBiquadFilter();
            wetLp.type = 'lowpass';
            wetLp.frequency.value = 2600;
            delay.connect(wetLp);
            wetLp.connect(fb);
            fb.connect(delay);
            wetLp.connect(wet);
            wet.connect(out);

            const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
            function chime(time) {
                const f = scale[Math.floor(Math.random() * scale.length)];
                const o = ctx.createOscillator();
                o.type = 'triangle';
                o.frequency.value = f;
                const g = ctx.createGain();
                g.gain.setValueAtTime(0.0001, time);
                g.gain.exponentialRampToValueAtTime(0.2, time + 0.02);
                g.gain.exponentialRampToValueAtTime(0.0001, time + 1.5);
                o.connect(g);
                let dest = g;
                if (ctx.createStereoPanner) {
                    const p = ctx.createStereoPanner();
                    p.pan.value = Math.random() * 1.6 - 0.8;
                    g.connect(p);
                    dest = p;
                }
                dest.connect(out);
                dest.connect(delay);
                o.start(time);
                o.stop(time + 1.8);
            }

            let nextAt = ctx.currentTime + 0.4;
            t.every(() => {
                const now = ctx.currentTime;
                if (nextAt < now) nextAt = now + 0.1;
                const horizon = now + 1.5;
                let guard = 0;
                while (nextAt < horizon && guard++ < 8) {
                    chime(Math.max(nextAt, now + 0.05));
                    nextAt += 0.4 + Math.random() * 1.2;
                }
            }, 250);

            return t;
        }

        /* 曲目 3：霓虹脉冲 */
        function buildNeon() {
            const out = makeOut();
            const t = createHandle(out);

            const stepDur = 0.18;
            const stepsPerChord = 16;
            const prog = [
                { bass: 110.00, notes: [220.00, 261.63, 329.63, 440.00] }, // Am
                { bass: 87.31,  notes: [174.61, 220.00, 261.63, 349.23] }, // F
                { bass: 130.81, notes: [261.63, 329.63, 392.00, 523.25] }, // C
                { bass: 98.00,  notes: [196.00, 246.94, 293.66, 392.00] }  // G
            ];
            const arpSeq = [0, 1, 2, 3, 2, 1, 2, 3, 0, 2, 1, 3, 2, 0, 3, 1];

            const bus = ctx.createGain();
            bus.gain.value = 1.0;
            bus.connect(out);
            const delay = ctx.createDelay(1.0);
            delay.delayTime.value = stepDur * 2;
            const fb = ctx.createGain();
            fb.gain.value = 0.36;
            const wet = ctx.createGain();
            wet.gain.value = 0.38;
            delay.connect(fb);
            fb.connect(delay);
            delay.connect(wet);
            wet.connect(bus);

            function pluck(time, freq, vel) {
                const o = ctx.createOscillator();
                o.type = 'sawtooth';
                o.frequency.value = freq;
                const f = ctx.createBiquadFilter();
                f.type = 'lowpass';
                f.Q.value = 3;
                f.frequency.setValueAtTime(2400, time);
                f.frequency.exponentialRampToValueAtTime(380, time + 0.16);
                const g = ctx.createGain();
                g.gain.setValueAtTime(0.0001, time);
                g.gain.exponentialRampToValueAtTime(0.24 * vel, time + 0.012);
                g.gain.exponentialRampToValueAtTime(0.0001, time + 0.22);
                o.connect(f);
                f.connect(g);
                g.connect(bus);
                g.connect(delay);
                o.start(time);
                o.stop(time + 0.3);
            }

            function bass(time, freq) {
                const o = ctx.createOscillator();
                o.type = 'triangle';
                o.frequency.value = freq;
                const g = ctx.createGain();
                g.gain.setValueAtTime(0.0001, time);
                g.gain.exponentialRampToValueAtTime(0.42, time + 0.03);
                g.gain.exponentialRampToValueAtTime(0.0001, time + 0.55);
                o.connect(g);
                g.connect(bus);
                o.start(time);
                o.stop(time + 0.6);
            }

            function kick(time, vel) {
                const o = ctx.createOscillator();
                o.type = 'sine';
                o.frequency.setValueAtTime(150, time);
                o.frequency.exponentialRampToValueAtTime(45, time + 0.12);
                const g = ctx.createGain();
                g.gain.setValueAtTime(0.0001, time);
                g.gain.exponentialRampToValueAtTime(0.42 * vel, time + 0.01);
                g.gain.exponentialRampToValueAtTime(0.0001, time + 0.25);
                o.connect(g);
                g.connect(bus);
                o.start(time);
                o.stop(time + 0.3);
            }

            function padChord(time, notes, dur) {
                notes.forEach((f) => {
                    const o = ctx.createOscillator();
                    o.type = 'triangle';
                    o.frequency.value = f / 2;
                    const g = ctx.createGain();
                    g.gain.setValueAtTime(0.0001, time);
                    g.gain.exponentialRampToValueAtTime(0.075, time + 0.3);
                    g.gain.setValueAtTime(0.075, time + dur - 0.35);
                    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
                    o.connect(g);
                    g.connect(bus);
                    o.start(time);
                    o.stop(time + dur + 0.05);
                });
            }

            const hatBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.08), ctx.sampleRate);
            {
                const d = hatBuf.getChannelData(0);
                for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
            }
            function hat(time, vel) {
                const s = ctx.createBufferSource();
                s.buffer = hatBuf;
                const hp = ctx.createBiquadFilter();
                hp.type = 'highpass';
                hp.frequency.value = 6500;
                const g = ctx.createGain();
                g.gain.setValueAtTime(0.0001, time);
                g.gain.exponentialRampToValueAtTime(0.075 * vel, time + 0.005);
                g.gain.exponentialRampToValueAtTime(0.0001, time + 0.06);
                s.connect(hp);
                hp.connect(g);
                g.connect(bus);
                s.start(time);
            }

            let step = 0;
            let nextTime = ctx.currentTime + 0.25;
            t.every(() => {
                const now = ctx.currentTime;
                if (nextTime < now - 0.5) nextTime = now + 0.08;
                const horizon = now + 1.5;
                let guard = 0;
                while (nextTime < horizon && guard++ < 16) {
                    const chord = prog[Math.floor(step / stepsPerChord) % prog.length];
                    const s = step % stepsPerChord;
                    if (s === 0) padChord(nextTime, chord.notes, stepDur * stepsPerChord);
                    const idx = arpSeq[s % arpSeq.length];
                    let vel = 0.75 + Math.random() * 0.25;
                    if (s % 8 === 0) vel = 1;
                    if (s % 8 === 4) vel *= 0.72;
                    pluck(nextTime, chord.notes[idx], vel);
                    if (s % 8 === 0) bass(nextTime, chord.bass);
                    if (s % 4 === 0) kick(nextTime, s % 8 === 0 ? 1 : 0.78);
                    if (s % 4 === 2) hat(nextTime, 0.9);
                    if (s % 16 === 11) hat(nextTime, 0.5);
                    nextTime += stepDur;
                    step++;
                }
            }, 250);

            return t;
        }

        /* 曲目 4：深海潮汐 */
        function buildOcean() {
            const out = makeOut();
            const t = createHandle(out);

            const src = noiseSource(5);
            const hp = ctx.createBiquadFilter();
            hp.type = 'highpass';
            hp.frequency.value = 90;
            const lp = ctx.createBiquadFilter();
            lp.type = 'lowpass';
            lp.frequency.value = 1250;
            lp.Q.value = 0.4;
            const waveGain = ctx.createGain();
            waveGain.gain.value = 0.36;

            /* 两层不同周期的 LFO 叠加，模拟一波一波的海浪起伏 */
            const swell1 = ctx.createOscillator();
            swell1.frequency.value = 0.09;
            const swell1Gain = ctx.createGain();
            swell1Gain.gain.value = 0.18;
            swell1.connect(swell1Gain);
            swell1Gain.connect(waveGain.gain);

            const swell2 = ctx.createOscillator();
            swell2.frequency.value = 0.143;
            const swell2Gain = ctx.createGain();
            swell2Gain.gain.value = 0.1;
            swell2.connect(swell2Gain);
            swell2Gain.connect(waveGain.gain);

            const sweep = ctx.createOscillator();
            sweep.frequency.value = 0.09;
            const sweepGain = ctx.createGain();
            sweepGain.gain.value = 520;
            sweep.connect(sweepGain);
            sweepGain.connect(lp.frequency);

            src.connect(hp);
            hp.connect(lp);
            lp.connect(waveGain);
            waveGain.connect(out);
            src.start();
            swell1.start();
            swell2.start();
            sweep.start();
            t.addSource(src);
            t.addSource(swell1);
            t.addSource(swell2);
            t.addSource(sweep);

            /* 远处的鲸歌滑音，隔几秒随机出现一次 */
            const notes = [196.0, 220.0, 261.63, 293.66, 329.63];
            let nextAt = ctx.currentTime + 2.5;
            t.every(() => {
                const now = ctx.currentTime;
                if (nextAt < now) nextAt = now + 0.2;
                const horizon = now + 1.5;
                let guard = 0;
                while (nextAt < horizon && guard++ < 4) {
                    const f = notes[Math.floor(Math.random() * notes.length)];
                    const time = Math.max(nextAt, now + 0.05);
                    const o = ctx.createOscillator();
                    o.type = 'sine';
                    o.frequency.setValueAtTime(f, time);
                    o.frequency.exponentialRampToValueAtTime(f * 1.5, time + 0.9);
                    const g = ctx.createGain();
                    g.gain.setValueAtTime(0.0001, time);
                    g.gain.exponentialRampToValueAtTime(0.11, time + 0.35);
                    g.gain.exponentialRampToValueAtTime(0.0001, time + 1.6);
                    o.connect(g);
                    g.connect(out);
                    o.start(time);
                    o.stop(time + 1.8);
                    nextAt += 3.5 + Math.random() * 4.5;
                }
            }, 250);

            return t;
        }

        /* ---------- 电台 UI ---------- */
        function initUI() {
            const root = $('#radio');
            if (!root) return;
            const playBtn = $('#play-btn');
            const volInput = $('#volume');
            const npTitle = $('#np-title');
            const npDesc = $('#np-desc');
            const eq = $('#eq');
            const tabs = $$('.track-tab', root);

            const eqBars = [];
            if (eq) {
                for (let i = 0; i < 18; i++) {
                    const b = document.createElement('i');
                    eq.appendChild(b);
                    eqBars.push(b);
                }
            }

            /* 频谱条由 AnalyserNode 实时驱动，声音越大跳得越高 */
            let eqRaf = 0;
            let eqBuf = null;
            function drawEq() {
                eqRaf = 0;
                if (!playing || !analyser || !eqBars.length) return;
                if (!eqBuf || eqBuf.length !== analyser.frequencyBinCount) {
                    eqBuf = new Uint8Array(analyser.frequencyBinCount);
                }
                analyser.getByteFrequencyData(eqBuf);
                const n = eqBars.length;
                const maxBin = eqBuf.length - 2;
                for (let i = 0; i < n; i++) {
                    const bin = Math.min(maxBin, Math.floor(Math.pow(i / (n - 1), 1.35) * maxBin) + 1);
                    const v = eqBuf[bin] / 255;
                    const h = 0.12 + Math.pow(v, 1.25) * 0.88;
                    eqBars[i].style.transform = 'scaleY(' + h.toFixed(3) + ')';
                }
                eqRaf = requestAnimationFrame(drawEq);
            }
            function startEq() {
                if (eqRaf || !eqBars.length) return;
                eqRaf = requestAnimationFrame(drawEq);
            }
            function stopEq() {
                if (eqRaf) { cancelAnimationFrame(eqRaf); eqRaf = 0; }
                eqBars.forEach((b) => { b.style.transform = ''; });
            }

            function setTrackUI() {
                const tr = tracks[currentKey];
                if (npTitle) npTitle.textContent = tr.name;
                if (npDesc) npDesc.textContent = tr.desc;
                tabs.forEach((b) => {
                    const on = b.dataset.track === currentKey;
                    b.classList.toggle('active', on);
                    b.setAttribute('aria-selected', on ? 'true' : 'false');
                });
            }

            function setPlayingUI() {
                root.classList.toggle('playing', playing);
                const dockBtn = $('#dock-radio');
                if (dockBtn) dockBtn.classList.toggle('playing', playing);
                if (playBtn) {
                    playBtn.textContent = playing ? '⏸' : '▶';
                    playBtn.setAttribute('aria-label', playing ? '暂停' : '播放');
                    playBtn.title = playing ? '暂停' : '播放';
                }
            }

            function startTrack() {
                if (!AC) {
                    toast('当前浏览器不支持 Web Audio，换个 Chrome / Edge 试试～');
                    return;
                }
                try {
                    ensureCtx();
                    if (active) { active.stop(); active = null; }
                    active = tracks[currentKey].build();
                    playing = true;
                } catch (err) {
                    playing = false;
                    toast('音频启动失败：' + (err && err.message ? err.message : err));
                }
                setPlayingUI();
                if (playing) startEq();
                else stopEq();
            }

            function pauseTrack() {
                if (active) { active.stop(); active = null; }
                playing = false;
                setPlayingUI();
                stopEq();
            }

            if (playBtn) {
                playBtn.addEventListener('click', () => {
                    if (playing) pauseTrack();
                    else startTrack();
                });
            }

            tabs.forEach((btn) => btn.addEventListener('click', () => {
                const k = btn.dataset.track;
                if (!tracks[k] || k === currentKey) return;
                currentKey = k;
                setTrackUI();
                if (playing) startTrack();
                else toast('已切换到「' + tracks[k].name + '」，点击 ▶ 播放');
            }));

            if (volInput) {
                volume = Math.min(1, Math.max(0, (parseFloat(volInput.value) || 70) / 100));
                volInput.addEventListener('input', () => {
                    volume = Math.min(1, Math.max(0, (parseFloat(volInput.value) || 0) / 100));
                    if (ctx && master) master.gain.setTargetAtTime(volGain(), ctx.currentTime, 0.05);
                });
            }

            setTrackUI();
            setPlayingUI();
        }

        return { initUI };
    })();

    /* ---------- 启动 ---------- */
    function init() {
        initHeader();
        initReveal();
        initMap();
        initDrawers();
        initNotices();
        initArcade();
        radio.initUI();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
    window.addEventListener('pageshow', initArcade);
})();
