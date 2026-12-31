/* =========================================================
   足迹地图 · 交互脚本
   - 全屏 Leaflet 地图：高德路网 / 卫星（GCJ-02 自动纠偏）+ Esri 地形（WGS-84）
   - 足迹记录：定位、地图选点、照片/录音/标签（存本机，见 store.js 适配层）
   - 信息抽屉：我的足迹 / 玩法 / 路线图；角落口袋：游戏角 / 收音机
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

    /* =========================================================
       地图投影：经纬度 -> 地图坐标（Albers 等积圆锥，与 map-data.js 对齐）
       仅用于按省份轮廓判断所属省份（不用于屏幕落点）
       ========================================================= */
    const PROJ = { lon0: 105, lat0: 36, lat1: 25, lat2: 47, scale: 1284.7358136, xmin: -0.4110712, ymin: -0.325674, pad: 14 };
    const D2R = Math.PI / 180;
    const PROJ_N = (Math.sin(PROJ.lat1 * D2R) + Math.sin(PROJ.lat2 * D2R)) / 2;
    const PROJ_C = Math.cos(PROJ.lat1 * D2R) * Math.cos(PROJ.lat1 * D2R) + 2 * PROJ_N * Math.sin(PROJ.lat1 * D2R);
    const PROJ_RHO0 = Math.sqrt(PROJ_C - 2 * PROJ_N * Math.sin(PROJ.lat0 * D2R)) / PROJ_N;

    function project(lon, lat) {
        const rho = Math.sqrt(PROJ_C - 2 * PROJ_N * Math.sin(lat * D2R)) / PROJ_N;
        const th = PROJ_N * (lon - PROJ.lon0) * D2R;
        return [
            (rho * Math.sin(th) - PROJ.xmin) * PROJ.scale + PROJ.pad,
            (rho * Math.cos(th) - PROJ_RHO0 - PROJ.ymin) * PROJ.scale + PROJ.pad
        ];
    }

    /* ---------- 省份轮廓 ---------- */
    function parseRings(d) {
        const rings = [];
        String(d || '').split('M').forEach((seg) => {
            const toks = seg.replace(/[Zz]/g, '').trim().split(/[\s,]+/).filter(Boolean);
            const pts = [];
            for (let i = 0; i + 1 < toks.length; i += 2) {
                const x = Number(toks[i]);
                const y = Number(toks[i + 1]);
                if (isFinite(x) && isFinite(y)) pts.push([x, y]);
            }
            if (pts.length >= 3) rings.push(pts);
        });
        return rings;
    }

    function pointInRings(px, py, rings) {
        let inside = false;
        for (let r = 0; r < rings.length; r++) {
            const pts = rings[r];
            for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
                const xi = pts[i][0], yi = pts[i][1];
                const xj = pts[j][0], yj = pts[j][1];
                if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi)) inside = !inside;
            }
        }
        return inside;
    }

    /* ---------- 地名识别：最近城市 + 省份 ---------- */
    const CITY_LIST = [
        ['北京', 116.407, 39.904], ['天津', 117.200, 39.084], ['上海', 121.474, 31.230], ['重庆', 106.551, 29.563],
        ['石家庄', 114.514, 38.042], ['太原', 112.549, 37.857], ['呼和浩特', 111.749, 40.842], ['沈阳', 123.431, 41.806],
        ['长春', 125.323, 43.817], ['哈尔滨', 126.642, 45.757], ['南京', 118.797, 32.060], ['杭州', 120.155, 30.274],
        ['合肥', 117.283, 31.861], ['福州', 119.296, 26.074], ['南昌', 115.858, 28.683], ['济南', 117.000, 36.651],
        ['郑州', 113.625, 34.746], ['武汉', 114.305, 30.593], ['长沙', 112.938, 28.228], ['广州', 113.264, 23.129],
        ['南宁', 108.366, 22.817], ['海口', 110.199, 20.044], ['成都', 104.066, 30.658], ['贵阳', 106.630, 26.647],
        ['昆明', 102.712, 25.040], ['拉萨', 91.132, 29.660], ['西安', 108.940, 34.265], ['兰州', 103.834, 36.061],
        ['西宁', 101.778, 36.617], ['银川', 106.230, 38.487], ['乌鲁木齐', 87.618, 43.793], ['香港', 114.169, 22.319],
        ['澳门', 113.543, 22.187], ['台北', 121.565, 25.033], ['三亚', 109.512, 18.253], ['桂林', 110.290, 25.274],
        ['丽江', 100.227, 26.856], ['大理', 100.267, 25.606], ['厦门', 118.089, 24.480], ['青岛', 120.383, 36.067],
        ['大连', 121.615, 38.914], ['喀什', 75.990, 39.470], ['敦煌', 94.662, 40.142], ['张家界', 110.479, 29.117],
        ['黄山', 118.338, 29.715], ['苏州', 120.585, 31.299], ['洛阳', 112.454, 34.619], ['景洪', 100.797, 22.001],
        ['秦皇岛', 119.600, 39.935], ['威海', 122.120, 37.513], ['延吉', 129.509, 42.891], ['日喀则', 88.885, 29.267]
    ];

    function haversineKm(lat1, lon1, lat2, lon2) {
        const t = Math.PI / 180;
        const dLat = (lat2 - lat1) * t;
        const dLon = (lon2 - lon1) * t;
        const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * t) * Math.cos(lat2 * t) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    function nearestCity(lat, lon) {
        let name = '';
        let km = Infinity;
        for (let i = 0; i < CITY_LIST.length; i++) {
            const c = CITY_LIST[i];
            const d = haversineKm(lat, lon, c[2], c[1]);
            if (d < km) { km = d; name = c[0]; }
        }
        return { name, km };
    }

    function fmtLatLon(lat, lon) {
        return Math.abs(lat).toFixed(2) + '°' + (lat >= 0 ? 'N' : 'S') + ', ' + Math.abs(lon).toFixed(2) + '°' + (lon >= 0 ? 'E' : 'W');
    }

    /* ---------- 通用小工具 ---------- */
    function pad2(n) { return String(n).padStart(2, '0'); }

    function nowLocalValue() {
        const d = new Date();
        return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + 'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    }

    function formatTimeText(v) {
        const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(v || '');
        if (m) return m[1] + '.' + m[2] + '.' + m[3] + ' ' + m[4] + ':' + m[5];
        const d = v ? new Date(v) : new Date();
        if (isNaN(d.getTime())) return formatTimeText('');
        return d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    }

    function fmtDur(sec) {
        sec = Math.max(0, Math.round(Number(sec) || 0));
        return Math.floor(sec / 60) + ':' + pad2(sec % 60);
    }

    function hashStr(str) {
        let h = 0;
        const s = String(str || '');
        for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
        return h;
    }

    function newId() {
        try {
            if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
        } catch (e) { /* ignore */ }
        return 'fp-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
    }

    function escHtml(s) {
        return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    const PALETTE = ['#7C4DFF', '#2F6BFF', '#FFB81F', '#FF4B4B', '#FF7A1A', '#25C685', '#22B8E6', '#FF5FA8'];
    const EMOJIS = ['📍', '✨', '🏞️', '🍜', '🏮', '🐼', '🌊', '🌸', '🎒', '🎉', '❄️', '🌅'];
    const PRESET_TAGS = ['美食', '风景', '城市', '自然', '海边', '山野', '夜景', '徒步', '朋友', '家人', '独行', '纪念日', '放松', '咖啡', '博物馆', '日出日落'];

    /* =========================================================
       坐标系纠偏：WGS-84（设备定位 / 记录存储）<-> GCJ-02（高德瓦片）
       ========================================================= */
    const GCJ_A = 6378245.0;
    const GCJ_EE = 0.00669342162296594323;

    function outOfChina(lat, lon) {
        return lon < 72.004 || lon > 137.8347 || lat < 0.8293 || lat > 55.8271;
    }

    function gcjTransformLat(x, y) {
        let ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
        ret += (20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0 / 3.0;
        ret += (20.0 * Math.sin(y * Math.PI) + 40.0 * Math.sin(y / 3.0 * Math.PI)) * 2.0 / 3.0;
        ret += (160.0 * Math.sin(y / 12.0 * Math.PI) + 320.0 * Math.sin(y * Math.PI / 30.0)) * 2.0 / 3.0;
        return ret;
    }

    function gcjTransformLon(x, y) {
        let ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
        ret += (20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0 / 3.0;
        ret += (20.0 * Math.sin(x * Math.PI) + 40.0 * Math.sin(x / 3.0 * Math.PI)) * 2.0 / 3.0;
        ret += (150.0 * Math.sin(x / 12.0 * Math.PI) + 300.0 * Math.sin(x / 30.0 * Math.PI)) * 2.0 / 3.0;
        return ret;
    }

    function wgs84ToGcj02(lat, lon) {
        if (outOfChina(lat, lon)) return [lat, lon];
        let dLat = gcjTransformLat(lon - 105.0, lat - 35.0);
        let dLon = gcjTransformLon(lon - 105.0, lat - 35.0);
        const radLat = lat / 180.0 * Math.PI;
        let magic = Math.sin(radLat);
        magic = 1 - GCJ_EE * magic * magic;
        const sqrtMagic = Math.sqrt(magic);
        dLat = (dLat * 180.0) / ((GCJ_A * (1 - GCJ_EE)) / (magic * sqrtMagic) * Math.PI);
        dLon = (dLon * 180.0) / (GCJ_A / sqrtMagic * Math.cos(radLat) * Math.PI);
        return [lat + dLat, lon + dLon];
    }

    function gcj02ToWgs84(lat, lon) {
        if (outOfChina(lat, lon)) return [lat, lon];
        let wLat = lat;
        let wLon = lon;
        for (let i = 0; i < 6; i++) {
            const g = wgs84ToGcj02(wLat, wLon);
            const dLat = g[0] - lat;
            const dLon = g[1] - lon;
            wLat -= dLat;
            wLon -= dLon;
            if (Math.abs(dLat) < 1e-9 && Math.abs(dLon) < 1e-9) break;
        }
        return [wLat, wLon];
    }

    /* =========================================================
       足迹地图：全屏地图 + 我的足迹 + 编辑/查看弹窗
       ========================================================= */
    const DEMO_PINS = [
        { city: '北京', prov: '北京市', lat: 39.904, lon: 116.407, emoji: '🏮', title: '胡同里的第一场雪', place: '北京 · 东城区', time: '2026.01.18 14:20', desc: '下雪的午后，胡同口飘着糖炒栗子的味道。房东阿姨说，这是今年最像冬天的一天。', dur: '0:12', g: ['#8B5CF6', '#FF5FA8'] },
        { city: '哈尔滨', prov: '黑龙江省', lat: 45.757, lon: 126.642, emoji: '❄️', title: '冰雪大世界冻红了鼻子', place: '黑龙江 · 哈尔滨', time: '2026.01.05 19:40', desc: '零下 26 度，手里举着马迭尔冰棍，四周全是会发光的冰城堡。', dur: '0:09', g: ['#2F6BFF', '#22B8E6'] },
        { city: '西安', prov: '陕西省', lat: 34.265, lon: 108.940, emoji: '🥟', title: '回民街的肉夹馍', place: '陕西 · 西安', time: '2026.04.12 12:10', desc: '排了二十分钟的队，第一口就觉得值。老板说，馍要现烤的才脆。', dur: '0:07', g: ['#FF4B4B', '#FF7A1A'] },
        { city: '成都', prov: '四川省', lat: 30.658, lon: 104.066, emoji: '🐼', title: '熊猫基地的早晨', place: '四川 · 成都', time: '2026.05.03 09:30', desc: '八点半，两只滚滚刚开始啃竹子，围观群众比熊猫还激动。', dur: '0:15', g: ['#25C685', '#22B8E6'] },
        { city: '拉萨', prov: '西藏自治区', lat: 29.660, lon: 91.132, emoji: '🏔️', title: '布达拉宫下的阳光', place: '西藏 · 拉萨', time: '2026.07.21 16:05', desc: '云很低，阳光很晒，转经的人走得不紧不慢。', dur: '0:11', g: ['#FFB81F', '#FF4B4B'] },
        { city: '上海', prov: '上海市', lat: 31.230, lon: 121.474, emoji: '🌃', title: '外滩的晚风', place: '上海 · 黄浦', time: '2026.03.02 19:45', desc: '轮渡靠岸的时候，对岸的灯刚好全亮起来。风有点大，但值得。', dur: '0:08', g: ['#7C4DFF', '#2F6BFF'] },
        { city: '广州', prov: '广东省', lat: 23.129, lon: 113.264, emoji: '🍵', title: '一盅两件的早茶', place: '广东 · 广州', time: '2026.08.09 08:40', desc: '虾饺、凤爪、流沙包，一壶普洱喝到中午。阿姨说，慢慢饮啦。', dur: '0:10', g: ['#FF7A1A', '#FFB81F'] }
    ];

    const HOME_BOUNDS = [[18.0, 73.5], [53.8, 135.2]];

    function initFootprintApp() {
        const store = window.FootprintStore || null;
        const data = window.CHINA_MAP;
        const L = window.L || null;
        const mapEl = $('#map');
        const memoryModal = $('#memory-modal');
        const editorModal = $('#editor-modal');
        const confirmModal = $('#confirm-modal');
        const photoModal = $('#photo-modal');
        const pickBar = $('#pick-bar');
        const statEl = $('#map-stat');
        const hintEl = $('#map-hint');

        const provList = data && Array.isArray(data.provinces)
            ? data.provinces.map((p) => ({ name: p.name, short: p.short, rings: parseRings(p.d) }))
            : [];

        let map = null;
        let activeTileLayers = [];
        let activeLayerKey = 'standard';
        let activeCrs = 'gcj02';
        let tileErrorToasted = false;
        const demoMarkers = [];
        const userMarkers = [];
        const userRecords = [];
        let pickMode = false;
        let confirmRec = null;
        const memoryState = { kind: null, btn: null, urls: [], rec: null };
        let editorBound = false;

        /* ---------- 图层（免注册公开瓦片源） ---------- */
        const GCJ = 'gcj02';
        const WGS = 'wgs84';
        const LAYERS = {
            standard: {
                crs: GCJ,
                make: () => L.tileLayer('https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}', {
                    subdomains: '1234', minZoom: 3, maxZoom: 18,
                    attribution: '&copy; <a href="https://www.amap.com/" target="_blank" rel="noopener">高德地图</a>'
                })
            },
            satellite: {
                crs: GCJ,
                make: () => L.tileLayer('https://webst0{s}.is.autonavi.com/appmaptile?style=6&x={x}&y={y}&z={z}', {
                    subdomains: '1234', minZoom: 3, maxZoom: 18,
                    attribution: '&copy; <a href="https://www.amap.com/" target="_blank" rel="noopener">高德地图</a> · 卫星影像'
                })
            },
            terrain: {
                crs: WGS,
                make: () => L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', {
                    minZoom: 3, maxZoom: 18,
                    attribution: 'Tiles &copy; <a href="https://www.esri.com/" target="_blank" rel="noopener">Esri</a> — Esri, HERE, Garmin, FAO, NOAA, USGS'
                })
            }
        };

        function toMapPos(lat, lon) {
            if (activeCrs === GCJ) return wgs84ToGcj02(lat, lon);
            return [lat, lon];
        }

        function fromMapPos(lat, lon) {
            if (activeCrs === GCJ) return gcj02ToWgs84(lat, lon);
            return [lat, lon];
        }

        function makePinIcon(kind, emoji, color, idx) {
            const delay = (0.1 + (idx || 0) * 0.06).toFixed(2);
            const html = '<span class="pin-pulse"></span>' +
                '<span class="pin-bubble" style="background:' + color + ';animation-delay:' + delay + 's">' + emoji + '</span>' +
                (kind === 'user' ? '<span class="pin-star" aria-hidden="true">⭐</span>' : '');
            return L.divIcon({
                className: 'fp-pin-icon ' + kind,
                html,
                iconSize: [44, 44],
                iconAnchor: [22, 44]
            });
        }

        function applyLayer(key) {
            if (!map || !LAYERS[key]) return;
            activeTileLayers.forEach((t) => { try { map.removeLayer(t); } catch (e) { /* ignore */ } });
            activeTileLayers = [];
            const def = LAYERS[key];
            const layer = def.make();
            layer.on('tileerror', () => {
                if (tileErrorToasted) return;
                tileErrorToasted = true;
                toast('部分地图瓦片没加载出来，检查一下网络，或切换图层试试 🗺️', 3200);
            });
            layer.addTo(map);
            activeTileLayers.push(layer);
            activeLayerKey = key;
            activeCrs = def.crs;
            updateMarkersCrs();
            $$('.layer-btn').forEach((b) => {
                const on = b.dataset.layer === key;
                b.classList.toggle('active', on);
                b.setAttribute('aria-pressed', on ? 'true' : 'false');
            });
        }

        function updateMarkersCrs() {
            demoMarkers.forEach((o) => {
                if (typeof o.pin.lat === 'number') o.marker.setLatLng(toMapPos(o.pin.lat, o.pin.lon));
            });
            userMarkers.forEach((o) => {
                const r = o.rec;
                if (r && typeof r.lat === 'number' && typeof r.lon === 'number') {
                    o.marker.setLatLng(toMapPos(r.lat, r.lon));
                }
            });
        }

        function fitHome(animate) {
            if (!map) return;
            map.fitBounds(HOME_BOUNDS, {
                paddingTopLeft: [20, 76],
                paddingBottomRight: [20, 78],
                animate: !!animate && !reduceMotion
            });
        }

        /* ---------- 地图初始化 ---------- */
        if (mapEl && L) {
            map = L.map(mapEl, {
                center: [35.5, 104.5],
                zoom: 4,
                minZoom: 3,
                maxZoom: 18,
                zoomControl: false,
                attributionControl: false,
                zoomSnap: 0.25,
                wheelPxPerZoomLevel: 110,
                worldCopyJump: false
            });
            L.control.attribution({ position: 'bottomleft', prefix: false }).addTo(map);

            applyLayer('standard');
            fitHome(false);

            map.on('click', (e) => {
                if (!pickMode) return;
                const w = fromMapPos(e.latlng.lat, e.latlng.lng);
                finishPick(w[0], w[1]);
            });

            /* 缩放按钮 */
            const zoomInBtn = $('#zoom-in');
            const zoomOutBtn = $('#zoom-out');
            if (zoomInBtn) zoomInBtn.addEventListener('click', () => { if (map) map.zoomIn(); });
            if (zoomOutBtn) zoomOutBtn.addEventListener('click', () => { if (map) map.zoomOut(); });

            /* 图层切换 */
            $$('.layer-btn').forEach((b) => {
                b.addEventListener('click', () => {
                    const k = b.dataset.layer;
                    if (!k || k === activeLayerKey) return;
                    applyLayer(k);
                });
            });

            /* 首页按钮：回到中国全图 */
            const homeLink = $('#logo-home');
            if (homeLink) {
                homeLink.addEventListener('click', (e) => {
                    e.preventDefault();
                    fitHome(true);
                });
            }

            /* 示例记忆点 */
            DEMO_PINS.forEach((pin, i) => {
                if (typeof pin.lat !== 'number' || typeof pin.lon !== 'number') return;
                const marker = L.marker(toMapPos(pin.lat, pin.lon), {
                    icon: makePinIcon('demo', pin.emoji, pin.g[0], i),
                    zIndexOffset: 100
                }).addTo(map);
                marker.on('click', (e) => {
                    if (pickMode) return;
                    if (L.DomEvent) L.DomEvent.stopPropagation(e);
                    openMemoryCard('demo', pin, marker.getElement());
                });
                demoMarkers.push({ marker, pin });
            });
        } else if (mapEl) {
            mapEl.innerHTML = '<div style="position:absolute;inset:0;display:grid;place-items:center;padding:24px;text-align:center;font-weight:800;">地图引擎没有加载成功，刷新页面再试试 🗺️</div>';
        }

        /* ---------- 位置识别 ---------- */
        function describeLocation(lat, lon) {
            const xy = project(lon, lat);
            let prov = null;
            for (let i = 0; i < provList.length; i++) {
                if (pointInRings(xy[0], xy[1], provList[i].rings)) { prov = provList[i]; break; }
            }
            const near = nearestCity(lat, lon);
            if (prov) {
                let place;
                if (near.name === prov.short) place = prov.short;
                else if (near.km <= 80) place = prov.short + ' · ' + near.name + (near.km > 12 ? '附近' : '');
                else place = prov.name;
                return { prov: prov.name, provShort: prov.short, place };
            }
            return { prov: '', provShort: '', place: fmtLatLon(lat, lon) };
        }

        function focusRecord(rec) {
            if (!map || !rec || typeof rec.lat !== 'number' || typeof rec.lon !== 'number') return;
            const pos = toMapPos(rec.lat, rec.lon);
            const z = Math.max(map.getZoom(), 12);
            if (reduceMotion) map.setView(pos, z);
            else map.flyTo(pos, z, { duration: 0.8 });
        }

        /* ---------- 统计 / 提示 / 抽屉列表 ---------- */
        function updateHint() {
            if (!hintEl) return;
            let seen = false;
            try { seen = localStorage.getItem('av_fp_hint_seen') === '1'; } catch (e) { seen = false; }
            hintEl.hidden = seen || userRecords.length > 0;
        }

        function renderMyList(provNames) {
            const list = $('#my-list');
            const provBox = $('#lit-provs');
            if (list) {
                list.innerHTML = '';
                if (!userRecords.length) {
                    const empty = document.createElement('div');
                    empty.className = 'my-empty';
                    empty.textContent = '还没有记录，点「记录一枚足迹」开始吧 🌱';
                    list.appendChild(empty);
                } else {
                    userRecords.forEach((rec) => {
                        const b = document.createElement('button');
                        b.type = 'button';
                        b.className = 'my-row';
                        b.setAttribute('aria-label', '查看足迹：' + (rec.title || '未命名足迹'));
                        const em = document.createElement('span');
                        em.className = 'my-emoji';
                        em.style.background = PALETTE[hashStr(rec.id) % PALETTE.length];
                        em.textContent = String(rec.emoji || '📍').slice(0, 8);
                        const info = document.createElement('span');
                        info.className = 'my-info';
                        const bt = document.createElement('b');
                        bt.textContent = rec.title || '未命名足迹';
                        const sm = document.createElement('small');
                        sm.textContent = '📍 ' + (rec.place || '未知地点') + ' · ' + (rec.timeText || formatTimeText(rec.timeVal));
                        info.appendChild(bt);
                        info.appendChild(sm);
                        const go = document.createElement('span');
                        go.className = 'my-go';
                        go.setAttribute('aria-hidden', 'true');
                        go.textContent = '查看 ›';
                        b.appendChild(em);
                        b.appendChild(info);
                        b.appendChild(go);
                        b.addEventListener('click', () => {
                            const infoDrawer = $('#drawer-info');
                            if (infoDrawer && infoDrawer.classList.contains('open')) {
                                const c = $('[data-close-drawer]', infoDrawer);
                                if (c) c.click();
                            }
                            focusRecord(rec);
                            const hit = userMarkers.find((o) => o.rec.id === rec.id);
                            openMemoryCard('mine', rec, hit ? hit.marker.getElement() : null);
                        });
                        list.appendChild(b);
                    });
                }
            }
            if (provBox) {
                provBox.innerHTML = '';
                (provNames || []).forEach((name) => {
                    const s = document.createElement('span');
                    s.className = 'chip-prov';
                    s.textContent = '✨ ' + name;
                    provBox.appendChild(s);
                });
            }
        }

        function updateMapUI() {
            const lit = {};
            userRecords.forEach((r) => { if (r && r.prov) lit[r.prov] = (lit[r.prov] || 0) + 1; });
            const provNames = Object.keys(lit);
            if (statEl) statEl.textContent = '🦶 我的足迹 ' + userRecords.length + ' 个' + (provNames.length ? ' · 点亮 ' + provNames.length + ' 省' : '');
            renderMyList(provNames);
            updateHint();
        }

        /* ---------- 我的足迹：渲染 / 刷新 ---------- */
        function renderUserPins() {
            if (map) {
                userMarkers.forEach((o) => { try { map.removeLayer(o.marker); } catch (e) { /* ignore */ } });
            }
            userMarkers.length = 0;
            if (map && L) {
                userRecords.forEach((rec, i) => {
                    if (typeof rec.lat !== 'number' || typeof rec.lon !== 'number') return;
                    const color = PALETTE[hashStr(rec.id) % PALETTE.length];
                    const emoji = escHtml(String(rec.emoji || '📍').slice(0, 8));
                    const marker = L.marker(toMapPos(rec.lat, rec.lon), {
                        icon: makePinIcon('user', emoji, color, i),
                        zIndexOffset: 300
                    }).addTo(map);
                    marker.on('click', (e) => {
                        if (pickMode) return;
                        if (L.DomEvent) L.DomEvent.stopPropagation(e);
                        openMemoryCard('mine', rec, marker.getElement());
                    });
                    userMarkers.push({ marker, rec });
                });
            }
            updateMapUI();
        }

        async function reloadRecords() {
            let all = [];
            if (store) {
                try { all = await store.list(); } catch (e) { all = []; }
            }
            userRecords.length = 0;
            (Array.isArray(all) ? all : []).forEach((r) => { if (r && r.id) userRecords.push(r); });
            renderUserPins();
        }

        /* ---------- 记忆卡弹窗 ---------- */
        const memEmoji = $('#memory-emoji');
        const memBadge = $('#memory-badge');
        const memTitle = $('#memory-title');
        const memPlace = $('#memory-place');
        const memTime = $('#memory-time');
        const memDesc = $('#memory-desc');
        const memTags = $('#memory-tags');
        const memPhotos = $('#memory-photos');
        const memAudioDemo = $('#memory-audio-demo');
        const memDur = $('#memory-dur');
        const memAudioReal = $('#memory-audio-real');
        const memAudioEl = $('#memory-audio-el');
        const memNote = $('#memory-note');
        const memActions = $('#memory-actions');
        const memCover = $('#memory-cover');
        const DEMO_NOTE = memNote ? memNote.textContent : '';

        function clearMemoryUrls() {
            memoryState.urls.forEach((u) => { try { URL.revokeObjectURL(u); } catch (e) { /* ignore */ } });
            memoryState.urls = [];
        }

        function clearPinActive() {
            if (memoryState.btn) {
                memoryState.btn.classList.remove('active');
                memoryState.btn = null;
            }
        }

        function openMemoryCard(kind, item, btn) {
            if (!memoryModal) return;
            closePhoto();
            if (memAudioEl) {
                try { memAudioEl.pause(); } catch (e) { /* ignore */ }
                memAudioEl.removeAttribute('src');
                try { memAudioEl.load(); } catch (e) { /* ignore */ }
            }
            clearMemoryUrls();
            clearPinActive();
            if (btn && btn.classList) {
                btn.classList.add('active');
                memoryState.btn = btn;
            }
            const isMine = kind === 'mine';
            memoryState.kind = kind;
            memoryState.rec = isMine ? item : null;

            if (memEmoji) memEmoji.textContent = item.emoji || '📍';
            if (memBadge) memBadge.textContent = isMine ? '我的足迹' : '示例记忆';
            if (memTitle) memTitle.textContent = item.title || '未命名足迹';
            if (memPlace) memPlace.textContent = '📍 ' + (item.place || '未知地点');
            if (memTime) memTime.textContent = '🕒 ' + (isMine ? (item.timeText || formatTimeText(item.timeVal)) : item.time);
            if (memDesc) {
                memDesc.textContent = item.desc || '';
                memDesc.hidden = !item.desc;
            }
            if (memCover) {
                const g1 = isMine ? PALETTE[hashStr(item.id) % PALETTE.length] : item.g[0];
                const g2 = isMine ? PALETTE[(hashStr(item.id) + 3) % PALETTE.length] : item.g[1];
                memCover.style.setProperty('--g1', g1);
                memCover.style.setProperty('--g2', g2);
            }

            if (memTags) {
                const tags = isMine && Array.isArray(item.tags) ? item.tags : [];
                memTags.innerHTML = '';
                tags.forEach((t) => {
                    const s = document.createElement('span');
                    s.className = 'chip-tag';
                    s.textContent = '#' + t;
                    memTags.appendChild(s);
                });
                memTags.hidden = tags.length === 0;
            }

            if (memPhotos) {
                memPhotos.innerHTML = '';
                const photos = isMine && Array.isArray(item.photos) ? item.photos : [];
                memPhotos.classList.toggle('single', photos.length === 1);
                photos.forEach((p) => {
                    if (!p || !p.blob) return;
                    const url = URL.createObjectURL(p.blob);
                    memoryState.urls.push(url);
                    const b = document.createElement('button');
                    b.type = 'button';
                    b.className = 'memory-photo';
                    b.setAttribute('aria-label', '放大查看照片');
                    const img = document.createElement('img');
                    img.src = url;
                    img.alt = item.title || '足迹照片';
                    b.appendChild(img);
                    b.addEventListener('click', () => openPhoto(url));
                    memPhotos.appendChild(b);
                });
                memPhotos.hidden = memPhotos.children.length === 0;
            }

            const hasReal = isMine && !!(item.audio && item.audio.blob);
            if (memAudioDemo) {
                memAudioDemo.hidden = isMine;
                if (!isMine && memDur) memDur.textContent = item.dur || '';
            }
            if (memAudioReal && memAudioEl) {
                if (hasReal) {
                    const url = URL.createObjectURL(item.audio.blob);
                    memoryState.urls.push(url);
                    memAudioEl.src = url;
                    memAudioReal.hidden = false;
                } else {
                    memAudioEl.removeAttribute('src');
                    memAudioReal.hidden = true;
                }
            }

            if (memNote) {
                if (isMine) {
                    memNote.textContent = (store && store.isLocalOnly())
                        ? '⚠️ 当前浏览器不支持本机数据库，数据只在本次打开期间有效'
                        : '💾 保存在本机浏览器 · 登录上线后可同步云端';
                } else {
                    memNote.textContent = DEMO_NOTE;
                }
            }
            if (memActions) memActions.hidden = !isMine;

            memoryModal.hidden = false;
            syncScrollLock();
        }

        function closeMemory() {
            if (!memoryModal || memoryModal.hidden) return;
            closePhoto();
            if (memAudioEl) {
                try { memAudioEl.pause(); } catch (e) { /* ignore */ }
                memAudioEl.removeAttribute('src');
                try { memAudioEl.load(); } catch (e) { /* ignore */ }
            }
            clearMemoryUrls();
            memoryModal.hidden = true;
            clearPinActive();
            memoryState.kind = null;
            memoryState.rec = null;
            syncScrollLock();
        }

        /* ---------- 照片放大 ---------- */
        function openPhoto(url) {
            if (!photoModal) return;
            const img = $('#photo-img');
            if (img) img.src = url;
            photoModal.hidden = false;
            syncScrollLock();
        }

        function closePhoto() {
            if (!photoModal || photoModal.hidden) return;
            photoModal.hidden = true;
            const img = $('#photo-img');
            if (img) img.removeAttribute('src');
            syncScrollLock();
        }

        /* ---------- 删除确认 ---------- */
        function openConfirm(rec) {
            if (!confirmModal || !rec) return;
            confirmRec = rec;
            const text = $('#confirm-text');
            if (text) text.textContent = '删除「' + (rec.title || '这枚足迹') + '」？照片和录音也会一起删掉，没法恢复。';
            confirmModal.hidden = false;
            syncScrollLock();
        }

        function closeConfirm() {
            if (!confirmModal || confirmModal.hidden) return;
            confirmModal.hidden = true;
            confirmRec = null;
            syncScrollLock();
        }

        async function doDelete() {
            const rec = confirmRec;
            closeConfirm();
            if (!rec) return;
            closeMemory();
            if (store) {
                try { await store.remove(rec.id); } catch (e) { /* ignore */ }
            }
            await reloadRecords();
            toast('已删除 🗑️', 2200);
        }

        /* ---------- 编辑器 ---------- */
        const edTitle = $('#ed-title');
        const edPlace = $('#ed-place');
        const edTime = $('#ed-time');
        const edDesc = $('#ed-desc');
        const edEmoji = $('#ed-emoji');
        const edTags = $('#ed-tags');
        const edTagInput = $('#ed-tag-input');
        const edTagAdd = $('#ed-tag-add');
        const edLocBox = $('#ed-loc-box');
        const edLocName = $('#ed-loc-name');
        const edLocCoords = $('#ed-loc-coords');
        const edLocStatus = $('#ed-loc-status');
        const edGeoBtn = $('#ed-geo-btn');
        const edPickBtn = $('#ed-pick-btn');
        const edCameraBtn = $('#ed-camera-btn');
        const edPhotoBtn = $('#ed-photo-btn');
        const edCameraInput = $('#ed-camera-input');
        const edPhotoInput = $('#ed-photo-input');
        const edPhotoPreviews = $('#ed-photo-previews');
        const edRecBtn = $('#ed-rec-btn');
        const edAudioBtn = $('#ed-audio-btn');
        const edAudioInput = $('#ed-audio-input');
        const edAudioPreview = $('#ed-audio-preview');
        const editorKicker = $('#editor-kicker');
        const editorTitle = $('#editor-title');

        const ed = {
            draft: null,
            editingId: null,
            geoSeq: 0,
            saving: false,
            tagOptions: PRESET_TAGS.slice(),
            rec: null,
            recBusy: false
        };

        function revokeDraftUrls(draft) {
            if (!draft) return;
            (draft.photos || []).forEach((p) => {
                if (p && p.url) { try { URL.revokeObjectURL(p.url); } catch (e) { /* ignore */ } }
            });
            if (draft.audio && draft.audio.url) {
                try { URL.revokeObjectURL(draft.audio.url); } catch (e) { /* ignore */ }
            }
        }

        function updateRecBtn() {
            if (!edRecBtn) return;
            if (ed.rec) {
                const sec = Math.max(0, Math.round((Date.now() - ed.rec.startedAt) / 1000));
                edRecBtn.classList.add('recording');
                edRecBtn.textContent = '⏹ 停止录音 ' + fmtDur(sec);
            } else {
                edRecBtn.classList.remove('recording');
                edRecBtn.textContent = '🎙️ 开始录音';
            }
        }

        function stopRecording(discard) {
            const r = ed.rec;
            if (!r) return;
            ed.rec = null;
            r.discard = discard !== false;
            if (r.timer) clearInterval(r.timer);
            r.timer = null;
            let stopping = false;
            try {
                if (r.recorder && r.recorder.state !== 'inactive') {
                    r.recorder.stop();
                    stopping = true;
                }
            } catch (e) { /* ignore */ }
            if (!stopping) {
                try { (r.stream.getTracks ? r.stream.getTracks() : []).forEach((t) => t.stop()); } catch (e) { /* ignore */ }
            }
            updateRecBtn();
        }

        async function startRecording() {
            if (ed.rec) { stopRecording(false); return; }
            if (ed.recBusy) return;
            if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function' || !window.MediaRecorder) {
                toast('这个浏览器不支持录音，可以选本地音频文件 📁', 3200);
                return;
            }
            ed.recBusy = true;
            let stream;
            try {
                stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            } catch (err) {
                ed.recBusy = false;
                const name = err && err.name;
                if (name === 'NotAllowedError' || name === 'SecurityError') toast('麦克风权限被拒绝了，可以选本地音频文件 📁', 3200);
                else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') toast('没有找到麦克风，可以选本地音频文件 📁', 3200);
                else toast('打开麦克风失败，可以选本地音频文件 📁', 3200);
                return;
            }
            ed.recBusy = false;
            if (!ed.draft || editorModal.hidden) {
                try { (stream.getTracks ? stream.getTracks() : []).forEach((t) => t.stop()); } catch (e) { /* ignore */ }
                return;
            }
            let recorder;
            try {
                recorder = new window.MediaRecorder(stream);
            } catch (err) {
                try { (stream.getTracks ? stream.getTracks() : []).forEach((t) => t.stop()); } catch (e) { /* ignore */ }
                toast('这个浏览器不支持录音，可以选本地音频文件 📁', 3200);
                return;
            }
            const r = { recorder, stream, chunks: [], timer: null, startedAt: Date.now(), discard: false, draft: ed.draft };
            ed.rec = r;
            recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) r.chunks.push(e.data); };
            recorder.onerror = () => {
                if (ed.rec === r) { ed.rec = null; updateRecBtn(); }
                r.discard = true;
                if (r.timer) clearInterval(r.timer);
                r.timer = null;
                try { (stream.getTracks ? stream.getTracks() : []).forEach((t) => t.stop()); } catch (e) { /* ignore */ }
                toast('录音出了点问题，再试一次或选本地音频 📁', 3000);
            };
            recorder.onstop = () => {
                if (r.timer) clearInterval(r.timer);
                r.timer = null;
                try { (stream.getTracks ? stream.getTracks() : []).forEach((t) => t.stop()); } catch (e) { /* ignore */ }
                if (ed.rec === r) { ed.rec = null; updateRecBtn(); }
                if (r.discard || ed.draft !== r.draft || !ed.draft) return;
                const dur = Math.max(1, Math.round((Date.now() - r.startedAt) / 1000));
                const type = recorder.mimeType || (r.chunks[0] && r.chunks[0].type) || 'audio/webm';
                const blob = new Blob(r.chunks, { type });
                if (!blob.size) { toast('没录到声音，再试一次吧 🎙️', 2800); return; }
                setDraftAudio(ed.draft, blob, dur);
                toast('录好了，点播放听听看 🎧', 2200);
            };
            try {
                recorder.start();
            } catch (err) {
                ed.rec = null;
                try { (stream.getTracks ? stream.getTracks() : []).forEach((t) => t.stop()); } catch (e) { /* ignore */ }
                updateRecBtn();
                toast('录音启动失败了，可以选本地音频文件 📁', 3000);
                return;
            }
            updateRecBtn();
            r.timer = setInterval(() => {
                if (ed.rec !== r) return;
                const sec = Math.round((Date.now() - r.startedAt) / 1000);
                if (sec >= 120) { stopRecording(false); return; }
                updateRecBtn();
            }, 250);
        }

        function setDraftAudio(draft, blob, durSec) {
            if (!draft) return;
            if (draft.audio && draft.audio.url) {
                try { URL.revokeObjectURL(draft.audio.url); } catch (e) { /* ignore */ }
            }
            let url = '';
            try { url = URL.createObjectURL(blob); } catch (e) { /* ignore */ }
            draft.audio = { blob, url, durSec: Math.max(1, Math.round(Number(durSec) || 1)) };
            renderAudioPreview();
        }

        function renderAudioPreview() {
            if (!edAudioPreview) return;
            const draft = ed.draft;
            edAudioPreview.innerHTML = '';
            if (!draft || !draft.audio) {
                edAudioPreview.hidden = true;
                return;
            }
            const a = draft.audio;
            const audio = document.createElement('audio');
            audio.controls = true;
            audio.preload = 'metadata';
            if (a.url) audio.src = a.url;
            const durEl = document.createElement('span');
            durEl.className = 'ed-audio-dur';
            durEl.textContent = fmtDur(a.durSec);
            const rm = document.createElement('button');
            rm.type = 'button';
            rm.className = 'ed-audio-rm';
            rm.setAttribute('aria-label', '删除这段语音');
            rm.textContent = '✕';
            rm.addEventListener('click', () => {
                try { audio.pause(); } catch (e) { /* ignore */ }
                const cur = ed.draft;
                if (cur && cur.audio === a) {
                    if (a.url) { try { URL.revokeObjectURL(a.url); } catch (e) { /* ignore */ } }
                    cur.audio = null;
                    renderAudioPreview();
                }
            });
            edAudioPreview.appendChild(audio);
            edAudioPreview.appendChild(durEl);
            edAudioPreview.appendChild(rm);
            edAudioPreview.hidden = false;
        }

        function readAudioDuration(url) {
            return new Promise((resolve) => {
                const a = document.createElement('audio');
                let done = false;
                const finish = (sec) => {
                    if (done) return;
                    done = true;
                    try { a.removeAttribute('src'); } catch (e) { /* ignore */ }
                    resolve(Math.max(1, Math.round(Number(sec) || 1)));
                };
                a.preload = 'metadata';
                a.onloadedmetadata = () => finish(isFinite(a.duration) ? a.duration : 1);
                a.onerror = () => finish(1);
                setTimeout(() => finish(isFinite(a.duration) ? a.duration : 1), 1600);
                a.src = url;
            });
        }

        async function onAudioFile(e) {
            const input = e.target;
            const file = input.files && input.files[0];
            input.value = '';
            if (!file || !ed.draft) return;
            if (file.type && !/^audio\//.test(file.type) && !/\.(mp3|wav|m4a|aac|ogg|flac|webm|opus)$/i.test(file.name || '')) {
                toast('这个文件好像不是音频，换一个试试 🎵', 2800);
                return;
            }
            let url = '';
            try { url = URL.createObjectURL(file); } catch (err) { /* ignore */ }
            const dur = url ? await readAudioDuration(url) : 1;
            if (url) { try { URL.revokeObjectURL(url); } catch (err) { /* ignore */ } }
            if (!ed.draft) return;
            setDraftAudio(ed.draft, file, dur);
            toast('音频已选好 🎵', 2000);
        }

        function compressImage(file) {
            return new Promise((resolve) => {
                if (!file || !/^image\//.test(file.type || '')) { resolve(null); return; }
                if (/gif|svg/.test(file.type)) { resolve(file); return; }
                let url = '';
                try { url = URL.createObjectURL(file); } catch (e) { resolve(null); return; }
                const img = new Image();
                img.onload = () => {
                    try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ }
                    try {
                        const MAX = 1600;
                        const w = img.naturalWidth || img.width;
                        const h = img.naturalHeight || img.height;
                        if (!w || !h) { resolve(file); return; }
                        const ratio = Math.min(1, MAX / Math.max(w, h));
                        const cw = Math.max(1, Math.round(w * ratio));
                        const ch = Math.max(1, Math.round(h * ratio));
                        const canvas = document.createElement('canvas');
                        canvas.width = cw;
                        canvas.height = ch;
                        const ctx = canvas.getContext('2d');
                        if (!ctx) { resolve(file); return; }
                        ctx.fillStyle = '#FFFFFF';
                        ctx.fillRect(0, 0, cw, ch);
                        ctx.drawImage(img, 0, 0, cw, ch);
                        canvas.toBlob((blob) => {
                            if (blob && blob.size < file.size) resolve(blob);
                            else resolve(file);
                        }, 'image/jpeg', 0.82);
                    } catch (err) {
                        resolve(file);
                    }
                };
                img.onerror = () => {
                    try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ }
                    resolve(null);
                };
                img.src = url;
            });
        }

        async function addPhotoFiles(fileList) {
            const draft = ed.draft;
            if (!draft) return;
            const files = Array.from(fileList || []).filter((f) => f && (!f.type || /^image\//.test(f.type)));
            if (!files.length) { toast('没有可以识别的图片文件 🖼️', 2400); return; }
            let skippedFull = 0;
            let skippedBad = 0;
            for (let i = 0; i < files.length; i++) {
                if (draft.photos.length >= 4) { skippedFull++; continue; }
                const blob = await compressImage(files[i]);
                if (ed.draft !== draft) return;
                if (!blob) { skippedBad++; continue; }
                if (draft.photos.length >= 4) { skippedFull++; continue; }
                draft.photos.push({ blob, url: URL.createObjectURL(blob) });
            }
            if (ed.draft !== draft) return;
            renderPhotoPreviews();
            if (skippedFull > 0) toast('最多放 4 张照片，多出来的先不收啦 📷', 2600);
            else if (skippedBad > 0) toast('有 ' + skippedBad + ' 个文件没能读成图片 🖼️', 2600);
        }

        function renderPhotoPreviews() {
            if (!edPhotoPreviews) return;
            const draft = ed.draft;
            edPhotoPreviews.innerHTML = '';
            if (!draft) return;
            draft.photos.forEach((p, idx) => {
                const wrap = document.createElement('div');
                wrap.className = 'photo-thumb';
                const img = document.createElement('img');
                img.src = p.url;
                img.alt = '照片 ' + (idx + 1);
                const rm = document.createElement('button');
                rm.type = 'button';
                rm.className = 'photo-rm';
                rm.setAttribute('aria-label', '移除这张照片');
                rm.textContent = '✕';
                rm.addEventListener('click', () => {
                    const cur = ed.draft;
                    if (!cur) return;
                    const i = cur.photos.indexOf(p);
                    if (i >= 0) {
                        cur.photos.splice(i, 1);
                        if (p.url) { try { URL.revokeObjectURL(p.url); } catch (e) { /* ignore */ } }
                    }
                    renderPhotoPreviews();
                });
                wrap.appendChild(img);
                wrap.appendChild(rm);
                edPhotoPreviews.appendChild(wrap);
            });
        }

        function renderEmojiPicker() {
            if (!edEmoji) return;
            const cur = ed.draft ? ed.draft.emoji : '📍';
            edEmoji.innerHTML = '';
            EMOJIS.forEach((em) => {
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'emoji-opt' + (em === cur ? ' active' : '');
                b.textContent = em;
                b.setAttribute('aria-label', '图标 ' + em);
                b.setAttribute('aria-pressed', em === cur ? 'true' : 'false');
                b.addEventListener('click', () => {
                    if (!ed.draft) return;
                    ed.draft.emoji = em;
                    renderEmojiPicker();
                });
                edEmoji.appendChild(b);
            });
        }

        function renderTagPicker() {
            if (!edTags) return;
            const cur = ed.draft ? ed.draft.tags : [];
            edTags.innerHTML = '';
            ed.tagOptions.forEach((t) => {
                const on = cur.indexOf(t) >= 0;
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'tag-opt' + (on ? ' active' : '');
                b.textContent = '#' + t;
                b.setAttribute('aria-pressed', on ? 'true' : 'false');
                b.addEventListener('click', () => {
                    if (!ed.draft) return;
                    const i = ed.draft.tags.indexOf(t);
                    if (i >= 0) ed.draft.tags.splice(i, 1);
                    else ed.draft.tags.push(t);
                    renderTagPicker();
                });
                edTags.appendChild(b);
            });
        }

        function addCustomTag() {
            if (!ed.draft || !edTagInput) return;
            const raw = edTagInput.value.trim().replace(/^#+/, '').slice(0, 12);
            if (!raw) { edTagInput.focus(); return; }
            if (ed.tagOptions.indexOf(raw) < 0) ed.tagOptions.push(raw);
            if (ed.draft.tags.indexOf(raw) < 0) ed.draft.tags.push(raw);
            edTagInput.value = '';
            renderTagPicker();
        }

        function renderLocBox() {
            const d = ed.draft;
            if (!edLocBox) return;
            if (!d || typeof d.lat !== 'number' || typeof d.lon !== 'number') {
                if (edLocName) edLocName.textContent = '还没选位置';
                if (edLocCoords) edLocCoords.textContent = '点下面的按钮定位，或在地图上选点';
                if (edLocStatus) edLocStatus.textContent = '还没选位置';
                edLocBox.classList.remove('ok');
                return;
            }
            if (edLocName) edLocName.textContent = d.place || '已选位置';
            const latTxt = '纬度 ' + Math.abs(d.lat).toFixed(2) + '°' + (d.lat >= 0 ? 'N' : 'S');
            const lonTxt = '经度 ' + Math.abs(d.lon).toFixed(2) + '°' + (d.lon >= 0 ? 'E' : 'W');
            if (edLocCoords) edLocCoords.textContent = latTxt + ' · ' + lonTxt + (d.prov ? ' · ' + d.prov : ' · 地图范围外（也会记下坐标）');
            if (edLocStatus) edLocStatus.textContent = '✅ 位置已选好';
            edLocBox.classList.add('ok');
        }

        function applyLocation(lat, lon) {
            const d = ed.draft;
            if (!d) return;
            lat = Number(lat);
            lon = Number(lon);
            if (!isFinite(lat) || !isFinite(lon)) return;
            lat = Math.max(-90, Math.min(90, lat));
            lon = Math.max(-180, Math.min(180, lon));
            d.lat = Math.round(lat * 1e6) / 1e6;
            d.lon = Math.round(lon * 1e6) / 1e6;
            const info = describeLocation(d.lat, d.lon);
            d.prov = info.prov;
            d.provShort = info.provShort;
            d.place = info.place;
            if (edPlace) edPlace.value = info.place;
            renderLocBox();
        }

        function locateMe(auto) {
            const d = ed.draft;
            if (!d) return;
            const seq = ++ed.geoSeq;
            if (!navigator.geolocation || typeof navigator.geolocation.getCurrentPosition !== 'function') {
                if (edLocStatus) edLocStatus.textContent = '这个浏览器不支持定位';
                toast('这个浏览器不支持定位，试试在地图上选点 🗺️', 3000);
                return;
            }
            if (edLocStatus) edLocStatus.textContent = '📡 正在定位…';
            if (!auto) toast('正在定位… 📡', 1600);
            try {
                navigator.geolocation.getCurrentPosition((pos) => {
                    if (seq !== ed.geoSeq || ed.draft !== d || editorModal.hidden) return;
                    const c = pos && pos.coords ? pos.coords : {};
                    applyLocation(c.latitude, c.longitude);
                    if (!auto) toast('定位成功 📡', 1800);
                }, (err) => {
                    if (seq !== ed.geoSeq || ed.draft !== d) return;
                    const code = err && err.code;
                    let msg;
                    if (code === 1) msg = '定位权限被拒绝了，可以点「在地图上选点」🗺️';
                    else if (code === 3) msg = '定位超时了，再试一次或在地图上选点 🗺️';
                    else msg = '暂时拿不到定位信号，试试在地图上选点 🗺️';
                    if (edLocStatus) edLocStatus.textContent = '没定到位 · 可在地图上选点';
                    toast(msg, 3200);
                }, { enableHighAccuracy: false, timeout: 9000, maximumAge: 60000 });
            } catch (e) {
                if (edLocStatus) edLocStatus.textContent = '没定到位 · 可在地图上选点';
                toast('定位出了点问题，试试在地图上选点 🗺️', 3000);
            }
        }

        function openEditor(record) {
            if (!editorModal) return;
            stopRecording(true);
            ed.geoSeq++;
            if (ed.draft) revokeDraftUrls(ed.draft);
            const isEdit = !!record;
            const base = isEdit ? record : null;
            ed.editingId = isEdit ? record.id : null;

            const photoDraft = [];
            if (base && Array.isArray(base.photos)) {
                base.photos.forEach((p) => {
                    if (p && p.blob) {
                        try { photoDraft.push({ blob: p.blob, url: URL.createObjectURL(p.blob) }); } catch (e) { /* ignore */ }
                    }
                });
            }
            let audioDraft = null;
            if (base && base.audio && base.audio.blob) {
                try {
                    audioDraft = {
                        blob: base.audio.blob,
                        url: URL.createObjectURL(base.audio.blob),
                        durSec: Math.max(1, Math.round(Number(base.audio.durSec) || 1))
                    };
                } catch (e) { audioDraft = null; }
            }
            ed.draft = {
                lat: base && typeof base.lat === 'number' ? base.lat : null,
                lon: base && typeof base.lon === 'number' ? base.lon : null,
                prov: base && base.prov ? base.prov : '',
                provShort: base && base.provShort ? base.provShort : '',
                place: base && base.place ? base.place : '',
                emoji: base && base.emoji ? base.emoji : '📍',
                tags: base && Array.isArray(base.tags) ? base.tags.slice() : [],
                timeVal: base && base.timeVal ? base.timeVal : nowLocalValue(),
                photos: photoDraft,
                audio: audioDraft
            };
            ed.draft.tags.forEach((t) => { if (ed.tagOptions.indexOf(t) < 0) ed.tagOptions.push(t); });

            if (edTitle) edTitle.value = base ? (base.title || '') : '';
            if (edPlace) edPlace.value = ed.draft.place;
            if (edTime) edTime.value = ed.draft.timeVal;
            if (edDesc) edDesc.value = base ? (base.desc || '') : '';
            if (edTagInput) edTagInput.value = '';
            if (editorKicker) editorKicker.textContent = isEdit ? 'EDIT FOOTPRINT' : 'NEW FOOTPRINT';
            if (editorTitle) editorTitle.textContent = isEdit ? '编辑这枚足迹' : '记录一枚新足迹';
            renderEmojiPicker();
            renderTagPicker();
            renderPhotoPreviews();
            renderAudioPreview();
            renderLocBox();
            updateRecBtn();
            editorModal.hidden = false;
            syncScrollLock();
            if (!isEdit) locateMe(true);
        }

        function closeEditor() {
            if (!editorModal || editorModal.hidden) return;
            ed.geoSeq++;
            stopRecording(true);
            if (ed.draft) revokeDraftUrls(ed.draft);
            ed.draft = null;
            ed.editingId = null;
            editorModal.hidden = true;
            if (edAudioPreview) { edAudioPreview.hidden = true; edAudioPreview.innerHTML = ''; }
            if (edPhotoPreviews) edPhotoPreviews.innerHTML = '';
            syncScrollLock();
        }

        async function saveEditor() {
            const d = ed.draft;
            if (!d) return;
            if (typeof d.lat !== 'number' || typeof d.lon !== 'number') {
                toast('先选一个位置吧：点「用当前定位」或「在地图上选点」📍', 3200);
                return;
            }
            if (ed.saving) return;
            if (!store) { toast('本机存储不可用，暂时没法保存 😢', 3000); return; }
            ed.saving = true;
            try {
                if (edPlace) d.place = edPlace.value.trim() || d.place || '';
                const timeVal = (edTime && edTime.value) ? edTime.value : (d.timeVal || nowLocalValue());
                const existing = ed.editingId ? userRecords.find((r) => r.id === ed.editingId) : null;
                const now = Date.now();
                const wasEdit = !!ed.editingId;
                const rec = {
                    id: ed.editingId || newId(),
                    lat: d.lat,
                    lon: d.lon,
                    prov: d.prov || '',
                    provShort: d.provShort || '',
                    emoji: d.emoji || '📍',
                    title: ((edTitle && edTitle.value.trim()) || '未命名足迹').slice(0, 40),
                    place: d.place || fmtLatLon(d.lat, d.lon),
                    timeVal,
                    timeText: formatTimeText(timeVal),
                    desc: ((edDesc && edDesc.value.trim()) || '').slice(0, 320),
                    tags: d.tags.slice(),
                    photos: d.photos.map((p) => ({ blob: p.blob, type: p.blob.type || 'image/jpeg' })),
                    audio: d.audio ? { blob: d.audio.blob, type: d.audio.blob.type || 'audio/webm', durSec: d.audio.durSec } : null,
                    createdAt: existing && existing.createdAt ? existing.createdAt : now,
                    updatedAt: now
                };
                await store.add(rec);
                closeEditor();
                await reloadRecords();
                focusRecord(rec);
                toast(wasEdit ? '已更新 ✨' : '已保存 ✨', 2200);
                const pin = userMarkers.find((o) => o.rec.id === rec.id);
                openMemoryCard('mine', rec, pin ? pin.marker.getElement() : null);
            } catch (err) {
                toast('保存失败了，再试一次吧 😢', 3000);
            } finally {
                ed.saving = false;
            }
        }

        /* ---------- 地图选点 ---------- */
        function startPick() {
            if (!editorModal || editorModal.hidden) return;
            ed.geoSeq++;
            stopRecording(false);
            editorModal.hidden = true;
            pickMode = true;
            document.body.classList.add('picking');
            if (pickBar) pickBar.hidden = false;
            syncScrollLock();
            const d = ed.draft;
            if (map && d && typeof d.lat === 'number' && typeof d.lon === 'number') {
                const pos = toMapPos(d.lat, d.lon);
                const z = Math.max(map.getZoom(), 11);
                if (reduceMotion) map.setView(pos, z);
                else map.flyTo(pos, z, { duration: 0.7 });
            }
        }

        function endPick() {
            pickMode = false;
            document.body.classList.remove('picking');
            if (pickBar) pickBar.hidden = true;
            if (editorModal) editorModal.hidden = false;
            syncScrollLock();
        }

        function cancelPick() {
            if (!pickMode) return;
            endPick();
            toast('已取消选点，回到编辑页', 1800);
        }

        function finishPick(lat, lon) {
            if (!pickMode) return;
            pickMode = false;
            document.body.classList.remove('picking');
            if (pickBar) pickBar.hidden = true;
            applyLocation(lat, lon);
            if (editorModal) editorModal.hidden = false;
            syncScrollLock();
            toast('位置已选好 📍', 2000);
        }

        /* ---------- 事件绑定 ---------- */
        const locateBtn = $('#locate-btn');
        if (locateBtn) locateBtn.addEventListener('click', () => openEditor(null));

        const hintClose = $('#hint-close');
        if (hintClose && hintEl) {
            hintClose.addEventListener('click', () => {
                hintEl.hidden = true;
                try { localStorage.setItem('av_fp_hint_seen', '1'); } catch (e) { /* ignore */ }
            });
        }

        if (memoryModal) {
            const mc = $('#memory-close');
            if (mc) mc.addEventListener('click', closeMemory);
            memoryModal.addEventListener('click', (e) => { if (e.target === memoryModal) closeMemory(); });
        }
        const memEdit = $('#memory-edit');
        if (memEdit) memEdit.addEventListener('click', () => {
            const rec = memoryState.rec;
            if (!rec) return;
            closeMemory();
            openEditor(rec);
        });
        const memDelete = $('#memory-delete');
        if (memDelete) memDelete.addEventListener('click', () => {
            if (memoryState.rec) openConfirm(memoryState.rec);
        });

        if (photoModal) {
            const pc = $('#photo-close');
            if (pc) pc.addEventListener('click', closePhoto);
            photoModal.addEventListener('click', (e) => { if (e.target === photoModal) closePhoto(); });
        }

        if (confirmModal) {
            const cc = $('#confirm-cancel');
            const co = $('#confirm-ok');
            if (cc) cc.addEventListener('click', closeConfirm);
            if (co) co.addEventListener('click', doDelete);
            confirmModal.addEventListener('click', (e) => { if (e.target === confirmModal) closeConfirm(); });
        }

        if (editorModal && !editorBound) {
            editorBound = true;
            const ec = $('#editor-close');
            const cancel = $('#editor-cancel');
            const save = $('#editor-save');
            if (ec) ec.addEventListener('click', closeEditor);
            if (cancel) cancel.addEventListener('click', closeEditor);
            if (save) save.addEventListener('click', saveEditor);
            editorModal.addEventListener('click', (e) => { if (e.target === editorModal) closeEditor(); });

            if (edGeoBtn) edGeoBtn.addEventListener('click', () => locateMe(false));
            if (edPickBtn) edPickBtn.addEventListener('click', startPick);
            if (edPlace) edPlace.addEventListener('input', () => { if (ed.draft) ed.draft.place = edPlace.value; });

            if (edCameraBtn && edCameraInput) edCameraBtn.addEventListener('click', () => edCameraInput.click());
            if (edPhotoBtn && edPhotoInput) edPhotoBtn.addEventListener('click', () => edPhotoInput.click());
            if (edCameraInput) edCameraInput.addEventListener('change', () => {
                const files = Array.from(edCameraInput.files || []);
                edCameraInput.value = '';
                addPhotoFiles(files);
            });
            if (edPhotoInput) edPhotoInput.addEventListener('change', () => {
                const files = Array.from(edPhotoInput.files || []);
                edPhotoInput.value = '';
                addPhotoFiles(files);
            });

            if (edRecBtn) edRecBtn.addEventListener('click', startRecording);
            if (edAudioBtn && edAudioInput) edAudioBtn.addEventListener('click', () => edAudioInput.click());
            if (edAudioInput) edAudioInput.addEventListener('change', onAudioFile);

            if (edTagAdd) edTagAdd.addEventListener('click', addCustomTag);
            if (edTagInput) edTagInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' && !e.isComposing) {
                    e.preventDefault();
                    addCustomTag();
                }
            });
        }

        const pickCancel = $('#pick-cancel');
        if (pickCancel) pickCancel.addEventListener('click', cancelPick);

        function handleEscape() {
            if (photoModal && !photoModal.hidden) { closePhoto(); return true; }
            if (confirmModal && !confirmModal.hidden) { closeConfirm(); return true; }
            if (pickMode) { cancelPick(); return true; }
            if (editorModal && !editorModal.hidden) { closeEditor(); return true; }
            const notice = $('#notice-modal');
            if (notice && !notice.hidden) {
                const b = $('#notice-close');
                if (b) b.click();
                return true;
            }
            if (memoryModal && !memoryModal.hidden) { closeMemory(); return true; }
            const opened = $('.drawer.open');
            if (opened) {
                const c = $('[data-close-drawer]', opened);
                if (c) c.click();
                return true;
            }
            return false;
        }

        /* ---------- 启动 ---------- */
        reloadRecords();

        return { handleEscape };
    }

    /* =========================================================
       角落口袋 / 菜单：我的足迹、游戏角、收音机 抽屉
       ========================================================= */
    function initDrawers() {
        const mask = $('#drawer-mask');
        const drawers = { info: $('#drawer-info'), games: $('#drawer-games'), radio: $('#drawer-radio') };
        const btns = { info: $('#menu-btn'), games: $('#dock-games'), radio: $('#dock-radio') };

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

    /* ---------- 提示弹窗：登录（即将开放） ---------- */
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
                '下一版会接入真正的账号密码登录（方案 B · 云端存档）：登录后，你的足迹、照片和语音跟着账号走，手机和电脑自动同步。现在记录的足迹先保存在你自己的浏览器里。'
            ));
        }
    }

    /* ---------- 全局 Esc：按层级关闭弹窗 / 选点 / 抽屉 ---------- */
    function initEscape(getApp) {
        document.addEventListener('keydown', (e) => {
            if (e.key !== 'Escape') return;
            const app = getApp();
            if (app && app.handleEscape && app.handleEscape()) return;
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
    const app = { footprint: null };

    function init() {
        app.footprint = initFootprintApp();
        initDrawers();
        initNotices();
        initArcade();
        initEscape(() => app.footprint);
        radio.initUI();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
    window.addEventListener('pageshow', initArcade);
})();
