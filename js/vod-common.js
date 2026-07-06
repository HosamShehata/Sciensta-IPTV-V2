/* vod-common.js — shared engine for the Series and Movies pages (WebOS)
   ─────────────────────────────────────────────────────────────────────
   This used to be one file (vod.js) that toggled between "movie" and
   "series" inside a single page. Per the redesign, Series and Movies are
   now two fully independent pages; this file holds everything they share
   (rails, cards, detail overlay, playback, local search, favorites,
   continue-watching) and is driven by a single fixed `window.SCI_VOD_TYPE`
   ('movie' | 'series') that the thin series.js / movies.js entry files set
   before this script runs.

   - Horizontal category rails, lazy-loaded as they scroll into view
   - Sidebar: Search · All · Favorites · Continue Watching · categories
   - Local search scoped to this type only (the cross-type "Advanced
     Search" reachable from the home screen is a separate page)
   - Season picker as a dropdown (not tabs) above the episode list
   ES5-friendly (Babel target Chrome 38); no flex `gap` / `inset`.            */
(function () {
    'use strict';

    var TYPE = window.SCI_VOD_TYPE === 'series' ? 'series' : 'movie';
    var L = window.SciLang;
    function t(key) { return L ? L.t(key) : key; }

    /* ── Config + helpers (shared via iptv-core.js) ──────────────────── */
    var cfg = IPTVCore.resolveConfig();

    function base()                  { return IPTVCore.base(cfg); }
    function apiUrl(params)          { return IPTVCore.apiUrl(cfg, params); }
    function buildMovieUrl(id, ext)  { return IPTVCore.movieUrl(cfg, id, ext); }
    function buildEpisodeUrl(id, ext){ return IPTVCore.episodeUrl(cfg, id, ext); }
    function cacheGet(key)           { return IPTVCore.cacheGet(key); }
    function cacheSet(key, data)     { return IPTVCore.cacheSet(key, data); }
    function fetchJSON(url)          { return IPTVCore.fetchJSON(url); }
    function fetchCached(key, url)   { return IPTVCore.fetchCached(key, url); }

    function escHtml(s) {
        return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    /* ── Resume / Continue Watching (shared storage across movies+series) ── */
    var PROGRESS_KEY = 'vod_progress';
    function loadProgress() {
        try { return JSON.parse(localStorage.getItem(PROGRESS_KEY)) || {}; } catch (e) { return {}; }
    }
    function continueWatchingThisType() {
        var p = loadProgress(), out = [];
        for (var k in p) {
            if (!Object.prototype.hasOwnProperty.call(p, k)) continue;
            var e = p[k];
            if (!e || !e.dur || e.pos < 30) continue;
            if (e.pos / e.dur > 0.95) continue;
            var eType = e.type === 'episode' ? 'series' : 'movie';
            if (eType !== TYPE) continue;
            out.push(e);
        }
        out.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
        return out;
    }

    /* ── Favorites (per-type; shared key, filtered by __type) ─────────── */
    var WATCHLIST_KEY = 'vod_watchlist';
    function loadWatchlist() { try { return JSON.parse(localStorage.getItem(WATCHLIST_KEY)) || []; } catch (e) { return []; } }
    function saveWatchlist(w) { try { localStorage.setItem(WATCHLIST_KEY, JSON.stringify(w)); } catch (e) {} }
    function favoritesThisType() { return loadWatchlist().filter(function (e) { return e.__type === TYPE; }); }
    function wlKey(item) {
        return TYPE + ':' + (TYPE === 'series' ? item.series_id : item.stream_id);
    }
    function inWatchlist(item) {
        var k = wlKey(item), w = loadWatchlist();
        for (var i = 0; i < w.length; i++) if (w[i].key === k) return true;
        return false;
    }
    function toggleWatchlist(item) {
        var k = wlKey(item), w = loadWatchlist(), idx = -1;
        for (var i = 0; i < w.length; i++) if (w[i].key === k) { idx = i; break; }
        if (idx >= 0) { w.splice(idx, 1); }
        else {
            var entry = { key: k, __type: TYPE, name: titleOf(item), ts: Date.now() };
            if (TYPE === 'series') { entry.series_id = item.series_id; entry.cover = posterOf(item); }
            else { entry.stream_id = item.stream_id; entry.stream_icon = posterOf(item); }
            w.unshift(entry);
        }
        saveWatchlist(w);
        return idx < 0;
    }

    /* ── State ───────────────────────────────────────────────────────── */
    var hiddenKey = TYPE === 'series' ? 'iptv_hidden_cats_vod_s' : 'iptv_hidden_cats_vod_m';
    var hiddenCats = new (window.Set || Array)();
    (function () {
        try {
            var arr = JSON.parse(localStorage.getItem(hiddenKey) || '[]');
            hiddenCats = new Set(arr.map(String));
        } catch (e) { hiddenCats = new Set(); }
    }());
    var cats = null;              // category list for this type
    var fullCatalog = null;       // full unfiltered catalog (for counter + "All")
    var RAIL_CAP = 20;

    /* ── DOM refs ────────────────────────────────────────────────────── */
    var elRails      = document.getElementById('vod-rails');
    var elStatus     = document.getElementById('vod-status');
    var elStatusTx   = document.getElementById('vod-status-text');
    var elDetail     = document.getElementById('vod-detail');
    var elSearch     = document.getElementById('vod-search-overlay');
    var elSearchIn   = document.getElementById('vod-search-input');
    var elSearchGrid = document.getElementById('vod-search-grid');
    var elHeaderTitle = document.getElementById('vod-header-title');
    var elHeaderCount = document.getElementById('vod-header-count');
    var elHeaderClock = document.getElementById('vod-header-clock');
    var elSidebarCount = document.getElementById('vod-sidebar-count');
    var _savedHeaderTitle = '';

    /* ── Lazy image loader ───────────────────────────────────────────── */
    var imgObserver = ('IntersectionObserver' in window)
        ? new IntersectionObserver(function (entries) {
            entries.forEach(function (en) {
                if (en.isIntersecting) {
                    var img = en.target;
                    if (img.dataset.src) { img.src = img.dataset.src; img.removeAttribute('data-src'); }
                    imgObserver.unobserve(img);
                }
            });
        }, { rootMargin: '300px' })
        : null;

    function lazyImg(img, src) {
        if (!src) return;
        if (imgObserver) { img.dataset.src = src; imgObserver.observe(img); }
        else { img.src = src; }
    }

    /* ── Card factory ────────────────────────────────────────────────── */
    function posterOf(m) { return m.stream_icon || m.cover || m.cover_big || m.icon || m.backdrop_path || ''; }
    function titleOf(m)  { return m.name || m.title || 'Untitled'; }
    function yearOf(m)   { return String(m.year || m.releaseDate || m.releasedate || '').slice(0, 4); }
    function ratingOf(m) { return parseFloat(m.rating || m.rating_5based || 0) || 0; }

    function makeCard(item, kind) {
        var card = document.createElement('div');
        card.className = 'vod-card';
        card.tabIndex = -1;

        var poster = document.createElement('div');
        poster.className = 'vod-card-poster';
        var icon = posterOf(item);
        if (icon) {
            var img = document.createElement('img');
            img.alt = ''; img.decoding = 'async';
            img.onerror = function () { poster.classList.add('no-img'); poster.setAttribute('data-letter', titleOf(item).charAt(0)); if (img.parentNode) img.parentNode.removeChild(img); };
            lazyImg(img, icon);
            poster.appendChild(img);
        } else {
            poster.classList.add('no-img');
            poster.setAttribute('data-letter', titleOf(item).charAt(0));
        }

        if (kind === 'progress' && item.dur) {
            var pb = document.createElement('div'); pb.className = 'vod-card-progress';
            var pf = document.createElement('div'); pf.className = 'vod-card-progress-fill';
            pf.style.width = Math.max(2, Math.min(100, (item.pos / item.dur) * 100)) + '%';
            pb.appendChild(pf); poster.appendChild(pb);
        }
        card.appendChild(poster);

        var label = document.createElement('div');
        label.className = 'vod-card-label';
        label.textContent = titleOf(item);
        card.appendChild(label);

        card.addEventListener('click', function () {
            if (kind === 'progress') resumePlay(item);
            else openDetail(item);
        });
        return card;
    }

    /* ── Rails ───────────────────────────────────────────────────────── */
    var railObserver = ('IntersectionObserver' in window)
        ? new IntersectionObserver(function (entries) {
            entries.forEach(function (en) {
                if (en.isIntersecting) ensureRailLoaded(en.target);
                else                   unloadRail(en.target);
            });
        }, { root: elRails, rootMargin: '900px 0px' })
        : null;

    function unloadRail(rail) {
        if (!rail || rail.dataset.loaded !== '1' || rail.dataset.keep === '1') return;
        var rails = railEls();
        if (rails[railIndex] === rail) return;
        var track = rail.querySelector('.vod-rail-track');
        if (track) {
            if (imgObserver) track.querySelectorAll('img[data-src]').forEach(function (img) { imgObserver.unobserve(img); });
            track.innerHTML = '';
        }
        rail.dataset.loaded = '0';
    }

    function makeRail(titleText, catId) {
        var rail = document.createElement('section');
        rail.className = 'vod-rail';
        rail.dataset.catId = catId == null ? '' : catId;
        rail.dataset.loaded = '0';

        var h = document.createElement('h2');
        h.className = 'vod-rail-title';
        h.textContent = titleText;
        rail.appendChild(h);

        var track = document.createElement('div');
        track.className = 'vod-rail-track';
        rail.appendChild(track);
        return rail;
    }

    function fillRail(rail) {
        if (rail.dataset.loaded !== '0') return;
        rail.dataset.loaded = '1';
        var catId = rail.dataset.catId;
        var track = rail.querySelector('.vod-rail-track');
        var action = TYPE === 'series' ? 'get_series' : 'get_vod_streams';
        var ck = 'vod_content_' + base() + '_' + TYPE + '_' + catId;
        var url = apiUrl('action=' + action + '&category_id=' + encodeURIComponent(catId));

        for (var s = 0; s < 6; s++) { var sk = document.createElement('div'); sk.className = 'vod-card vod-skeleton'; track.appendChild(sk); }

        fetchCached(ck, url).then(function (data) {
            track.innerHTML = '';
            var items = Array.isArray(data) ? data : [];
            if (!items.length) { rail.parentNode && rail.parentNode.removeChild(rail); return; }
            var n = Math.min(items.length, RAIL_CAP);
            var frag = document.createDocumentFragment();
            for (var i = 0; i < n; i++) frag.appendChild(makeCard(items[i], TYPE));
            track.appendChild(frag);
            if (zone === 'rails' && railEls()[railIndex] === rail) paintRailFocus();
        }).catch(function () {
            rail.parentNode && rail.parentNode.removeChild(rail);
        });
    }

    function renderRails() {
        elRails.innerHTML = '';
        railIndex = 0; cardIndex = 0;

        var cw = continueWatchingThisType();
        if (cw.length) {
            var cwRail = makeRail(t('continue_watching'), '');
            cwRail.dataset.loaded = '1'; cwRail.dataset.keep = '1';
            var track = cwRail.querySelector('.vod-rail-track');
            cw.slice(0, 20).forEach(function (e) { track.appendChild(makeCard(e, 'progress')); });
            elRails.appendChild(cwRail);
        }

        var wl = favoritesThisType();
        if (wl.length) {
            var wlRail = makeRail(t('favorites'), '');
            wlRail.dataset.loaded = '1'; wlRail.dataset.keep = '1';
            var wtrack = wlRail.querySelector('.vod-rail-track');
            wl.slice(0, 20).forEach(function (e) { wtrack.appendChild(makeCard(e, TYPE)); });
            elRails.appendChild(wlRail);
        }

        var list = (cats || []).filter(function (c) { return !hiddenCats.has(String(c.category_id)); });
        list.forEach(function (c, i) {
            var rail = makeRail(c.category_name || 'Unnamed', c.category_id);
            elRails.appendChild(rail);
            if (railObserver) {
                railObserver.observe(rail);
                if (i < 2) fillRail(rail);
            } else {
                fillRail(rail);
            }
        });

        if (!list.length && !cw.length && !wl.length) showStatus('Nothing here yet.', false);
        else hideStatus();
        /* Update sidebar count */
        var totalCount = 0;
        for (var ci = 0; ci < list.length; ci++) totalCount += list[ci].count || 0;
        if (elSidebarCount) {
            if (totalCount > 0) {
                elSidebarCount.textContent = totalCount + ' ' + t(TYPE === 'series' ? 'series_singular' : 'movie_singular');
                elSidebarCount.style.display = '';
            } else {
                elSidebarCount.style.display = 'none';
            }
        }
        renderSidebarCats();
        if (_focusRailsAfterRender) {
            _focusRailsAfterRender = false;
            focusZone('rails');
            paintRailFocus();
        }
    }

    /* ── Categories + full-catalog count ───────────────────────────────── */
    function loadCategories() {
        if (cats) { renderRails(); return; }
        showStatus('Loading…', true);
        var action = TYPE === 'series' ? 'get_series_categories' : 'get_vod_categories';
        var ck = (TYPE === 'series' ? 'vod_cats_series_' : 'vod_cats_movie_') + base();
        fetchCached(ck, apiUrl('action=' + action)).then(function (data) {
            cats = Array.isArray(data) ? data : [];
            renderRails();
        }).catch(function () {
            cats = [];
            showStatus('Could not load categories.', false);
        });
    }

    function loadFullCatalogAndCount() {
        var action = TYPE === 'series' ? 'get_series' : 'get_vod_streams';
        var ck = 'vod_all_' + TYPE + '_' + base();
        fetchCached(ck, apiUrl('action=' + action), 6 * 60 * 60 * 1000).then(function (data) {
            fullCatalog = Array.isArray(data) ? data : [];
            if (elHeaderCount) {
                var n = fullCatalog.length;
                elHeaderCount.textContent = n.toLocaleString(L && L.get() === 'ar' ? 'ar-EG-u-nu-arab' : 'en-US') +
                    ' ' + (TYPE === 'series' ? t('series_singular') : t('movie_singular'));
            }
        }).catch(function () { fullCatalog = fullCatalog || []; });
    }

    /* ── Detail overlay ──────────────────────────────────────────────── */
    var detailItem = null, seasonsData = null, activeSeason = null;

    function setText(id, txt) { var el = document.getElementById(id); if (el) el.textContent = txt || ''; }

    function openDetail(item) {
        detailItem = item;
        prevZone = zone;

        var icon = posterOf(item);
        document.getElementById('vod-detail-poster').src = icon || '';
        var bd = document.getElementById('vod-detail-backdrop');
        bd.style.backgroundImage = icon ? 'url("' + icon + '")' : 'none';

        setText('vod-detail-title', titleOf(item));
        setText('vod-detail-plot', item.plot || item.description || '');
        setText('vod-detail-cast', item.cast || '');
        setText('vod-detail-director', item.director || '');
        document.getElementById('vod-detail-cast-row').style.display = item.cast ? '' : 'none';
        document.getElementById('vod-detail-director-row').style.display = item.director ? '' : 'none';

        var meta = [];
        if (yearOf(item))   meta.push('<span class="vod-meta-badge">' + escHtml(yearOf(item)) + '</span>');
        if (ratingOf(item)) meta.push('<span class="vod-meta-badge gold">★ ' + ratingOf(item).toFixed(1) + '</span>');
        if (item.genre)     meta.push('<span class="vod-meta-badge">' + escHtml(item.genre) + '</span>');
        if (item.duration)  meta.push('<span class="vod-meta-badge">' + escHtml(item.duration) + '</span>');
        document.getElementById('vod-detail-meta').innerHTML = meta.join('');

        var seasonsBox = document.getElementById('vod-seasons');
        var playBtn = document.getElementById('vod-play-btn');

        updateListBtn();

        elDetail.hidden = false;
        detailFocus = 0;

        if (TYPE === 'series') {
            playBtn.style.display = 'none';
            seasonsBox.hidden = false;
            loadSeries(item);
        } else {
            playBtn.style.display = '';
            seasonsBox.hidden = true;
            var prog = loadProgress()['m:' + item.stream_id];
            setText('vod-play-label', (prog && prog.pos > 30) ? 'Resume' : 'Play');
            lazyFetchVodInfo(item);
        }
        focusZone('detail');
        paintDetailFocus();
    }

    function updateListBtn() {
        if (!detailItem) return;
        var saved = inWatchlist(detailItem);
        setText('vod-list-label', saved ? 'In Favorites' : 'Favorites');
        var icon = document.getElementById('vod-list-icon');
        if (icon) icon.innerHTML = saved
            ? '<path d="M3.5 9.5L7 13l7.5-8" />'
            : '<path d="M9 3v12M3 9h12" />';
    }

    function closeDetail() {
        elDetail.hidden = true;
        document.getElementById('vod-detail-backdrop').style.backgroundImage = 'none';
        detailItem = null; seasonsData = null;
        focusZone(prevZone === 'search' ? 'search' : 'rails');
        if (zone === 'rails') paintRailFocus(); else paintSearchFocus();
    }

    function extractSubs(info) {
        var raw = info && (info.subtitles || info.subtitle);
        if (!Array.isArray(raw)) return [];
        return raw.map(function (s) {
            if (typeof s === 'string') return { url: s };
            return { url: s.url || s.file || s.src || '', lang: s.lang || s.language || s.name || '' };
        }).filter(function (s) { return s.url; });
    }

    function lazyFetchVodInfo(item) {
        if (item._infoFetched || !item.stream_id) return;
        item._infoFetched = true;
        fetchJSON(apiUrl('action=get_vod_info&vod_id=' + encodeURIComponent(item.stream_id)))
            .then(function (data) {
                var info = data && (data.info || data.movie_data || data);
                if (!info) return;
                item._subs = extractSubs(info);
                item.container_extension = item.container_extension || info.container_extension;
                if (detailItem !== item) return;
                if (info.plot || info.description) setText('vod-detail-plot', info.plot || info.description);
                if (info.cast)     { setText('vod-detail-cast', info.cast); document.getElementById('vod-detail-cast-row').style.display = ''; }
                if (info.director) { setText('vod-detail-director', info.director); document.getElementById('vod-detail-director-row').style.display = ''; }
            }).catch(function () {});
    }

    /* ── Series: seasons (dropdown) + episodes ─────────────────────────── */
    function loadSeries(item) {
        var dropdown = document.getElementById('vod-season-dropdown');
        var current  = document.getElementById('vod-season-current-label');
        var list     = document.getElementById('vod-episode-list');
        var optList  = document.getElementById('vod-season-list');
        optList.innerHTML = '';
        list.innerHTML = '<div class="vod-ep-loading">Loading episodes…</div>';
        seasonsData = null;
        dropdown.classList.remove('open');

        fetchJSON(apiUrl('action=get_series_info&series_id=' + encodeURIComponent(item.series_id)))
            .then(function (data) {
                if (detailItem !== item) return;
                var eps = data && data.episodes;
                if (!eps) { list.innerHTML = '<div class="vod-ep-loading">No episodes found.</div>'; return; }
                seasonsData = eps;
                var seasons = Object.keys(eps).sort(function (a, b) { return (+a) - (+b); });
                optList.innerHTML = '';
                seasons.forEach(function (sn) {
                    var opt = document.createElement('button');
                    opt.className = 'vod-season-option';
                    opt.textContent = 'S' + sn;
                    opt.dataset.season = sn;
                    opt.addEventListener('click', function () { selectSeason(sn); dropdown.classList.remove('open'); paintDetailFocus(); });
                    optList.appendChild(opt);
                });
                if (seasons.length) selectSeason(seasons[0]);
            }).catch(function () {
                list.innerHTML = '<div class="vod-ep-loading">Could not load episodes.</div>';
            });
    }

    function selectSeason(sn) {
        activeSeason = sn;
        var current = document.getElementById('vod-season-current-label');
        if (current) current.textContent = 'S' + sn;
        document.querySelectorAll('#vod-season-list .vod-season-option').forEach(function (o) {
            o.classList.toggle('active', o.dataset.season === String(sn));
        });
        var list = document.getElementById('vod-episode-list');
        list.innerHTML = '';
        var eps = (seasonsData && seasonsData[sn]) || [];
        eps.forEach(function (ep) {
            var ext = ep.container_extension || (ep.info && ep.info.container_extension) || 'mp4';
            var num = ep.episode_num != null ? ep.episode_num : '';
            var prog = loadProgress()['e:' + ep.id];
            var row = document.createElement('button');
            row.className = 'vod-ep-row';
            var progressHtml = (prog && prog.dur) ? ('<span class="vod-ep-progress-text">' +
                Math.round((prog.pos / prog.dur) * 100) + '%</span>') : '';
            row.innerHTML =
                '<span class="vod-ep-num">' + escHtml(num) + '</span>' +
                '<span class="vod-ep-name">' + escHtml(ep.title || ('Episode ' + num)) + '</span>' +
                progressHtml +
                '<span class="vod-ep-play">▶</span>';
            row.addEventListener('click', function () {
                var resume = (prog && prog.pos > 30) ? prog.pos : 0;
                playItem({
                    type: 'episode', id: ep.id, ext: ext,
                    name: (detailItem ? titleOf(detailItem) + ' · ' : '') + (ep.title || ('Episode ' + num)),
                    icon: posterOf(detailItem || {}),
                    series_id: detailItem && detailItem.series_id, season: sn, episode: num,
                    resume: resume
                });
            });
            list.appendChild(row);
        });
        paintDetailFocus();
    }

    /* ── Playback navigation ─────────────────────────────────────────── */
    function playItem(meta) {
        var url = meta.type === 'episode' ? buildEpisodeUrl(meta.id, meta.ext) : buildMovieUrl(meta.id, meta.ext);
        var key = (meta.type === 'episode' ? 'e:' : 'm:') + meta.id;
        var backPage = meta.type === 'episode'
            ? ('series.html?open=' + encodeURIComponent(meta.series_id || ''))
            : ('movies.html?open=' + encodeURIComponent(meta.id));
        try {
            localStorage.setItem('iptv_play_url', url);
            localStorage.setItem('iptv_play_title', meta.name || '');
            localStorage.setItem('iptv_play_meta', JSON.stringify({
                url: url, key: key, type: meta.type, id: meta.id, ext: meta.ext,
                name: meta.name || '', icon: meta.icon || '',
                series_id: meta.series_id || '', season: meta.season || '', episode: meta.episode || '',
                resume: meta.resume || 0, subs: meta.subs || [], back_page: backPage
            }));
        } catch (e) {}
        window.location.href = 'player.html?url=' + encodeURIComponent(url) +
                               '&title=' + encodeURIComponent(meta.name || '');
    }

    function playCurrentMovie() {
        if (!detailItem) return;
        var ext = detailItem.container_extension || 'mp4';
        var prog = loadProgress()['m:' + detailItem.stream_id];
        playItem({
            type: 'movie', id: detailItem.stream_id, ext: ext,
            name: titleOf(detailItem), icon: posterOf(detailItem),
            resume: (prog && prog.pos > 30) ? prog.pos : 0,
            subs: detailItem._subs || []
        });
    }

    function resumePlay(entry) {
        playItem({
            type: entry.type === 'episode' ? 'episode' : 'movie',
            id: entry.id, ext: entry.ext,
            name: entry.name, icon: entry.icon,
            series_id: entry.series_id, season: entry.season, episode: entry.episode,
            resume: entry.pos || 0
        });
    }

    document.getElementById('vod-play-btn').addEventListener('click', playCurrentMovie);
    document.getElementById('vod-list-btn').addEventListener('click', function () {
        if (!detailItem) return;
        toggleWatchlist(detailItem);
        updateListBtn();
    });
    document.getElementById('vod-season-current').addEventListener('click', function () {
        document.getElementById('vod-season-dropdown').classList.toggle('open');
    });

    /* ── Local search — scoped to THIS type only ───────────────────────
       The cross-type "Advanced Search" (channels + series + movies together)
       lives on its own page (pages/search.html), reachable from the home
       screen; this is the quick in-section search. */
    var SEARCH_LIMIT = 40, SEARCH_MIN = 2;
    var searchTimer = null;
    var searchIndex = null;

    function openBrowse(mode) {
        prevZone = zone;
        elSearch.hidden = false;
        elSearchGrid.innerHTML = '';
        var hint = document.getElementById('vod-search-hint');
        var bar = document.getElementById('vod-search-bar');

        /* Hide rails when overlay is open */
        if (elRails) elRails.style.display = 'none';

        /* Set main header — dynamic title per mode */
        _savedHeaderTitle = elHeaderTitle ? elHeaderTitle.textContent : '';
        var headerTitle = TYPE === 'series' ? t('series') : t('movies');
        if (mode === 'search') headerTitle = t('advanced_search');
        else if (mode === 'favorites') headerTitle = t('favorites');
        else if (mode === 'continue') headerTitle = t('continue_watching');
        if (elHeaderTitle) elHeaderTitle.textContent = headerTitle;
        updateBrowseHeaderCount(mode);
        if (elHeaderClock) {
            var lang2 = L ? L.get() : 'ar';
            var num2 = lang2 === 'ar' ? 'ar-EG-u-nu-arab' : 'en-US';
            elHeaderClock.textContent = new Date().toLocaleTimeString(num2, { hour: '2-digit', minute: '2-digit' });
        }

        if (mode === 'search') {
            bar.style.display = '';
            elSearchIn.value = '';
            hint.style.display = ''; hint.textContent = 'Type to search…';
            focusZone('search');
            setTimeout(function () { elSearchIn.focus(); }, 30);
            initSearchIndex();
            return;
        }
        bar.style.display = 'none';
        focusZone('search');
        if (mode === 'all' && !fullCatalog) {
            hint.style.display = ''; hint.textContent = 'Loading…';
            if (TYPE === 'movie') {
                fetchAllMovieCategories(hint, mode);
            } else {
                var action2 = 'get_series';
                var ck2 = 'vod_all_series_' + base();
                fetchCached(ck2, apiUrl('action=' + action2), 6 * 60 * 60 * 1000).then(function (data) {
                    fullCatalog = Array.isArray(data) ? data : [];
                    updateBrowseHeaderCount(mode);
                    renderBrowseItems(mode);
                }).catch(function () {
                    fullCatalog = fullCatalog || [];
                    hint.style.display = ''; hint.textContent = 'Could not load.';
                });
            }
            return;
        }
        renderBrowseItems(mode);
    }
    function updateBrowseHeaderCount(mode) {
        if (!elHeaderCount) return;
        var count = 0;
        if (mode === 'search') count = (fullCatalog || []).length;
        else if (mode === 'all') count = (fullCatalog || []).length;
        else if (mode === 'favorites') count = favoritesThisType().length;
        else count = continueWatchingThisType().length;
        var lang = L ? L.get() : 'ar';
        var num = lang === 'ar' ? 'ar-EG-u-nu-arab' : 'en-US';
        elHeaderCount.textContent = count.toLocaleString ? count.toLocaleString(num) : count + ' ' + (TYPE === 'series' ? t('series_singular') : t('movie_singular'));
    }
    function renderBrowseItems(mode) {
        var hint = document.getElementById('vod-search-hint');
        var items = mode === 'all' ? (fullCatalog || [])
                  : mode === 'favorites' ? favoritesThisType()
                  : continueWatchingThisType();
        var kind = mode === 'continue' ? 'progress' : TYPE;
        if (!items.length) {
            hint.style.display = ''; hint.textContent = t('nothing_to_continue');
            return;
        }
        hint.style.display = 'none';
        var frag = document.createDocumentFragment();
        items.slice(0, 200).forEach(function (m) { frag.appendChild(makeCard(m, kind)); });
        elSearchGrid.appendChild(frag);
        searchFocus = 0;
    }
    function fetchAllMovieCategories(hint, mode) {
        var catList = (cats || []).filter(function (c) { return !hiddenCats.has(String(c.category_id)); });
        if (!catList.length) {
            hint.style.display = ''; hint.textContent = 'Nothing found.';
            return;
        }
        var allItems = [];
        var pending = catList.length;
        var baseUrl = base();
        catList.forEach(function (c) {
            var ck = 'vod_cat_content_' + c.category_id + '_' + baseUrl;
            fetchCached(ck, apiUrl('action=get_vod_streams&category_id=' + encodeURIComponent(c.category_id)))
                .then(function (data) {
                    if (Array.isArray(data)) {
                        Array.prototype.push.apply(allItems, data);
                    }
                    pending--;
                    if (pending <= 0) done();
                }, function () {
                    pending--;
                    if (pending <= 0) done();
                });
        });
        function done() {
            fullCatalog = allItems;
            updateBrowseHeaderCount(mode);
            renderBrowseItems(mode);
        }
    }
    function closeSearch() {
        elSearch.hidden = true;
        elSearchIn.blur();
        /* Restore rails */
        if (elRails) elRails.style.display = '';
        /* Restore header title */
        if (elHeaderTitle && _savedHeaderTitle) elHeaderTitle.textContent = _savedHeaderTitle;
        focusZone('rails');
        paintRailFocus();
    }

    function initSearchIndex() {
        if (searchIndex) return;
        var url = TYPE === 'series' ? apiUrl('action=get_series') : apiUrl('action=get_vod_streams');
        fetchCached('vod_all_' + TYPE + '_' + base(), url).then(function (data) {
            searchIndex = Array.isArray(data) ? data : [];
        }).catch(function () { searchIndex = []; });
    }

    function runSearch() {
        var q = elSearchIn.value.trim();
        var hint = document.getElementById('vod-search-hint');
        if (q.length < SEARCH_MIN) {
            elSearchGrid.innerHTML = '';
            hint.style.display = ''; hint.textContent = 'Type at least ' + SEARCH_MIN + ' characters to search.';
            return;
        }
        if (!searchIndex) { hint.style.display = ''; hint.textContent = 'Preparing search…'; return; }
        var lc = q.toLowerCase();
        var out = [];
        for (var i = 0; i < searchIndex.length && out.length < SEARCH_LIMIT; i++) {
            var m = searchIndex[i];
            if (titleOf(m).toLowerCase().indexOf(lc) === -1) continue;
            out.push(m);
        }
        renderSearchResults(out, q);
    }

    function renderSearchResults(items, q) {
        var hint = document.getElementById('vod-search-hint');
        elSearchGrid.innerHTML = '';
        if (!items || !items.length) {
            hint.style.display = '';
            hint.textContent = 'No results for "' + q + '".';
            return;
        }
        hint.style.display = 'none';
        var frag = document.createDocumentFragment();
        items.forEach(function (m) { frag.appendChild(makeCard(m, TYPE)); });
        elSearchGrid.appendChild(frag);
        searchFocus = 0;
    }

    elSearchIn.addEventListener('input', function () {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(runSearch, 300);
    });

    /* ── Status helpers ──────────────────────────────────────────────── */
    function showStatus(text, spinner) {
        elStatus.style.display = 'flex';
        elStatusTx.textContent = text;
        elStatus.querySelector('.vod-spinner').style.display = spinner ? '' : 'none';
        elRails.style.display = 'none';
    }
    function hideStatus() { elStatus.style.display = 'none'; elRails.style.display = ''; }

    /* ── D-pad navigation ────────────────────────────────────────────── */
    var KEY = { UP: 38, DOWN: 40, LEFT: 37, RIGHT: 39, ENTER: 13, BACK: 461 };
    var zone = 'rails', prevZone = 'rails';
    var sidebarIndex = 1;
    var railIndex = 0, cardIndex = 0;
    var detailFocus = 0;
    var searchFocus = 0;
    var _focusRailsAfterRender = false;

    function focusZone(z) { zone = z; clearRings(); }
    function clearRings() {
        document.querySelectorAll('.tv-focus-visible').forEach(function (el) { el.classList.remove('tv-focus-visible'); });
    }

    function sidebarEl() { return document.getElementById('vod-sidebar'); }
    function navItems()  { return Array.prototype.slice.call(document.querySelectorAll('#vod-sidebar .vod-nav-item')); }
    function sidebarItems() {
        return Array.prototype.slice.call(document.querySelectorAll('#vod-sidebar-search, #vod-nav-top .vod-nav-item, .vod-cat-header, #vod-cat-list .vod-cat-item'));
    }

    function renderSidebarCats() {
        var list = (cats || []).filter(function (c) { return !hiddenCats.has(String(c.category_id)); });
        var wrap = document.getElementById('vod-cat-list');
        if (!wrap) return;
        wrap.innerHTML = '';
        list.forEach(function (c) {
            var b = document.createElement('button');
            b.className = 'vod-cat-item';
            b.dataset.catId = c.category_id;
            b.textContent = c.category_name || 'Unnamed';
            b.addEventListener('click', function () { jumpToCategory(c.category_id); });
            wrap.appendChild(b);
        });
    }

    function jumpToCategory(catId) {
        collapseSidebar();
        /* Close overlay if open, restoring rails visibility */
        if (!elSearch.hidden) {
            elSearch.hidden = true;
            elSearchIn.blur();
            if (elRails) elRails.style.display = '';
            if (elHeaderTitle && _savedHeaderTitle) elHeaderTitle.textContent = _savedHeaderTitle;
        }
        clearRings();
        var rails = railEls(), target = null, idx = 0;
        for (var i = 0; i < rails.length; i++) {
            if (rails[i].dataset.catId === String(catId)) { target = rails[i]; idx = i; break; }
        }
        if (target) { railIndex = idx; cardIndex = 0; ensureRailLoaded(target); }
        if (target) { try { target.scrollIntoView({ block: 'start' }); } catch (e) {} }
    }

    function openSidebar() {
        focusZone('sidebar');
        sidebarIndex = 1;
        paintSidebarFocus();
    }
    // The sidebar now stays visually open by default (matches the reference
    // screenshots) — it no longer shrinks just because focus moved to the
    // rails. Only the explicit collapse button (below) changes its width.
    function collapseSidebar() {}
    function toggleSidebarCollapsed() {
        var collapsed = sidebarEl().classList.toggle('collapsed');
        var content = document.getElementById('vod-content');
        if (content) content.classList.toggle('sidebar-collapsed', collapsed);
    }
    function paintSidebarFocus() {
        clearRings();
        var items = sidebarItems();
        if (!items.length) return;
        sidebarIndex = Math.max(0, Math.min(items.length - 1, sidebarIndex));
        var el = items[sidebarIndex];
        el.classList.add('tv-focus-visible');
        el.scrollIntoView({ block: 'nearest' });
    }
    function activateNav(item) {
        if (!item) return;
        var action = item.dataset.action;
        if (action === 'search') { openBrowse('search'); return; }
        if (action === 'toggle-cats') { toggleCats(); return; }
        if (action === 'all')        openBrowse('all');
        else if (action === 'favorites')  openBrowse('favorites');
        else if (action === 'continue')   openBrowse('continue');
        else if (item.className.indexOf('vod-cat-item') !== -1) { jumpToCategory(item.dataset.catId); return; }
        else { focusZone('rails'); paintRailFocus(); }
    }

    function railEls() { return Array.prototype.slice.call(elRails.querySelectorAll('.vod-rail')); }

    function toggleCats() {
        var header = document.querySelector('.vod-cat-header');
        var list = document.getElementById('vod-cat-list');
        if (!header || !list) return;
        header.classList.toggle('open');
        list.classList.toggle('collapsed');
    }
    function railCards(rail) { return rail ? Array.prototype.slice.call(rail.querySelectorAll('.vod-card:not(.vod-skeleton)')) : []; }
    function paintRailFocus() {
        clearRings();
        var rails = railEls();
        if (!rails.length) { openSidebar(); return; }
        railIndex = Math.max(0, Math.min(rails.length - 1, railIndex));
        ensureRailLoaded(rails[railIndex]);
        var cards = railCards(rails[railIndex]);
        if (!cards.length) return;
        cardIndex = Math.max(0, Math.min(cards.length - 1, cardIndex));
        var card = cards[cardIndex];
        card.classList.add('tv-focus-visible');
        card.scrollIntoView({ block: 'nearest', inline: 'center' });
        rails[railIndex].scrollIntoView({ block: 'nearest' });
    }

    function detailItems() {
        var arr = [];
        var playBtn = document.getElementById('vod-play-btn');
        var listBtn = document.getElementById('vod-list-btn');
        if (playBtn.style.display !== 'none') arr.push(playBtn);
        if (listBtn) arr.push(listBtn);
        var seasonDrop = document.getElementById('vod-season-current');
        if (seasonDrop && seasonDrop.offsetParent !== null) arr.push(seasonDrop);
        if (document.getElementById('vod-season-dropdown').classList.contains('open')) {
            arr = arr.concat(Array.prototype.slice.call(document.querySelectorAll('#vod-season-list .vod-season-option')));
        }
        arr = arr.concat(Array.prototype.slice.call(document.querySelectorAll('#vod-episode-list .vod-ep-row')));
        return arr;
    }
    function paintDetailFocus() {
        clearRings();
        var items = detailItems();
        if (!items.length) return;
        detailFocus = Math.max(0, Math.min(items.length - 1, detailFocus));
        items[detailFocus].classList.add('tv-focus-visible');
        items[detailFocus].scrollIntoView({ block: 'nearest' });
    }

    function searchCards() { return Array.prototype.slice.call(elSearchGrid.querySelectorAll('.vod-card')); }
    function searchCols() {
        var cards = searchCards();
        if (cards.length < 2) return 1;
        var top = Math.round(cards[0].getBoundingClientRect().top), n = 0;
        for (var i = 0; i < cards.length; i++) { if (Math.round(cards[i].getBoundingClientRect().top) !== top) break; n++; }
        return n || 1;
    }
    function paintSearchFocus() {
        clearRings();
        var cards = searchCards();
        if (!cards.length) { if (!elSearchIn.parentElement || elSearchIn.parentElement.style.display !== 'none') elSearchIn.classList.add('tv-focus-visible'); return; }
        searchFocus = Math.max(0, Math.min(cards.length - 1, searchFocus));
        cards[searchFocus].classList.add('tv-focus-visible');
        cards[searchFocus].scrollIntoView({ block: 'nearest' });
    }

    window.addEventListener('keydown', function (e) {
        var kc = e.keyCode || e.which;

        if (document.activeElement === elSearchIn) {
            if (kc === KEY.DOWN) { e.preventDefault(); elSearchIn.blur(); paintSearchFocus(); }
            else if (kc === KEY.BACK) { e.preventDefault(); elSearchIn.blur(); closeSearch(); }
            return;
        }

        e.preventDefault();

        if (!elDetail.hidden) {
            if (kc === KEY.BACK) { closeDetail(); return; }
            var seasonOpen = document.getElementById('vod-season-dropdown').classList.contains('open');
            var di = detailItems();
            if (kc === KEY.DOWN) { detailFocus = Math.min(di.length - 1, detailFocus + 1); paintDetailFocus(); }
            else if (kc === KEY.UP) { if (detailFocus === 0) { closeDetail(); } else { detailFocus--; paintDetailFocus(); } }
            else if (kc === KEY.ENTER) { if (di[detailFocus]) di[detailFocus].click(); }
            return;
        }

        if (!elSearch.hidden) {
            if (kc === KEY.BACK) { closeSearch(); return; }
            var cards = searchCards(), cols = searchCols();
            var barVisible = document.getElementById('vod-search-bar').style.display !== 'none';
            if (kc === KEY.UP) {
                if (barVisible && searchFocus < cols) { elSearchIn.classList.remove('tv-focus-visible'); elSearchIn.focus(); }
                else { searchFocus -= cols; paintSearchFocus(); }
            } else if (kc === KEY.DOWN) { searchFocus = Math.min(cards.length - 1, searchFocus + cols); paintSearchFocus(); }
            else if (kc === KEY.LEFT)  { if (searchFocus % cols !== 0) { searchFocus--; paintSearchFocus(); } }
            else if (kc === KEY.RIGHT) { searchFocus = Math.min(cards.length - 1, searchFocus + 1); paintSearchFocus(); }
            else if (kc === KEY.ENTER) { if (cards[searchFocus]) cards[searchFocus].click(); }
            return;
        }

        if (zone === 'sidebar') {
            if (kc === KEY.BACK)  { window.location.href = '../index.html'; return; }
            var si = sidebarItems();
            if (kc === KEY.UP)        { sidebarIndex = Math.max(0, sidebarIndex - 1); paintSidebarFocus(); }
            else if (kc === KEY.DOWN) { sidebarIndex = Math.min(si.length - 1, sidebarIndex + 1); paintSidebarFocus(); }
            else if (kc === KEY.RIGHT){ focusZone('rails'); paintRailFocus(); }
            else if (kc === KEY.ENTER){
                var it = si[sidebarIndex];
                if (it) activateNav(it);
            }
            return;
        }

        if (zone === 'rails') {
            if (kc === KEY.BACK) { openSidebar(); return; }
            var rails = railEls();
            if (kc === KEY.UP) {
                if (railIndex > 0) { railIndex--; ensureRailLoaded(rails[railIndex]); paintRailFocus(); }
            } else if (kc === KEY.DOWN) {
                if (railIndex < rails.length - 1) { railIndex++; ensureRailLoaded(rails[railIndex]); paintRailFocus(); }
            } else if (kc === KEY.LEFT) {
                if (cardIndex > 0) { cardIndex--; paintRailFocus(); }
                else { openSidebar(); }
            } else if (kc === KEY.RIGHT) { cardIndex++; paintRailFocus(); }
            else if (kc === KEY.ENTER) {
                var cards2 = railCards(rails[railIndex]);
                if (cards2[cardIndex]) cards2[cardIndex].click();
            }
            return;
        }
    });

    function ensureRailLoaded(rail) {
        if (rail && rail.dataset.loaded === '0') fillRail(rail);
    }

    navItems().forEach(function (it) {
        it.addEventListener('click', function () {
            sidebarIndex = navItems().indexOf(it);
            activateNav(it);
        });
    });
    var catHeader = document.querySelector('.vod-cat-header');
    if (catHeader) {
        catHeader.addEventListener('click', function () { toggleCats(); });
    }
    var sidebarSearch = document.getElementById('vod-sidebar-search');
    if (sidebarSearch) {
        sidebarSearch.addEventListener('click', function () {
            openBrowse('search');
        });
    }
    document.getElementById('vod-detail-close').addEventListener('click', closeDetail);
    document.getElementById('vod-search-close').addEventListener('click', closeSearch);

    /* ── Boot ────────────────────────────────────────────────────────── */
    var titleEl = document.getElementById('vod-header-title');
    if (titleEl) titleEl.textContent = TYPE === 'series' ? t('series') : t('movies');

    (function initHeaderClock() {
        var clockEl = document.getElementById('vod-header-clock');
        if (!clockEl) return;
        function tick() {
            var lang = L ? L.get() : 'ar';
            var numbering = lang === 'ar' ? 'ar-EG-u-nu-arab' : 'en-US';
            clockEl.textContent = new Date().toLocaleTimeString(numbering, { hour: '2-digit', minute: '2-digit' });
        }
        tick();
        setInterval(tick, 30000);
    }());

    if (!cfg) { showStatus('No server configured — open Settings first.', false); return; }
    if (cfg.type === 'm3u') { showStatus('This isn’t available for M3U playlists. Switch to an Xtream profile in Settings.', false); return; }
    if (!cfg.server_url) { showStatus('No server configured — open Settings first.', false); return; }

    cardIndex = 0; railIndex = 0;
    zone = 'sidebar';
    _focusRailsAfterRender = false;
    loadCategories();
    loadFullCatalogAndCount();

    /* Deep link: ?open=<id> reopens that exact title's detail overlay.
       Used by the player's "back" button (see back_page in playItem) and by
       Home's continue-watching resume, so leaving playback always lands the
       person back on the same movie/series instead of a blank listing. */
    var openId = (function () {
        var m = /[?&]open=([^&]+)/.exec(window.location.search);
        return m ? decodeURIComponent(m[1]) : null;
    }());
    if (openId) {
        // Show loading state immediately while waiting for catalog
        showStatus('Opening…', true);
        var tryOpen = function () {
            if (!fullCatalog || !fullCatalog.length) return false;
            var match = null;
            for (var i = 0; i < fullCatalog.length; i++) {
                var it = fullCatalog[i];
                var itId = TYPE === 'series' ? it.series_id : it.stream_id;
                if (String(itId) === String(openId)) { match = it; break; }
            }
            if (match) { hideStatus(); openDetail(match); return true; }
            return false;
        };
        var waitForCatalog = setInterval(function () {
            if (tryOpen()) clearInterval(waitForCatalog);
        }, 50);
        setTimeout(function () { clearInterval(waitForCatalog); hideStatus(); }, 8000);
    }

    window.SciVodCommon = { openDetail: openDetail, focusZone: focusZone, paintRailFocus: paintRailFocus };
}());
