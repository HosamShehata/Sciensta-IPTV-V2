/* browse-search.js — Advanced Search: searches Live TV + Series + Movies
 * together and buckets results into three sections. Reuses the exact same
 * cache keys as vod-common.js / app.js so results usually load instantly
 * from cache instead of re-fetching from the server. */
(function () {
    'use strict';

    var cfg = (typeof IPTVCore !== 'undefined') ? IPTVCore.resolveConfig() : null;
    function base() { return IPTVCore.base(cfg); }
    function apiUrl(p) { return IPTVCore.apiUrl(cfg, p); }

    var MIN_CHARS = 2, LIMIT_PER_SECTION = 24;
    var channelsIndex = null, seriesIndex = null, moviesIndex = null;

    function loadChannelsIndex() {
        if (channelsIndex) return Promise.resolve(channelsIndex);
        try {
            var raw = JSON.parse(localStorage.getItem('iptv_ch_v2') || 'null');
            if (raw && raw.data && raw.data.length) { channelsIndex = raw.data; return Promise.resolve(channelsIndex); }
        } catch (e) {}
        if (!cfg) return Promise.resolve([]);
        return IPTVCore.fetchJSON(apiUrl('action=get_live_streams')).then(function (d) {
            channelsIndex = Array.isArray(d) ? d : [];
            return channelsIndex;
        }).catch(function () { return []; });
    }
    function loadSeriesIndex() {
        if (seriesIndex) return Promise.resolve(seriesIndex);
        if (!cfg) return Promise.resolve([]);
        return IPTVCore.fetchCached('vod_all_series_' + base(), apiUrl('action=get_series')).then(function (d) {
            seriesIndex = Array.isArray(d) ? d : []; return seriesIndex;
        }).catch(function () { return []; });
    }
    function loadMoviesIndex() {
        if (moviesIndex) return Promise.resolve(moviesIndex);
        if (!cfg) return Promise.resolve([]);
        return IPTVCore.fetchCached('vod_all_movie_' + base(), apiUrl('action=get_vod_streams')).then(function (d) {
            moviesIndex = Array.isArray(d) ? d : []; return moviesIndex;
        }).catch(function () { return []; });
    }
    // Warm all three in the background so the first keystroke feels instant.
    loadChannelsIndex(); loadSeriesIndex(); loadMoviesIndex();

    function makeCard(item, iconKey, onClick) {
        var card = document.createElement('div');
        card.className = 'vod-card';
        var poster = document.createElement('div');
        poster.className = 'vod-card-poster';
        var icon = item[iconKey] || '';
        if (icon) {
            var img = document.createElement('img');
            img.src = icon; img.alt = ''; img.loading = 'lazy';
            img.onerror = function () { poster.classList.add('no-img'); poster.setAttribute('data-letter', (item.name || '?').charAt(0)); if (img.parentNode) img.parentNode.removeChild(img); };
            poster.appendChild(img);
        } else {
            poster.classList.add('no-img');
            poster.setAttribute('data-letter', (item.name || '?').charAt(0));
        }
        card.appendChild(poster);
        var label = document.createElement('div');
        label.className = 'vod-card-label';
        label.textContent = item.name || '';
        card.appendChild(label);
        card.tabIndex = -1;
        card.addEventListener('click', onClick);
        return card;
    }

    function filterByName(list, q) {
        var lc = q.toLowerCase(), out = [];
        for (var i = 0; i < list.length && out.length < LIMIT_PER_SECTION; i++) {
            if ((list[i].name || '').toLowerCase().indexOf(lc) !== -1) out.push(list[i]);
        }
        return out;
    }

    var elLive = document.getElementById('search-live'), elSeries = document.getElementById('search-series'), elMovies = document.getElementById('search-movies');
    var elHint = document.getElementById('search-hint');

    function runSearch(q) {
        elLive.innerHTML = ''; elSeries.innerHTML = ''; elMovies.innerHTML = '';
        if (q.length < MIN_CHARS) { elHint.hidden = false; elHint.textContent = 'Type at least ' + MIN_CHARS + ' characters to search.'; return; }
        elHint.hidden = false; elHint.textContent = 'Searching…';

        Promise.all([loadChannelsIndex(), loadSeriesIndex(), loadMoviesIndex()]).then(function (res) {
            var channels = filterByName(res[0], q), series = filterByName(res[1], q), movies = filterByName(res[2], q);
            var total = channels.length + series.length + movies.length;
            elHint.hidden = total > 0;
            if (!total) { elHint.textContent = 'No results for "' + q + '".'; return; }

            channels.forEach(function (ch) { elLive.appendChild(makeCard(ch, 'stream_icon', function () { window.location.href = 'livetv.html'; })); });
            series.forEach(function (s) { elSeries.appendChild(makeCard(s, 'cover', function () { window.location.href = 'series.html?open=' + encodeURIComponent(s.series_id); })); });
            movies.forEach(function (m) { elMovies.appendChild(makeCard(m, 'stream_icon', function () { window.location.href = 'movies.html?open=' + encodeURIComponent(m.stream_id); })); });
            if (nav) nav.refresh();
        });
    }

    var input = document.getElementById('search-input');
    var debounce = null;
    input.addEventListener('input', function () {
        clearTimeout(debounce);
        debounce = setTimeout(function () { runSearch(input.value.trim()); }, 300);
    });
    setTimeout(function () { input.focus(); }, 30);

    var nav = null;
    function getSections() { return [{ el: elLive }, { el: elSeries }, { el: elMovies }]; }
    if (window.BrowseNav) {
        nav = BrowseNav.attach(getSections);
    }
    // Hand off between the text input and the result grid: DOWN from the
    // input moves into results; the grid navigator already ignores arrow
    // keys while an <input> is focused, so this only needs the DOWN case.
    input.addEventListener('keydown', function (e) {
        var kc = e.keyCode || e.which;
        if (kc === 40) { e.preventDefault(); input.blur(); if (nav) nav.refresh(); }
    });
    window.addEventListener('keydown', function (e) {
        var kc = e.keyCode || e.which;
        if (kc === 38 && document.activeElement !== input) {
            var firstRowFocused = document.querySelector('.vod-grid .vod-card.tv-focus-visible');
            var live = getSections()[0].el.contains(firstRowFocused || document.createElement('div'));
            if (live || !firstRowFocused) { setTimeout(function () { input.focus(); }, 0); }
        }
    });

    document.getElementById('browse-back').addEventListener('click', function () {
        window.location.href = document.referrer || '../index.html';
    });
    window.addEventListener('keydown', function (e) {
        var kc = e.keyCode || e.which;
        if (kc === 461 || kc === 27) {
            if (document.activeElement === input && input.value) { input.value = ''; runSearch(''); return; }
            window.location.href = document.referrer || '../index.html';
        }
    });

    /* ── Clock + count ──────────────────────────────────────────────────── */
    function updateClock() {
        var el = document.getElementById('browse-clock');
        if (!el) return;
        var lang = window.SciLang ? window.SciLang.get() : 'ar';
        var num = lang === 'ar' ? 'ar-EG-u-nu-arab' : 'en-US';
        el.textContent = new Date().toLocaleTimeString(num, { hour: '2-digit', minute: '2-digit' });
    }
    updateClock();
    setInterval(updateClock, 30000);
}());
