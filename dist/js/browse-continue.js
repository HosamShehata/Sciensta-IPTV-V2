"use strict";

(function () {
  'use strict';

  var L = window.SciLang;
  function t(k) {
    return L ? L.t(k) : k;
  }
  function escHtml(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function loadProgress() {
    try {
      return JSON.parse(localStorage.getItem('vod_progress')) || {};
    } catch (e) {
      return {};
    }
  }
  function loadLiveHistory() {
    try {
      return JSON.parse(localStorage.getItem('sciensta_live_history')) || [];
    } catch (e) {
      return [];
    }
  }
  function cfgForUrls() {
    return typeof IPTVCore !== 'undefined' ? IPTVCore.resolveConfig() : null;
  }
  function makeCard(item, opts) {
    opts = opts || {};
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
    if (opts.progressPct != null) {
      var pb = document.createElement('div');
      pb.className = 'vod-card-progress';
      var pf = document.createElement('div');
      pf.className = 'vod-card-progress-fill';
      pf.style.width = Math.max(2, Math.min(100, opts.progressPct)) + '%';
      pb.appendChild(pf);
      poster.appendChild(pb);
    }
    card.appendChild(poster);
    var label = document.createElement('div');
    label.className = 'vod-card-label';
    label.textContent = item.name || '';
    card.appendChild(label);
    card.tabIndex = -1;
    card.addEventListener('click', opts.onClick || function () {});
    return card;
  }
  function resumeVodEntry(entry) {
    var cfg = cfgForUrls();
    if (!cfg || typeof IPTVCore === 'undefined') return;
    var isEpisode = entry.type === 'episode';
    var url = isEpisode ? IPTVCore.episodeUrl(cfg, entry.id, entry.ext) : IPTVCore.movieUrl(cfg, entry.id, entry.ext);
    var backPage = isEpisode ? 'series.html?open=' + encodeURIComponent(entry.series_id || '') : 'movies.html?open=' + encodeURIComponent(entry.id);
    try {
      localStorage.setItem('iptv_play_url', url);
      localStorage.setItem('iptv_play_title', entry.name || '');
      localStorage.setItem('iptv_play_meta', JSON.stringify({
        url: url,
        key: (isEpisode ? 'e:' : 'm:') + entry.id,
        type: entry.type,
        id: entry.id,
        ext: entry.ext,
        name: entry.name || '',
        icon: entry.icon || '',
        series_id: entry.series_id || '',
        season: entry.season || '',
        episode: entry.episode || '',
        resume: entry.pos || 0,
        back_page: backPage
      }));
    } catch (e) {}
    window.location.href = 'player.html?url=' + encodeURIComponent(url) + '&title=' + encodeURIComponent(entry.name || '');
  }
  function render() {
    var all = loadProgress();
    var movies = [],
      series = [];
    Object.keys(all).forEach(function (k) {
      var e = all[k];
      if (!e || !e.dur || e.pos < 30 || e.pos / e.dur > 0.95) return;
      (e.type === 'episode' ? series : movies).push(e);
    });
    movies.sort(function (a, b) {
      return (b.ts || 0) - (a.ts || 0);
    });
    series.sort(function (a, b) {
      return (b.ts || 0) - (a.ts || 0);
    });
    var mWrap = document.getElementById('cw-movies'),
      mEmpty = document.getElementById('cw-movies-empty');
    if (!movies.length) {
      mEmpty.hidden = false;
    } else {
      movies.forEach(function (e) {
        mWrap.appendChild(makeCard(e, {
          progressPct: e.pos / e.dur * 100,
          onClick: function onClick() {
            resumeVodEntry(e);
          }
        }));
      });
    }
    var sWrap = document.getElementById('cw-series'),
      sEmpty = document.getElementById('cw-series-empty');
    if (!series.length) {
      sEmpty.hidden = false;
    } else {
      series.forEach(function (e) {
        sWrap.appendChild(makeCard(e, {
          progressPct: e.pos / e.dur * 100,
          onClick: function onClick() {
            resumeVodEntry(e);
          }
        }));
      });
    }
    var hist = loadLiveHistory();
    var lWrap = document.getElementById('cw-live'),
      lEmpty = document.getElementById('cw-live-empty');
    if (!hist.length) {
      lEmpty.hidden = false;
    } else {
      hist.forEach(function (ch) {
        lWrap.appendChild(makeCard(ch, {
          onClick: function onClick() {
            window.location.href = 'livetv.html';
          }
        }));
      });
    }
  }

  /* Tabs */
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.browse-tab'));
  var panelEls = {
    movies: document.getElementById('cw-panel-movies'),
    series: document.getElementById('cw-panel-series'),
    live: document.getElementById('cw-panel-live')
  };
  var tabIdx = 0;
  var zone = 'tabs';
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
    var cards = activePanelCards();
    var rtl2 = isRtl();
    if (kc === 38) {
      zone = 'tabs';
      paint();
    } else if (kc === 40) {} else if (kc === 39) {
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

  /* Clock */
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