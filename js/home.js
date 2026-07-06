// ── Home screen ─────────────────────────────────────────────────────────────
//
// Focus zones (D-pad), top to bottom:
//   header   -> lang toggle button
//   hero     -> continue-watching CTA (only present if there's real progress)
//   menu     -> the 7 main items, left/right
//   footer   -> the speed-test toggle
//
// UP/DOWN moves between zones. LEFT/RIGHT moves within the menu row.

(function () {
    'use strict';

    var MENU_IDS = [
        'menu-livetv', 'menu-series', 'menu-movies', 'menu-continue',
        'menu-favorites', 'menu-search', 'menu-settings'
    ];

    var zoneOrder = ['lang-toggle', 'hero', 'menu', 'wifi-speed'];
    var zoneIndex = 2;  // starts on 'menu'
    var menuIndex = 0;  // index into MENU_IDS, only relevant when zone === 'menu'
    var heroIndex = 0;  // index into heroEntries, only relevant when zone === 'hero'

    function el(id) { return document.getElementById(id); }

    /* ── Focus painting ─────────────────────────────────────────────────── */
    function clearAllFocus() {
        var all = MENU_IDS.concat(['lang-toggle', 'wifi-speed']);
        all.forEach(function (id) {
            var node = el(id);
            if (node) node.classList.remove('tv-focus-visible');
        });
        document.querySelectorAll('.hero-card').forEach(function (c) { c.classList.remove('active'); });
    }

    function paintFocus() {
        clearAllFocus();
        var zone = zoneOrder[zoneIndex];
        if (zone === 'menu') {
            var node = el(MENU_IDS[menuIndex]);
            if (node) node.classList.add('tv-focus-visible');
        } else if (zone === 'hero') {
            paintHeroFocus();
        } else {
            var node2 = el(zone);
            if (node2) node2.classList.add('tv-focus-visible');
        }
    }

    /* ── Navigation ──────────────────────────────────────────────────────── */
    function goToPage(id) {
        var node = el(id);
        var href = node && node.getAttribute('data-page');
        if (href) window.location.href = href;
    }

    function activateCurrent() {
        var zone = zoneOrder[zoneIndex];
        if (zone === 'menu') { goToPage(MENU_IDS[menuIndex]); return; }
        if (zone === 'lang-toggle') { toggleLang(); return; }
        if (zone === 'hero') { activateHeroCard(); return; }
        if (zone === 'wifi-speed') { toggleSpeedTest(); return; }
    }

    function moveVertical(dir) {
        var next = zoneIndex + dir;
        if (next < 0 || next >= zoneOrder.length) return;
        zoneIndex = next;
        paintFocus();
    }

    function moveHorizontal(dir) {
        var zone = zoneOrder[zoneIndex];
        if (zone === 'menu') {
            var next = menuIndex + dir;
            if (next < 0 || next >= MENU_IDS.length) return;
            menuIndex = next;
            paintFocus();
        } else if (zone === 'hero') {
            var nextH = heroIndex + dir;
            if (nextH < 0 || nextH >= heroEntries.length) return;
            heroIndex = nextH;
            paintFocus();
        }
    }

    /* RTL-aware: DOM order stays logical (reading order); only the visual flex
       direction flips via `dir` on <html>. So in RTL, the physical LEFT key
       should step to the next DOM item (visually to its right becomes "next"
       reading-order-wise) — we flip the raw keycodes accordingly. */
    function isRtl() { return document.documentElement.getAttribute('dir') === 'rtl'; }

    function handleKey(e) {
        var kc = e.keyCode || e.which;

        if (exitModalOpen) {
            e.preventDefault();
            if (kc === 461 || kc === 27) { closeExitConfirm(); return; }
            if (kc === 37 || kc === 39) { exitFocus = exitFocus === 0 ? 1 : 0; paintExitFocus(); return; }
            if (kc === 13) { (exitFocus === 1 ? confirmExit : closeExitConfirm)(); return; }
            return;
        }

        if (kc === 461 || kc === 27) { // Back / Esc — home is the root: offer to exit
            e.preventDefault();
            openExitConfirm();
            return;
        }
        if (kc === 13) { e.preventDefault(); activateCurrent(); return; }
        if (kc === 38) { e.preventDefault(); moveVertical(-1); return; }
        if (kc === 40) { e.preventDefault(); moveVertical(1); return; }
        if (kc === 37) { e.preventDefault(); moveHorizontal(isRtl() ? 1 : -1); return; }
        if (kc === 39) { e.preventDefault(); moveHorizontal(isRtl() ? -1 : 1); return; }
    }

    /* ── Clock + date ────────────────────────────────────────────────────── */
    function numberingFor(lang) { return lang === 'ar' ? 'ar-EG-u-nu-arab' : 'en-US'; }

    function updateClock() {
        var lang = window.SciLang ? window.SciLang.get() : 'ar';
        var now = new Date();
        var clockEl = el('home-clock');
        if (clockEl) {
            clockEl.textContent = now.toLocaleTimeString(numberingFor(lang), { hour: '2-digit', minute: '2-digit' });
        }
        var dateEl = el('home-date');
        if (dateEl) {
            dateEl.textContent = now.toLocaleDateString(numberingFor(lang), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
        }
    }

    /* ── Language toggle ─────────────────────────────────────────────────── */
    function toggleLang() {
        if (!window.SciLang) return;
        window.SciLang.toggle();
    }

    function refreshLangLabel() {
        var label = el('lang-toggle-label');
        if (label && window.SciLang) label.textContent = window.SciLang.t('switch_lang_label');
    }

    /* ── Continue watching hero (swipeable carousel) ───────────────────────
       Always renders at least the placeholder card, so the layout never
       looks unfinished — real cards replace it the moment there's data. */
    function loadProgress() {
        try { return JSON.parse(localStorage.getItem('vod_progress')) || {}; } catch (e) { return {}; }
    }

    var heroEntries = [];  // [] means "show the placeholder"
    var heroTrack = null, heroDots = null;

    function buildHeroCard(entry, isPlaceholder) {
        var card = document.createElement('div');
        card.className = 'hero-card' + (isPlaceholder ? ' placeholder' : '');

        if (!isPlaceholder) {
            var bg = document.createElement('div');
            bg.className = 'hero-card-bg';
            if (entry.icon) bg.style.backgroundImage = "url('" + entry.icon + "')";
            card.appendChild(bg);
        }
        var fade = document.createElement('div');
        fade.className = 'hero-card-fade';
        card.appendChild(fade);

        var content = document.createElement('div');
        content.className = 'hero-card-content';

        if (isPlaceholder) {
            var logo = document.createElement('div');
            logo.className = 'app-logo hero-placeholder-logo';
            logo.innerHTML = '<span class="app-logo-main">Sciensta</span><span class="app-logo-sub">IPTV</span>';
            content.appendChild(logo);
            var title = document.createElement('div');
            title.className = 'hero-title';
            title.setAttribute('data-i18n', 'nothing_to_continue');
            title.textContent = (window.SciLang ? SciLang.t('nothing_to_continue') : '');
            content.appendChild(title);
        } else {
            var eyebrow = document.createElement('div');
            eyebrow.className = 'hero-eyebrow';
            eyebrow.setAttribute('data-i18n', 'continue_watching_banner');
            eyebrow.textContent = window.SciLang ? SciLang.t('continue_watching_banner') : '';
            content.appendChild(eyebrow);

            var title2 = document.createElement('div');
            title2.className = 'hero-title';
            title2.textContent = entry.name || '';
            content.appendChild(title2);

            var cta = document.createElement('button');
            cta.className = 'hero-cta'; cta.tabIndex = -1;
            cta.innerHTML = '<span class="hero-cta-icon">▶</span><span>' + (window.SciLang ? SciLang.t('continue_now') : '') + '</span>';
            cta.addEventListener('click', function () { resumeEntry(entry); });
            content.appendChild(cta);
        }
        card.appendChild(content);
        return card;
    }

    function paintHero() {
        var all = loadProgress();
        var list = [];
        Object.keys(all).forEach(function (k) {
            var e = all[k];
            if (!e || !e.dur || e.pos < 30 || e.pos / e.dur > 0.95) return;
            list.push(e);
        });
        list.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
        heroEntries = list.slice(0, 10);

        heroTrack = el('hero-track');
        heroDots = el('hero-dots');
        heroTrack.innerHTML = '';
        heroDots.innerHTML = '';

        if (!heroEntries.length) {
            heroTrack.appendChild(buildHeroCard(null, true));
            return;
        }
        heroEntries.forEach(function (entry) {
            heroTrack.appendChild(buildHeroCard(entry, false));
            var dot = document.createElement('div');
            dot.className = 'hero-dot';
            heroDots.appendChild(dot);
        });
    }

    function paintHeroFocus() {
        var cards = heroTrack ? heroTrack.querySelectorAll('.hero-card') : [];
        if (!cards.length) return;
        heroIndex = Math.max(0, Math.min(cards.length - 1, heroIndex));
        cards[heroIndex].classList.add('active');
        cards[heroIndex].scrollIntoView({ block: 'nearest', inline: 'nearest' });
        var dots = heroDots ? heroDots.querySelectorAll('.hero-dot') : [];
        dots.forEach(function (d, i) { d.classList.toggle('active', i === heroIndex); });
    }

    function activateHeroCard() {
        if (!heroEntries.length) return; // placeholder — nothing to do
        resumeEntry(heroEntries[heroIndex]);
    }

    function resumeEntry(entry) {
        if (!entry || typeof IPTVCore === 'undefined') return;
        var cfg = IPTVCore.resolveConfig();
        if (!cfg) return;
        var isEpisode = entry.type === 'episode';
        var url = isEpisode
            ? IPTVCore.episodeUrl(cfg, entry.id, entry.ext)
            : IPTVCore.movieUrl(cfg, entry.id, entry.ext);
        var key = (isEpisode ? 'e:' : 'm:') + entry.id;
        try {
            localStorage.setItem('iptv_play_url', url);
            localStorage.setItem('iptv_play_title', entry.name || '');
            localStorage.setItem('iptv_play_meta', JSON.stringify({
                url: url, key: key, type: entry.type, id: entry.id, ext: entry.ext,
                name: entry.name || '', icon: entry.icon || '',
                series_id: entry.series_id || '', season: entry.season || '', episode: entry.episode || '',
                resume: entry.pos || 0,
                back_page: isEpisode ? ('pages/series.html?open=' + encodeURIComponent(entry.series_id || '')) : ('pages/movies.html?open=' + encodeURIComponent(entry.id))
            }));
        } catch (e) {}
        window.location.href = 'pages/player.html?url=' + encodeURIComponent(url) +
                               '&title=' + encodeURIComponent(entry.name || '');
    }

    /* ── Speed test (one-shot on launch, toggle to stop/restart) ─────────── */
    function formatMbps(v) {
        var lang = window.SciLang ? window.SciLang.get() : 'ar';
        return v.toLocaleString(numberingFor(lang), { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' Mbps';
    }

    function runSpeedTest() {
        if (typeof SciSpeedTest === 'undefined') return;
        var btn = el('wifi-speed'), val = el('wifi-value');
        btn.classList.add('testing');
        val.textContent = '…';
        SciSpeedTest.start({
            onUpdate: function (mbps) { val.textContent = formatMbps(mbps); },
            onDone: function (finalMbps) {
                btn.classList.remove('testing');
                var display = finalMbps != null ? formatMbps(finalMbps) : '--';
                val.textContent = display;
                try {
                    sessionStorage.setItem('sciensta_speedtest_done', '1');
                    sessionStorage.setItem('sciensta_speedtest_last', display);
                } catch (e) {}
            }
        });
    }

    function toggleSpeedTest() {
        if (typeof SciSpeedTest === 'undefined') return;
        if (SciSpeedTest.isRunning()) {
            SciSpeedTest.stop();
            el('wifi-speed').classList.remove('testing');
        } else {
            runSpeedTest();
        }
    }

    /* ── Exit confirmation (see handleKey's BACK case) ─────────────────────
       LG's guidance: webOS.platformBack() only reliably shows a native exit
       popup on webOS TV 6.0+; on 5.0 and below it just opens the Home
       launcher without truly closing the app. A custom confirm + a plain
       window.close() works consistently across versions instead. */
    var exitModalOpen = false;
    var _appReady = false;
    var exitFocus = 0; // 0 = cancel, 1 = exit
    function paintExitFocus() {
        el('exit-cancel-btn').classList.toggle('tv-focus-visible', exitFocus === 0);
        el('exit-confirm-btn').classList.toggle('tv-focus-visible', exitFocus === 1);
    }
    function openExitConfirm() {
        if (!_appReady) return; // ignore early back events on webOS startup
        exitModalOpen = true;
        exitFocus = 0; // land on Cancel by default
        el('exit-modal').hidden = false;
        paintExitFocus();
    }
    function closeExitConfirm() {
        exitModalOpen = false;
        el('exit-modal').hidden = true;
    }
    function confirmExit() {
        exitModalOpen = false;
        el('exit-modal').hidden = true;
        try { window.close(); } catch (e) {}
        setTimeout(function () {
            if (typeof webOS !== 'undefined' && webOS.platformBack) webOS.platformBack();
        }, 150);
    }
    el('exit-cancel-btn').addEventListener('click', closeExitConfirm);
    el('exit-confirm-btn').addEventListener('click', confirmExit);


    window.addEventListener('load', function () {
        // Mark app as ready after a short delay to filter out webOS startup back events
        setTimeout(function () { _appReady = true; }, 1500);
        paintHero();
        zoneIndex = zoneOrder.indexOf('menu');
        menuIndex = 0;
        heroIndex = 0;

        MENU_IDS.forEach(function (id, i) {
            var node = el(id);
            if (node) node.addEventListener('click', function () { zoneIndex = zoneOrder.indexOf('menu'); menuIndex = i; goToPage(id); });
        });
        el('lang-toggle').addEventListener('click', toggleLang);
        el('wifi-speed').addEventListener('click', toggleSpeedTest);

        document.addEventListener('sci-lang-changed', function () {
            refreshLangLabel(); updateClock();
            paintHero(); paintFocus();
        });
        refreshLangLabel();

        window.addEventListener('keydown', handleKey, { capture: true });
        window.addEventListener('wheel', function (e) {
            if (exitModalOpen) return;
            var zone = zoneOrder[zoneIndex];
            if (zone === 'menu' || zone === 'hero') moveHorizontal(e.deltaY > 0 ? 1 : -1);
            else moveVertical(e.deltaY > 0 ? 1 : -1);
        }, { passive: true });

        paintFocus();
        updateClock();
        setInterval(updateClock, 30000);

        // Runs once per app LAUNCH (sessionStorage persists across internal
        // page navigations but resets when the app process actually restarts),
        // not on every return to Home — otherwise it'd re-run every single
        // time someone backs out of Live TV/Series/etc, competing with
        // playback bandwidth exactly as we were told never to let it do.
        var alreadyTested = false;
        try { alreadyTested = sessionStorage.getItem('sciensta_speedtest_done') === '1'; } catch (e) {}
        if (alreadyTested) {
            var lastVal = null;
            try { lastVal = sessionStorage.getItem('sciensta_speedtest_last'); } catch (e) {}
            el('wifi-value').textContent = lastVal || '--';
        } else {
            runSpeedTest();
        }

        if (typeof webOSSystem !== 'undefined' && typeof webOSSystem.notifyAppLoaded === 'function') {
            webOSSystem.notifyAppLoaded();
        }
    });
})();
