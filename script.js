/* =========================================================
   AstroLab 星域 2.0 交互脚本
   - 顶部导航 / 滚动显现 / 数字滚动 / 星空粒子背景
   - 游戏大厅最高分 / 作品分类筛选 / 星域电台 2.0（Web Audio 实时合成 + 实时频谱）
   - 灵感签 / 彩蛋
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

    /* ---------- 导航栏 + 移动端菜单 ---------- */
    function initHeader() {
        const header = $('#site-header');
        if (!header) return;
        const onScroll = () => header.classList.toggle('scrolled', window.scrollY > 24);
        window.addEventListener('scroll', onScroll, { passive: true });
        onScroll();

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
        }, { threshold: 0.1, rootMargin: '0px 0px -36px 0px' });
        els.forEach((el) => io.observe(el));
    }

    /* ---------- 首页数字滚动 ---------- */
    function initStats() {
        const nums = $$('.stat b[data-count]');
        if (!nums.length) return;
        const animate = (el) => {
            const target = parseFloat(el.dataset.count || '0');
            const decimals = parseInt(el.dataset.decimals || '0', 10);
            if (reduceMotion) { el.textContent = target.toFixed(decimals); return; }
            const dur = 1400;
            const start = performance.now();
            const tick = (now) => {
                const p = Math.min(1, (now - start) / dur);
                const eased = 1 - Math.pow(1 - p, 3);
                el.textContent = (target * eased).toFixed(decimals);
                if (p < 1) requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
        };
        if (!('IntersectionObserver' in window)) { nums.forEach(animate); return; }
        const io = new IntersectionObserver((entries) => {
            entries.forEach((en) => {
                if (en.isIntersecting) { animate(en.target); io.unobserve(en.target); }
            });
        }, { threshold: 0.4 });
        nums.forEach((el) => io.observe(el));
    }

    /* ---------- 星空背景 + 点击粒子 ---------- */
    function initFX() {
        const canvas = $('#fx');
        if (!canvas) return;
        const c2d = canvas.getContext('2d');
        if (!c2d) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        let W = 0;
        let H = 0;
        let stars = [];
        const parts = [];
        const COLORS = ['#00d4ff', '#818cf8', '#f472b6', '#fde68a'];

        function resize() {
            W = window.innerWidth;
            H = window.innerHeight;
            canvas.width = Math.floor(W * dpr);
            canvas.height = Math.floor(H * dpr);
            canvas.style.width = W + 'px';
            canvas.style.height = H + 'px';
            c2d.setTransform(dpr, 0, 0, dpr, 0, 0);
            const count = Math.min(220, Math.floor((W * H) / 9000));
            stars = [];
            for (let i = 0; i < count; i++) {
                stars.push({
                    x: Math.random() * W,
                    y: Math.random() * H,
                    r: Math.random() * 1.2 + 0.3,
                    a: Math.random() * 0.55 + 0.25,
                    sp: Math.random() * 1.4 + 0.4,
                    ph: Math.random() * Math.PI * 2
                });
            }
        }

        function drawStars(time) {
            c2d.clearRect(0, 0, W, H);
            c2d.fillStyle = '#cfe6ff';
            for (let i = 0; i < stars.length; i++) {
                const s = stars[i];
                const tw = reduceMotion ? 1 : (0.55 + 0.45 * Math.sin(time * 0.001 * s.sp + s.ph));
                c2d.globalAlpha = s.a * tw;
                c2d.beginPath();
                c2d.arc(s.x, s.y, s.r, 0, Math.PI * 2);
                c2d.fill();
            }
            c2d.globalAlpha = 1;
        }

        function burst(x, y) {
            if (reduceMotion) return;
            for (let i = 0; i < 14; i++) {
                const ang = Math.random() * Math.PI * 2;
                const sp = Math.random() * 2.6 + 0.6;
                parts.push({
                    x, y,
                    vx: Math.cos(ang) * sp,
                    vy: Math.sin(ang) * sp - 0.6,
                    life: 1,
                    r: Math.random() * 2 + 1,
                    c: COLORS[i % COLORS.length]
                });
            }
            if (parts.length > 260) parts.splice(0, parts.length - 260);
        }

        window.addEventListener('pointerdown', (e) => burst(e.clientX, e.clientY), { passive: true });

        let resizeTimer = null;
        window.addEventListener('resize', () => {
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(resize, 150);
        });
        resize();

        if (reduceMotion) { drawStars(0); return; }

        function frame(time) {
            drawStars(time);
            for (let i = parts.length - 1; i >= 0; i--) {
                const p = parts[i];
                p.x += p.vx;
                p.y += p.vy;
                p.vy += 0.045;
                p.vx *= 0.985;
                p.vy *= 0.985;
                p.life -= 0.022;
                if (p.life <= 0) { parts.splice(i, 1); continue; }
                c2d.globalAlpha = Math.max(0, p.life);
                c2d.fillStyle = p.c;
                c2d.beginPath();
                c2d.arc(p.x, p.y, p.r * p.life + 0.4, 0, Math.PI * 2);
                c2d.fill();
            }
            c2d.globalAlpha = 1;
            requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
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

    /* ---------- 排行榜分类筛选 ---------- */
    function initFilter() {
        const chips = $$('.chip');
        const cards = $$('#cards .card');
        const emptyTip = $('#empty-tip');
        if (!chips.length || !cards.length) return;

        chips.forEach((chip) => chip.addEventListener('click', () => {
            chips.forEach((c) => {
                const on = c === chip;
                c.classList.toggle('active', on);
                c.setAttribute('aria-selected', on ? 'true' : 'false');
            });
            const f = chip.dataset.filter || 'all';
            let shown = 0;
            cards.forEach((card) => {
                const ok = f === 'all' || card.dataset.cat === f;
                card.classList.toggle('hidden', !ok);
                card.classList.remove('pop');
                if (ok) {
                    shown++;
                    void card.offsetWidth;
                    card.classList.add('pop');
                }
            });
            if (emptyTip) emptyTip.hidden = shown !== 0;
        }));
    }

    /* =========================================================
       星域电台：Web Audio 实时合成（没有任何音频文件）
       ========================================================= */
    const radio = (() => {
        const AC = window.AudioContext || window.webkitAudioContext;
        const tracks = {
            space: {
                name: '宇宙低鸣',
                desc: '55Hz 的深沉长音 + 中频和声垫，像漂浮在无重力的星云里',
                build: buildSpace
            },
            rain: {
                name: '星雨',
                desc: '细雨白噪 + 随机落下的五声音阶风铃',
                build: buildRain
            },
            neon: {
                name: '霓虹脉冲',
                desc: '合成器琶音在 Am–F–C–G 间循环，复古未来夜行曲',
                build: buildNeon
            },
            ocean: {
                name: '深海潮汐',
                desc: '缓慢起伏的海浪白噪 + 远处的鲸歌滑音，最适合放空',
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

    /* ---------- AI 灵感签 ---------- */
    function initQuote() {
        const btn = $('#quote-btn');
        const el = $('#quote-text');
        if (!btn || !el) return;
        const quotes = [
            '算力会过时，好奇心不会。',
            '每一个提示词，都是一次小小的创世。',
            '智能体最动人的瞬间，是它开始追问为什么。',
            '不要害怕幻觉，人类也会做梦。',
            '训练数据的尽头，是新问题的开始。',
            '代码是理性的诗，模型是想象的器。',
            '真正稀缺的不是答案，而是好问题。',
            '让机器去计算，让人类去好奇。',
            '涌现不是魔法，是千万次尝试的回声。',
            '今天写下的每一行，都是明天的常识。'
        ];
        let typingTimer = null;
        let last = -1;

        btn.addEventListener('click', () => {
            let i;
            do { i = Math.floor(Math.random() * quotes.length); } while (i === last && quotes.length > 1);
            last = i;
            const text = '「' + quotes[i] + '」';
            if (typingTimer) { clearInterval(typingTimer); typingTimer = null; }
            if (reduceMotion) { el.textContent = text; return; }
            el.textContent = '';
            let n = 0;
            typingTimer = setInterval(() => {
                n++;
                el.textContent = text.slice(0, n);
                if (n >= text.length) {
                    clearInterval(typingTimer);
                    typingTimer = null;
                }
            }, 36);
        });
    }

    /* ---------- 彩蛋：↑↑↓↓←→←→BA ---------- */
    function initEgg() {
        const seq = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
        let pos = 0;
        window.addEventListener('keydown', (e) => {
            const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
            if (k === seq[pos]) {
                pos++;
                if (pos === seq.length) {
                    pos = 0;
                    const on = document.body.classList.toggle('party');
                    toast(on ? '🎉 彩蛋解锁：霓虹派对模式！（再输一次可关闭）' : '✨ 派对模式已关闭');
                }
            } else {
                pos = (k === seq[0]) ? 1 : 0;
            }
        });
    }

    /* ---------- 启动 ---------- */
    function init() {
        initHeader();
        initReveal();
        initStats();
        initFX();
        initArcade();
        initFilter();
        radio.initUI();
        initQuote();
        initEgg();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
    window.addEventListener('pageshow', initArcade);
})();
