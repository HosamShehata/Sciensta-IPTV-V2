"use strict";

/* browse-favorites.js — Favorites page: 3 independent tabs.
 * Movies/Series read 'vod_watchlist' (shared with series.html/movies.html).
 * Live channels read 'iptv_favourites' (array of stream_id) cross-referenced
 * against the cached channel list ('iptv_ch_v2') built by Live TV. */
(function () {
  'use strict';

  function loadWatchlist() {
    try {
      return JSON.parse(localStorage.getItem('vod_watchlist')) || [];
    } catch (e) {
      return [];
    }
  }
  function loadChannelFavIds() {
    try {
      return JSON.parse(localStorage.getItem('iptv_favourites')) || [];
    } catch (e) {
      return [];
    }
  }
  function loadChannelCache() {
    try {
      var raw = JSON.parse(localStorage.getItem('iptv_ch_v2') || 'null');
      return raw && raw.data || [];
    } catch (e) {
      return [];
    }
  }
  function makeCard(item, onClick) {
    var card = document.createElement('div');
    card.className = 'vod-card';
    var poster = document.createElement('div');
    poster.className = 'vod-card-poster';
    var icon = item.icon || item.stream_icon || item.cover || '';
    if (icon) {
      var img = document.createElement('img');
      img.src = icon;
      img.alt = '';
      img.loading = 'lazy';
      img.onerror = function () {
        poster.classList.add('no-img');
        poster.setAttribute('data-letter', (item.name || '?').charAt(0));
        if (img.parentNode) img.parentNode.removeChild(img);
      };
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
    card.addEventListener('click', onClick || function () {});
    return card;
  }
  function openVodDetail(entry) {
    var isSeries = entry.__type === 'series';
    var target = isSeries ? 'series.html?open=' : 'movies.html?open=';
    window.location.href = target + encodeURIComponent(isSeries ? entry.series_id : entry.stream_id);
  }
  function render() {
    var wl = loadWatchlist();
    var movies = wl.filter(function (w) {
      return w.__type === 'movie';
    });
    var series = wl.filter(function (w) {
      return w.__type === 'series';
    });
    var mWrap = document.getElementById('fav-movies'),
      mEmpty = document.getElementById('fav-movies-empty');
    if (!movies.length) mEmpty.hidden = false;else movies.forEach(function (e) {
      mWrap.appendChild(makeCard({
        name: e.name,
        icon: e.stream_icon
      }, function () {
        openVodDetail(e);
      }));
    });
    var sWrap = document.getElementById('fav-series'),
      sEmpty = document.getElementById('fav-series-empty');
    if (!series.length) sEmpty.hidden = false;else series.forEach(function (e) {
      sWrap.appendChild(makeCard({
        name: e.name,
        icon: e.cover
      }, function () {
        openVodDetail(e);
      }));
    });
    var favIds = loadChannelFavIds().map(String);
    var allChannels = loadChannelCache();
    var favChannels = allChannels.filter(function (ch) {
      return favIds.indexOf(String(ch.stream_id)) !== -1;
    });
    var lWrap = document.getElementById('fav-live'),
      lEmpty = document.getElementById('fav-live-empty');
    if (!favChannels.length) lEmpty.hidden = false;else favChannels.forEach(function (ch) {
      lWrap.appendChild(makeCard(ch, function () {
        window.location.href = 'livetv.html';
      }));
    });
  }

  /* Tabs */
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.browse-tab'));
  var panelEls = {
    movies: document.getElementById('fav-panel-movies'),
    series: document.getElementById('fav-panel-series'),
    live: document.getElementById('fav-panel-live')
  };
  var tabIdx = 0;
  var zone = 'tabs'; // 'tabs' | 'grid'
  var cardIdx = 0;
  function activateTab(name) {
    tabs.forEach(function (b) {
      b.classList.toggle('active', b.dataset.tab === name);
    });
    Object.keys(panelEls).forEach(function (k) {
      panelEls[k].classList.toggle('active', k === name);
    });
    cardIdx = 0;
  }
  function activePanelCards() {
    var name = tabs[tabIdx].dataset.tab;
    return Array.prototype.slice.call(panelEls[name].querySelectorAll('.vod-card'));
  }
  function clearAllFocus() {
    tabs.forEach(function (b) {
      b.classList.remove('tv-focus-visible');
    });
    document.querySelectorAll('.vod-card.tv-focus-visible').forEach(function (c) {
      c.classList.remove('tv-focus-visible');
    });
  }
  function paint() {
    clearAllFocus();
    if (zone === 'tabs') {
      tabs[tabIdx].classList.add('tv-focus-visible');
      return;
    }
    var cards = activePanelCards();
    if (!cards.length) {
      zone = 'tabs';
      tabs[tabIdx].classList.add('tv-focus-visible');
      return;
    }
    cardIdx = Math.max(0, Math.min(cards.length - 1, cardIdx));
    cards[cardIdx].classList.add('tv-focus-visible');
    cards[cardIdx].scrollIntoView({
      block: 'center',
      inline: 'nearest'
    });
  }
  tabs.forEach(function (b, i) {
    b.addEventListener('click', function () {
      tabIdx = i;
      zone = 'tabs';
      activateTab(b.dataset.tab);
      paint();
    });
  });
  document.getElementById('browse-back').addEventListener('click', function () {
    window.location.href = document.referrer || '../index.html';
  });
  function isRtl() {
    return document.documentElement.getAttribute('dir') === 'rtl';
  }
  window.addEventListener('keydown', function (e) {
    var kc = e.keyCode || e.which;
    if (kc === 461 || kc === 27) {
      window.location.href = document.referrer || '../index.html';
      return;
    }
    if ([37, 38, 39, 40, 13].indexOf(kc) === -1) return;
    e.preventDefault();
    if (zone === 'tabs') {
      var rtl = isRtl();
      if (kc === 39) {
        tabIdx = rtl ? Math.max(0, tabIdx - 1) : Math.min(tabs.length - 1, tabIdx + 1);
        activateTab(tabs[tabIdx].dataset.tab);
        paint();
      } else if (kc === 37) {
        tabIdx = rtl ? Math.min(tabs.length - 1, tabIdx + 1) : Math.max(0, tabIdx - 1);
        activateTab(tabs[tabIdx].dataset.tab);
        paint();
      } else if (kc === 40) {
        zone = 'grid';
        cardIdx = 0;
        paint();
      } else if (kc === 13) {
        tabs[tabIdx].click();
      }
      return;
    }

    // zone === 'grid'
    var cards = activePanelCards();
    var rtl2 = isRtl();
    if (kc === 38) {
      zone = 'tabs';
      paint();
    } else if (kc === 40) {/* single row — nothing below */} else if (kc === 39) {
      var d = rtl2 ? -1 : 1;
      if (cardIdx + d >= 0 && cardIdx + d < cards.length) {
        cardIdx += d;
        paint();
      }
    } else if (kc === 37) {
      var d2 = rtl2 ? 1 : -1;
      if (cardIdx + d2 >= 0 && cardIdx + d2 < cards.length) {
        cardIdx += d2;
        paint();
      }
    } else if (kc === 13) {
      if (cards[cardIdx]) cards[cardIdx].click();
    }
  });
  window.addEventListener('wheel', function (e) {
    if (e.deltaY > 0 && zone === 'tabs') {
      zone = 'grid';
      cardIdx = 0;
      paint();
    } else if (e.deltaY < 0 && zone === 'grid') {
      zone = 'tabs';
      paint();
    }
  }, {
    passive: true
  });

  /* ── Clock ─────────────────────────────────────────────────────────── */
  function updateClock() {
    var el = document.getElementById('browse-clock');
    if (!el) return;
    var lang = window.SciLang ? window.SciLang.get() : 'ar';
    var num = lang === 'ar' ? 'ar-EG-u-nu-arab' : 'en-US';
    el.textContent = new Date().toLocaleTimeString(num, {
      hour: '2-digit',
      minute: '2-digit'
    });
  }
  updateClock();
  setInterval(updateClock, 30000);
  render();
  paint();
})();