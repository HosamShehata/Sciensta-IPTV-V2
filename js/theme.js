/*
 * Sciensta IPTV — Theme Engine
 * -----------------------------------------------------------------------
 * Single source of truth for the app's live theme. Every page includes
 * this script (right after base.css, before its own CSS/JS) so the
 * user's saved theme applies instantly on every screen, not just Settings.
 *
 * A theme = { hue, sat, light, opacityList, opacityCard, opacityHeader }
 *   hue          0-360   accent color (red/blue/green/gold/purple/... or custom)
 *   sat          0-100   accent saturation %
 *   light        0-100   accent lightness % (the "dark <-> light" slider)
 *   opacityList  0-1     sidebar / list panel glass opacity
 *   opacityCard  0-1     tile / card / row glass opacity
 *   opacityHeader 0-1    header bar glass opacity
 *
 * These map 1:1 onto the CSS custom properties defined in assets/base.css:
 *   --accent-h / --accent-s / --accent-l / --opacity-list / --opacity-card / --opacity-header
 */
(function (global) {
    'use strict';

    var STORAGE_KEY = 'sciensta_theme_v1';

    var DEFAULT_THEME = {
        hue: 355,           // red — the app's default accent
        sat: 96,
        light: 46,
        opacityList: 0.62,
        opacityCard: 0.55,
        opacityHeader: 0.5
    };

    // Curated presets shown as swatches in Settings → Themes. The user can
    // still fine-tune hue/lightness with sliders after picking one of these.
    var PRESETS = [
        { name: 'red',    hue: 355, sat: 96 },
        { name: 'blue',   hue: 210, sat: 90 },
        { name: 'green',  hue: 142, sat: 65 },
        { name: 'gold',   hue: 40,  sat: 92 },
        { name: 'purple', hue: 272, sat: 70 },
        { name: 'teal',   hue: 182, sat: 75 }
    ];

    function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }

    function load() {
        try {
            var raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return Object.assign({}, DEFAULT_THEME);
            var parsed = JSON.parse(raw);
            return Object.assign({}, DEFAULT_THEME, parsed);
        } catch (e) {
            return Object.assign({}, DEFAULT_THEME);
        }
    }

    function save(theme) {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(theme)); } catch (e) {}
    }

    function apply(theme) {
        var root = document.documentElement.style;
        root.setProperty('--accent-h', clamp(theme.hue, 0, 360));
        root.setProperty('--accent-s', clamp(theme.sat, 0, 100) + '%');
        root.setProperty('--accent-l', clamp(theme.light, 0, 100) + '%');
        root.setProperty('--opacity-list',   clamp(theme.opacityList, 0.1, 1));
        root.setProperty('--opacity-card',   clamp(theme.opacityCard, 0.1, 1));
        root.setProperty('--opacity-header', clamp(theme.opacityHeader, 0.1, 1));
    }

    var current = load();
    apply(current);

    /* Defense in depth for the "stuck focus" bug: the LG Magic Remote's
       pointer mode dispatches real click+focus events. Every screen in this
       app draws its own D-pad cursor via the .tv-focus-visible class, so if a
       button/tile/card is ever left holding real browser focus, nothing
       would naturally clear it again — it would stay visually highlighted
       forever, independent of where the virtual cursor moves. Real focus
       should only ever land on genuine text inputs. */
    document.addEventListener('focus', function (e) {
        var el = e.target;
        if (!el || el === document.body) return;
        var tag = el.tagName;
        var isTextInput = tag === 'INPUT' || tag === 'TEXTAREA' || el.isContentEditable;
        if (!isTextInput) { try { el.blur(); } catch (err) {} }
    }, true);
    /* Periodically clean up any orphaned tv-focus-visible classes that might
       get left behind when elements are removed from the DOM during re-renders. */
    setInterval(function () {
        document.querySelectorAll('.tv-focus-visible').forEach(function (el) {
            if (!el.offsetParent && el.offsetParent !== null) {
                // only remove if truly invisible
            } else if (!document.contains(el)) {
                el.classList.remove('tv-focus-visible');
            }
        });
        // Also ensure at most one tv-focus-visible exists per zone
        var visible = document.querySelectorAll('.tv-focus-visible');
        if (visible.length > 3) {
            // Too many focus rings - clean all and let the zone handler repaint
            visible.forEach(function (el) { el.classList.remove('tv-focus-visible'); });
        }
    }, 2000);

    global.SciTheme = {
        PRESETS: PRESETS,
        get: function () { return Object.assign({}, current); },
        set: function (patch) {
            current = Object.assign({}, current, patch);
            apply(current);
            save(current);
            document.dispatchEvent(new CustomEvent('sci-theme-changed', { detail: current }));
        },
        reset: function () {
            current = Object.assign({}, DEFAULT_THEME);
            apply(current);
            save(current);
            document.dispatchEvent(new CustomEvent('sci-theme-changed', { detail: current }));
        }
    };

    /* ── Interaction guard: hide focus rings until user presses a key ──── */
    (function () {
        // Inject a high-specificity style that suppresses all .tv-focus-visible
        // rendering immediately (before any page JS can paint rings).
        var _guardStyle = document.createElement('style');
        _guardStyle.textContent = '.tv-focus-visible{box-shadow:none!important;border-color:transparent!important;background:transparent!important;transform:none!important;text-shadow:none!important}';
        document.head.appendChild(_guardStyle);
        // On the very first keydown (D-pad / remote) or click, remove the guard
        // so focus rings become visible again.
        function enableFocus() {
            try { _guardStyle.parentNode.removeChild(_guardStyle); } catch (e) {}
        }
        document.addEventListener('keydown', enableFocus, { once: true });
        document.addEventListener('click',     enableFocus, { once: true });
    }());

})(window);
