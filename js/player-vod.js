/* player-vod.js — VOD/Series player glue: reads ?url=, starts playback, drives
 * the OSD and the remote. Pairs with player.js (the IPTVPlayer instance `player`).
 *
 * Interaction model (per the agreed remote-customization spec): while the OSD
 * is showing, the D-pad performs TRANSPORT actions directly — LEFT/RIGHT seek,
 * UP/DOWN jump episodes, OK plays/pauses — rather than tabbing a focus cursor
 * around the control row. The colored remote buttons reach the less-common
 * actions (quality/subtitles/favorite/info). Every one of these bindings is
 * user-configurable from Settings → Remote (see REMOTE_KEY below); this file
 * always reads the live mapping rather than assuming the defaults.
 */
(function () {
    'use strict';

    var KEY = {
        LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, ENTER: 13,
        BACK: 461, ESC: 27,
        PLAY: 415, PAUSE: 19, PLAYPAUSE: 463, STOP: 413,
        FF: 417, RW: 412,
        RED: 403, GREEN: 404, YELLOW: 405, BLUE: 406
    };

    var video = document.getElementById('player');
    var osd    = document.getElementById('osd');

    /* ── Params ──────────────────────────────────────────────────────────── */
    function param(name) {
        var m = window.location.search.match(new RegExp('[?&]' + name + '=([^&]*)'));
        return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : '';
    }
    function lsGet(key) { try { return localStorage.getItem(key) || ''; } catch (e) { return ''; } }

    var url   = param('url')   || lsGet('iptv_play_url');
    var title = param('title') || lsGet('iptv_play_title');

    /* Resume / progress metadata written by the page that launched playback
       (Home, Series, Movies). Ignore it unless it matches this exact URL, so
       a stale entry from a previous play can't apply here. */
    var meta = null;
    try { meta = JSON.parse(lsGet('iptv_play_meta') || 'null'); } catch (e) { meta = null; }
    if (meta && meta.url !== url) meta = null;
    var resumeAt = (meta && meta.resume > 0) ? meta.resume : 0;
    var _resumed = false;
    var isEpisode = !!(meta && meta.type === 'episode');

    var titleEl = document.getElementById('player-title');
    var subEl   = document.getElementById('player-subtitle');
    if (titleEl) titleEl.textContent = (meta && meta.name) || title || '';
    if (subEl) {
        subEl.textContent = (isEpisode && meta.season != null && meta.episode != null)
            ? ('S' + meta.season + ' · E' + meta.episode) : '';
        subEl.style.display = subEl.textContent ? '' : 'none';
    }

    /* ── Settings-driven values (read live so Settings changes apply next launch) */
    function getSeekSecs() { var v = parseInt(lsGet('sciensta_seek_secs'), 10); return v > 0 ? v : 10; }
    function getOsdMs()    { var v = parseInt(lsGet('sciensta_osd_secs'), 10); return (v > 0 ? v : 4) * 1000; }
    function getRemoteMap() {
        var d = { ok: 'playpause', up: 'next_episode', down: 'prev_episode', left: 'seek_back', right: 'seek_fwd',
                  scroll: 'show_bar', red: 'quality', green: 'subtitles', yellow: 'favorite', blue: 'info' };
        try { return Object.assign(d, JSON.parse(lsGet('sciensta_remote_map_v1') || '{}')); } catch (e) { return d; }
    }

    (function updateSeekLabels() {
        var s = getSeekSecs();
        var a = document.getElementById('ctrl-rewind-secs'), b = document.getElementById('ctrl-forward-secs');
        if (a) a.textContent = s; if (b) b.textContent = s;
    }());

    /* ── Start playback ──────────────────────────────────────────────────── */
    var playArg = (meta && meta.urls && meta.urls.length) ? meta.urls : url;
    if ((url || (meta && meta.urls && meta.urls.length)) && window.player && typeof player.play === 'function') {
        player.play(playArg);
    } else {
        var msg = document.getElementById('player-msg');
        if (msg) { msg.textContent = 'Nothing to play.'; msg.style.display = 'flex'; }
    }

    /* ── Resume position + save progress (Continue Watching) ─────────────── */
    function seekToResume() {
        if (_resumed || resumeAt <= 0) return;
        if (!isFinite(video.duration) || video.duration <= 0) return;
        if (resumeAt < video.duration - 5) {
            try { video.currentTime = resumeAt; } catch (e) {}
        }
        _resumed = true;
    }
    video.addEventListener('loadedmetadata', seekToResume);
    video.addEventListener('canplay', seekToResume);

    var _lastSave = 0;
    function saveProgress(finished) {
        if (!meta || !meta.key) return;
        var dur = video.duration, pos = video.currentTime;
        if (!isFinite(dur) || dur <= 0) return;
        try {
            var all = JSON.parse(localStorage.getItem('vod_progress') || '{}');
            if (finished || pos / dur > 0.95) {
                delete all[meta.key];
            } else if (pos > 30) {
                all[meta.key] = {
                    key: meta.key, type: meta.type, id: meta.id, ext: meta.ext,
                    name: meta.name, icon: meta.icon,
                    series_id: meta.series_id, season: meta.season, episode: meta.episode,
                    pos: pos, dur: dur, ts: Date.now()
                };
            }
            localStorage.setItem('vod_progress', JSON.stringify(all));
        } catch (e) {}
    }
    video.addEventListener('timeupdate', function () {
        var now = Date.now();
        if (now - _lastSave > 5000) { _lastSave = now; saveProgress(false); }
    });
    video.addEventListener('ended', function () {
        saveProgress(true);
        if (isEpisode) goToSiblingEpisode(1); // auto-advance to next episode, YouTube/Netflix-style
    });
    window.addEventListener('pagehide', function () { saveProgress(false); });

    /* ── OSD show / auto-hide ────────────────────────────────────────────── */
    var osdTimer = null;
    function showOsd() {
        if (!osd) return;
        osd.classList.remove('osd-hidden');
        clearTimeout(osdTimer);
        osdTimer = setTimeout(hideOsd, getOsdMs());
    }
    function hideOsd() { if (osd && !subsOpen) osd.classList.add('osd-hidden'); }
    function osdVisible() { return osd && !osd.classList.contains('osd-hidden'); }

    /* ── Seek + visible "±Ns" flash (YouTube-style) ───────────────────────── */
    var flashEl = document.getElementById('osd-seek-flash');
    var flashTimer = null;
    function flashSeek(deltaSecs) {
        if (!flashEl) return;
        flashEl.textContent = (deltaSecs > 0 ? '+' : '') + deltaSecs + 's';
        flashEl.classList.add('show');
        clearTimeout(flashTimer);
        flashTimer = setTimeout(function () { flashEl.classList.remove('show'); }, 600);
    }
    function seek(delta) {
        if (!isFinite(video.duration)) return;
        video.currentTime = Math.max(0, Math.min(video.duration, video.currentTime + delta));
        flashSeek(delta);
    }

    function togglePlay() {
        if (video.paused) video.play().catch(function () {}); else video.pause();
    }

    function replay() { try { video.currentTime = 0; } catch (e) {} video.play().catch(function () {}); showOsd(); }

    function goBack() {
        try { player.destroyHls(); } catch (e) {}
        try { video.pause(); } catch (e) {}
        var backPage = null;
        try {
            var m2 = JSON.parse(localStorage.getItem('iptv_play_meta') || 'null');
            backPage = m2 && m2.back_page;
        } catch (e) {}
        if (backPage) { window.location.href = backPage; return; }
        if (window.history.length > 1) window.history.back();
        else window.location.href = '../index.html';
    }

    /* ── Icon state ──────────────────────────────────────────────────────── */
    function updatePlayIcon() {
        var btn = document.getElementById('ctrl-play');
        if (!btn) return;
        var pl = btn.querySelector('.icon-play'), pa = btn.querySelector('.icon-pause');
        if (pl && pa) { pl.style.display = video.paused ? '' : 'none'; pa.style.display = video.paused ? 'none' : ''; }
    }

    /* ── Scrubber ────────────────────────────────────────────────────────── */
    function fmt(t) {
        if (!isFinite(t) || t < 0) t = 0;
        var s = Math.floor(t % 60), m = Math.floor(t / 60) % 60, h = Math.floor(t / 3600);
        var mm = (h && m < 10 ? '0' : '') + m, ss = (s < 10 ? '0' : '') + s;
        return (h ? h + ':' : '') + mm + ':' + ss;
    }
    var fill = document.getElementById('osd-seek-fill');
    var buf  = document.getElementById('osd-seek-buf');
    var thumb = document.getElementById('osd-seek-thumb');
    var track = document.getElementById('osd-seek-track');
    var curEl = document.getElementById('osd-time-cur');
    var durEl = document.getElementById('osd-time-dur');

    function updateProgress() {
        var d = video.duration;
        if (!isFinite(d) || d <= 0) return;
        var pct = (video.currentTime / d) * 100;
        if (fill)  fill.style.width = pct + '%';
        if (thumb) thumb.style.left = pct + '%';
        if (curEl) curEl.textContent = fmt(video.currentTime);
        if (durEl) durEl.textContent = fmt(d);
        if (buf && video.buffered && video.buffered.length) {
            buf.style.width = ((video.buffered.end(video.buffered.length - 1) / d) * 100) + '%';
        }
    }
    video.addEventListener('timeupdate', updateProgress);
    video.addEventListener('durationchange', updateProgress);
    video.addEventListener('play',  function () { updatePlayIcon(); showOsd(); });
    video.addEventListener('pause', function () { updatePlayIcon(); showOsd(); });
    video.addEventListener('ended', function () { showOsd(); osd && osd.classList.remove('osd-hidden'); });

    /* Scrubber is pointer-draggable — big YouTube-style hit target, per the brief */
    (function enableScrubDrag() {
        if (!track) return;
        var dragging = false;
        function pctFromEvent(e) {
            var r = track.getBoundingClientRect();
            var x = (e.touches ? e.touches[0].clientX : e.clientX) - r.left;
            var pct = Math.max(0, Math.min(1, x / r.width));
            return (document.documentElement.getAttribute('dir') === 'rtl') ? (1 - pct) : pct;
        }
        function apply(e) {
            if (!isFinite(video.duration)) return;
            var pct = pctFromEvent(e);
            video.currentTime = pct * video.duration;
            if (fill) fill.style.width = (pct * 100) + '%';
            if (thumb) thumb.style.left = (pct * 100) + '%';
            if (curEl) curEl.textContent = fmt(pct * video.duration);
        }
        track.addEventListener('mousedown', function (e) { dragging = true; showOsd(); apply(e); });
        window.addEventListener('mousemove', function (e) { if (dragging) apply(e); });
        window.addEventListener('mouseup', function () { dragging = false; });
        track.addEventListener('touchstart', function (e) { dragging = true; showOsd(); apply(e); });
        window.addEventListener('touchmove', function (e) { if (dragging) apply(e); });
        window.addEventListener('touchend', function () { dragging = false; });
    }());

    /* ── Click support (touch / pointer) for every visible control ───────── */
    ['ctrl-prev-ep', 'ctrl-rewind', 'ctrl-play', 'ctrl-forward', 'ctrl-next-ep',
     'ctrl-episodes', 'ctrl-subs', 'ctrl-quality', 'player-replay-btn', 'player-back-btn']
        .forEach(function (id) {
            var el = document.getElementById(id);
            if (!el) return;
            el.addEventListener('click', function () {
                showOsd();
                if (id === 'ctrl-prev-ep') goToSiblingEpisode(-1);
                else if (id === 'ctrl-rewind') seek(-getSeekSecs());
                else if (id === 'ctrl-play') togglePlay();
                else if (id === 'ctrl-forward') seek(getSeekSecs());
                else if (id === 'ctrl-next-ep') goToSiblingEpisode(1);
                else if (id === 'ctrl-episodes') openEpisodes();
                else if (id === 'ctrl-subs') openSubs();
                else if (id === 'ctrl-quality') openQuality();
                else if (id === 'player-replay-btn') replay();
                else if (id === 'player-back-btn') goBack();
            });
        });

    /* Prev/Next episode buttons only make sense for episodes */
    if (!isEpisode) {
        ['ctrl-prev-ep', 'ctrl-next-ep', 'ctrl-episodes'].forEach(function (id) {
            var el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });
    }

    /* ── Episode siblings (next/prev/list) — fetched once, lazily ─────────── */
    var _seasonEpisodes = null; // episodes of meta.season, sorted
    var _epIndex = -1;
    function ensureSeasonEpisodes(cb) {
        if (!isEpisode || !meta.series_id) { cb(null); return; }
        if (_seasonEpisodes) { cb(_seasonEpisodes); return; }
        if (typeof IPTVCore === 'undefined') { cb(null); return; }
        var cfg = IPTVCore.resolveConfig();
        if (!cfg) { cb(null); return; }
        IPTVCore.fetchJSON(IPTVCore.apiUrl(cfg, 'action=get_series_info&series_id=' + encodeURIComponent(meta.series_id)))
            .then(function (data) {
                var eps = data && data.episodes && data.episodes[meta.season];
                if (!eps) { cb(null); return; }
                _seasonEpisodes = eps.slice().sort(function (a, b) { return (a.episode_num || 0) - (b.episode_num || 0); });
                for (var i = 0; i < _seasonEpisodes.length; i++) {
                    if (String(_seasonEpisodes[i].id) === String(meta.id)) { _epIndex = i; break; }
                }
                cb(_seasonEpisodes);
            }).catch(function () { cb(null); });
    }
    function playEpisode(ep) {
        var cfg = IPTVCore.resolveConfig();
        var ext = ep.container_extension || (ep.info && ep.info.container_extension) || 'mp4';
        var epUrl = IPTVCore.episodeUrl(cfg, ep.id, ext);
        try {
            localStorage.setItem('iptv_play_url', epUrl);
            localStorage.setItem('iptv_play_title', meta.name ? meta.name.split(' · ')[0] : '');
            localStorage.setItem('iptv_play_meta', JSON.stringify({
                url: epUrl, key: 'e:' + ep.id, type: 'episode', id: ep.id, ext: ext,
                name: (meta.name ? meta.name.split(' · ')[0] + ' · ' : '') + (ep.title || ('Episode ' + ep.episode_num)),
                icon: meta.icon || '', series_id: meta.series_id, season: meta.season, episode: ep.episode_num,
                resume: 0, back_page: meta.back_page
            }));
        } catch (e) {}
        window.location.href = 'player.html?url=' + encodeURIComponent(epUrl) + '&title=' + encodeURIComponent(meta.name || '');
    }
    function goToSiblingEpisode(dir) {
        ensureSeasonEpisodes(function (eps) {
            if (!eps || _epIndex < 0) return;
            var next = eps[_epIndex + dir];
            if (next) playEpisode(next);
        });
    }
    function openEpisodes() {
        ensureSeasonEpisodes(function (eps) {
            if (!eps) return;
            openFlyout('episodes', 'Episodes', eps.map(function (ep, i) {
                return { label: 'E' + (ep.episode_num != null ? ep.episode_num : i + 1) + '  ' + (ep.title || ''), current: i === _epIndex, _ep: ep };
            }), function (item) { playEpisode(item._ep); });
        });
    }

    /* ── Quality picker ──────────────────────────────────────────────────── */
    function openQuality() {
        if (!window.player || !player.listQualities) return;
        var levels = player.listQualities();
        if (!levels.length) return;

        if (levels[0].manual) {
            var current = player.getQuality ? player.getQuality() : -1;
            openFlyout('quality', 'Quality', levels.map(function (lv) {
                return { label: lv.label, current: lv.id === current, _id: lv.id };
            }), function (item) { player.setQuality(item._id); });
            return;
        }

        // Native engine: no per-rendition switching, but be honest about what's
        // playing and offer a real, explicit opt-in to manual quality instead
        // of a button that silently does nothing.
        var info = levels[0];
        var items = [{ label: info.label, current: true, info: true }];
        if (info.canSwitch) {
            items.push({ label: 'Enable manual quality (may reduce stability)', sep: true, _switch: true });
        }
        openFlyout('quality', 'Quality', items, function (item) {
            if (item._switch && player.forceHlsEngine) {
                player.forceHlsEngine();
                setTimeout(openQuality, 700); // re-open with the real level list once HLS attaches
            }
        });
    }

    /* ── Favorites (mirrors the key scheme used by series.html/movies.html) ── */
    function toggleFavoriteFromMeta() {
        if (!meta) return;
        var isSeriesFav = isEpisode;
        var key = (isSeriesFav ? 'series:' : 'movie:') + (isSeriesFav ? meta.series_id : meta.id);
        try {
            var w = JSON.parse(localStorage.getItem('vod_watchlist') || '[]');
            var idx = -1;
            for (var i = 0; i < w.length; i++) if (w[i].key === key) { idx = i; break; }
            if (idx >= 0) w.splice(idx, 1);
            else {
                var entry = { key: key, __type: isSeriesFav ? 'series' : 'movie', name: meta.name || '', ts: Date.now() };
                if (isSeriesFav) { entry.series_id = meta.series_id; entry.cover = meta.icon; }
                else { entry.stream_id = meta.id; entry.stream_icon = meta.icon; }
                w.unshift(entry);
            }
            localStorage.setItem('vod_watchlist', JSON.stringify(w));
        } catch (e) {}
    }

    /* ── Generic flyout list — shared by Subtitles / Episodes / Quality ──── */
    var subsMenu = document.getElementById('subs-menu');
    var subsList = document.getElementById('subs-menu-list');
    var subsTitle = document.getElementById('subs-menu-title');
    var subsOpen = false, subsIdx = 0, subsOptions = [];
    var flyoutMode = 'subtitles';
    var flyoutOnPick = null;
    var activeSubLabel = 'off', activeSubSize = 'md';
    var SUBS_PREF_KEY = 'vod_subs_pref';

    var flyoutHideTimer = null;
    function flyoutAutoHideReset() {
        clearTimeout(flyoutHideTimer);
        flyoutHideTimer = setTimeout(closeFlyout, getOsdMs());
    }
    function openFlyout(mode, titleText, items, onPick) {
        flyoutMode = mode; flyoutOnPick = onPick;
        if (subsTitle) subsTitle.textContent = titleText;
        subsList.innerHTML = '';
        subsOptions = items;
        subsOptions.forEach(function (opt, i) {
            var b = document.createElement('button');
            b.className = 'subs-opt' + (opt.current ? ' current' : '') + (opt.sep ? ' subs-sep' : '') + (opt.info ? ' subs-info' : '');
            b.textContent = opt.label;
            b.addEventListener('click', function () { subsIdx = i; pickFlyout(); });
            subsList.appendChild(b);
        });
        subsIdx = 0;
        for (var i = 0; i < subsOptions.length; i++) if (subsOptions[i].current) { subsIdx = i; break; }
        if (osd) osd.classList.remove('osd-hidden');
        subsMenu.hidden = false; subsOpen = true; paintSubs();
        clearTimeout(osdTimer);
        flyoutAutoHideReset();
    }
    function pickFlyout() {
        var opt = subsOptions[subsIdx];
        closeFlyout();
        if (opt && flyoutOnPick) flyoutOnPick(opt);
    }
    function closeFlyout() {
        clearTimeout(flyoutHideTimer);
        subsMenu.hidden = true; subsOpen = false; showOsd();
    }
    function paintSubs() {
        var opts = subsList.querySelectorAll('.subs-opt');
        for (var i = 0; i < opts.length; i++) opts[i].classList.toggle('tv-focus-visible', i === subsIdx);
        if (opts[subsIdx]) opts[subsIdx].scrollIntoView({ block: 'nearest' });
        flyoutAutoHideReset();
    }

    function buildSubsOptions() {
        var tracks = (window.player && player.listSubtitles) ? player.listSubtitles() : [];
        var out = [{ kind: 'track', label: 'Off', track: 'off', current: activeSubLabel === 'off' }];
        tracks.forEach(function (t) { out.push({ kind: 'track', label: t.label, track: t, current: t.label.toLowerCase() === activeSubLabel }); });
        activeSubSize = (window.player && player.getSubSize) ? player.getSubSize() : 'md';
        out.push({ kind: 'size', label: 'Text: Normal', size: 'md', sep: true, current: activeSubSize === 'md' });
        out.push({ kind: 'size', label: 'Text: Large',  size: 'lg', current: activeSubSize === 'lg' });
        out.push({ kind: 'size', label: 'Text: Larger', size: 'xl', current: activeSubSize === 'xl' });
        return out;
    }
    function openSubs() {
        openFlyout('subtitles', 'Subtitles', buildSubsOptions(), function (opt) {
            if (opt.kind === 'size') {
                if (window.player && player.applySubSize) player.applySubSize(opt.size);
                activeSubSize = opt.size;
            } else {
                if (window.player && player.setSubtitle) player.setSubtitle(opt.track);
                activeSubLabel = (opt.label || 'off').toLowerCase();
                try { localStorage.setItem(SUBS_PREF_KEY, activeSubLabel); } catch (e) {}
            }
        });
    }

    /* ── Remote action dispatcher (Settings → Remote) ─────────────────────── */
    function runAction(action) {
        switch (action) {
            case 'playpause':     togglePlay(); showOsd(); break;
            case 'next_episode':  goToSiblingEpisode(1); break;
            case 'prev_episode':  goToSiblingEpisode(-1); break;
            case 'seek_fwd':      seek(getSeekSecs()); showOsd(); break;
            case 'seek_back':     seek(-getSeekSecs()); showOsd(); break;
            case 'show_bar':      showOsd(); break;
            case 'quality':       openQuality(); break;
            case 'subtitles':     openSubs(); break;
            case 'favorite':      toggleFavoriteFromMeta(); showOsd(); break;
            case 'info':          showOsd(); break;
            case 'none': default: break;
        }
    }

    /* ── D-pad + remote ─────────────────────────────────────────────────── */
    window.addEventListener('keydown', function (e) {
        var kc = e.keyCode || e.which;

        if (subsOpen) {
            e.preventDefault();
            if (kc === KEY.UP)        { if (subsIdx > 0) { subsIdx--; paintSubs(); } }
            else if (kc === KEY.DOWN) { if (subsIdx < subsOptions.length - 1) { subsIdx++; paintSubs(); } }
            else if (kc === KEY.ENTER){ pickFlyout(); }
            else                      { closeFlyout(); }
            return;
        }

        if (kc === KEY.BACK || kc === KEY.ESC) { e.preventDefault(); goBack(); return; }

        // Dedicated hardware media keys always keep their literal meaning
        if (kc === KEY.PLAY || kc === KEY.PAUSE || kc === KEY.PLAYPAUSE) { e.preventDefault(); togglePlay(); showOsd(); return; }
        if (kc === KEY.FF) { e.preventDefault(); seek(getSeekSecs());  showOsd(); return; }
        if (kc === KEY.RW) { e.preventDefault(); seek(-getSeekSecs()); showOsd(); return; }
        if (kc === KEY.STOP) { e.preventDefault(); goBack(); return; }

        var map = getRemoteMap();
        // CH+/CH- for episode navigation (configurable via remote map)
        if (kc === 427) { e.preventDefault(); runAction(map.ch_up || 'next_episode'); return; }
        if (kc === 428) { e.preventDefault(); runAction(map.ch_down || 'prev_episode'); return; }
        var isMapped = [KEY.LEFT, KEY.RIGHT, KEY.UP, KEY.DOWN, KEY.ENTER, KEY.RED, KEY.GREEN, KEY.YELLOW, KEY.BLUE].indexOf(kc) !== -1;
        if (!isMapped) return;
        e.preventDefault();

        // First press while hidden wakes the OSD, then second press does action
        if (!osdVisible()) { showOsd(); return; }

        if (kc === KEY.ENTER)       runAction(map.ok);
        else if (kc === KEY.UP)    runAction(map.up);
        else if (kc === KEY.DOWN)  runAction(map.down);
        else if (kc === KEY.LEFT)  runAction(map.left);
        else if (kc === KEY.RIGHT) runAction(map.right);
        else if (kc === KEY.RED)    runAction(map.red);
        else if (kc === KEY.GREEN)  runAction(map.green);
        else if (kc === KEY.YELLOW) runAction(map.yellow);
        else if (kc === KEY.BLUE)   runAction(map.blue);
    }, true);

    /* Scroll wheel (LG Magic Remote wheel / mouse wheel) — mapped action,
       'show_bar' by default. */
    window.addEventListener('wheel', function () {
        runAction(getRemoteMap().scroll);
    }, { passive: true });

    /* ── Init ────────────────────────────────────────────────────────────── */
    updatePlayIcon();
    showOsd();

    if (meta && meta.subs && meta.subs.length && window.player && player.addExternalSubs) {
        player.addExternalSubs(meta.subs);
    }
    try { activeSubLabel = localStorage.getItem(SUBS_PREF_KEY) || 'off'; } catch (e) {}
    if (activeSubLabel && activeSubLabel !== 'off') {
        setTimeout(function () {
            var opts = buildSubsOptions();
            for (var i = 0; i < opts.length; i++) {
                if (opts[i].kind === 'track' && opts[i].label.toLowerCase() === activeSubLabel) {
                    if (window.player && player.setSubtitle) player.setSubtitle(opts[i].track);
                    break;
                }
            }
        }, 2500);
    }
    if (isEpisode) ensureSeasonEpisodes(function () {}); // warm the cache for prev/next
}());
