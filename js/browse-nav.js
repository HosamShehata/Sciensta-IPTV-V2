/* browse-nav.js — shared D-pad + scroll-wheel navigation for pages built as
 * a vertical stack of card sections (.vod-grid), each a horizontal row.
 *
 * This exists because Continue Watching / Favorites / Search were originally
 * click-only: fine with the Magic Remote's pointer, but the physical D-pad
 * and scroll wheel — the primary input on many LG remotes — did nothing.
 *
 * Usage: BrowseNav.attach(function () { return [...sections in order...]; })
 * where each section is { el: <container>, empty: <bool, optional> }.
 * Re-run attach's `refresh()` after re-rendering content.
 */
(function (global) {
    'use strict';

    function attach(getSections) {
        var secIdx = 0, cardIdx = 0;

        function sections() {
            return (getSections() || []).filter(function (s) {
                return s.el && s.el.querySelectorAll('.vod-card').length > 0;
            });
        }
        function cardsOf(sec) { return Array.prototype.slice.call(sec.el.querySelectorAll('.vod-card')); }

        function clearAll() {
            document.querySelectorAll('.vod-card.tv-focus-visible').forEach(function (c) { c.classList.remove('tv-focus-visible'); });
        }
        function paint() {
            clearAll();
            var secs = sections();
            if (!secs.length) return;
            secIdx = Math.max(0, Math.min(secs.length - 1, secIdx));
            var cards = cardsOf(secs[secIdx]);
            if (!cards.length) return;
            cardIdx = Math.max(0, Math.min(cards.length - 1, cardIdx));
            cards[cardIdx].classList.add('tv-focus-visible');
            cards[cardIdx].scrollIntoView({ block: 'center', inline: 'nearest' });
        }
        function activate() {
            var secs = sections();
            if (!secs.length) return;
            var cards = cardsOf(secs[secIdx]);
            if (cards[cardIdx]) cards[cardIdx].click();
        }

        function isRtl() { return document.documentElement.getAttribute('dir') === 'rtl'; }

        function moveDown() { secIdx++; cardIdx = 0; paint(); }
        function moveUp()   { if (secIdx > 0) { secIdx--; cardIdx = 0; paint(); } }
        function moveRight() { var cards = cardsOf(sections()[secIdx] || { el: document.createElement('div') }); if (cardIdx < cards.length - 1) { cardIdx++; paint(); } }
        function moveLeft()  { if (cardIdx > 0) { cardIdx--; paint(); } }

        window.addEventListener('keydown', function (e) {
            var kc = e.keyCode || e.which;
            var active = document.activeElement;
            if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) return; // let search boxes type normally
            if ([37, 38, 39, 40].indexOf(kc) === -1) return;
            e.preventDefault();
            if (kc === 40) moveDown();
            else if (kc === 38) moveUp();
            else if (kc === 39) (isRtl() ? moveLeft : moveRight)();
            else if (kc === 37) (isRtl() ? moveRight : moveLeft)();
        });
        window.addEventListener('keydown', function (e) {
            var kc = e.keyCode || e.which;
            var active = document.activeElement;
            if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) return;
            if (kc === 13) { e.preventDefault(); activate(); }
        });
        // Scroll wheel (LG Magic Remote wheel) — moves focus down/up a section,
        // since that's the natural mapping for a vertically-stacked page.
        window.addEventListener('wheel', function (e) {
            if (e.deltaY > 0) moveDown(); else if (e.deltaY < 0) moveUp();
        }, { passive: true });

        return {
            refresh: function () { secIdx = 0; cardIdx = 0; paint(); },
            paint: paint
        };
    }

    global.BrowseNav = { attach: attach };
})(window);
