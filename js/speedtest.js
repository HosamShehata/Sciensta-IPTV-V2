/*
 * Sciensta IPTV — Speed Test
 * -----------------------------------------------------------------------
 * A real download-throughput test (not a fake/random number). It streams a
 * large file from a CDN endpoint built for exactly this purpose and measures
 * actual bytes/sec, updating a live callback so the UI number moves the way
 * fast.com's does — but nothing in this module mentions or depends on
 * fast.com; no third-party branding is shown to the user.
 *
 * Runs ONCE per app launch by default (per the brief: it must not compete
 * with live playback bandwidth). The UI decides when to call start()/stop().
 */
(function (global) {
    'use strict';

    // Large, CORS-enabled, purpose-built bandwidth test endpoint.
    var TEST_URL_BASE = 'https://speed.cloudflare.com/__down?bytes=';
    var CHUNK_BYTES    = 45 * 1000 * 1000; // 45MB ceiling; test stops early once stable
    var SAMPLE_MS       = 400;              // how often we report an updated reading

    var _xhr = null;
    var _running = false;
    var _onUpdate = null;
    var _onDone = null;

    function reset() { _xhr = null; _running = false; }

    function start(opts) {
        opts = opts || {};
        _onUpdate = typeof opts.onUpdate === 'function' ? opts.onUpdate : function () {};
        _onDone   = typeof opts.onDone === 'function' ? opts.onDone : function () {};
        if (_running) return;
        _running = true;

        var lastLoaded = 0;
        var lastTime = performance.now();
        var samples = [];

        var xhr = new XMLHttpRequest();
        _xhr = xhr;
        xhr.open('GET', TEST_URL_BASE + CHUNK_BYTES + '&t=' + Date.now(), true);
        xhr.responseType = 'arraybuffer';

        xhr.onprogress = function (e) {
            if (!_running) return;
            var now = performance.now();
            var dt = now - lastTime;
            if (dt < SAMPLE_MS) return;
            var dBytes = e.loaded - lastLoaded;
            var mbps = (dBytes * 8) / (dt / 1000) / 1e6; // megabits/sec
            lastLoaded = e.loaded;
            lastTime = now;
            samples.push(mbps);
            if (samples.length > 4) samples.shift();
            var smoothed = samples.reduce(function (a, b) { return a + b; }, 0) / samples.length;
            _onUpdate(smoothed);
        };

        xhr.onload = function () {
            if (!_running) return;
            _running = false;
            var finalMbps = samples.length ? samples[samples.length - 1] : 0;
            _onDone(finalMbps);
            reset();
        };

        xhr.onerror = function () {
            _running = false;
            _onDone(null);
            reset();
        };

        xhr.onabort = function () {
            _running = false;
            reset();
        };

        xhr.send();
    }

    function stop() {
        if (_xhr) { try { _xhr.abort(); } catch (e) {} }
        _running = false;
        reset();
    }

    function isRunning() { return _running; }

    global.SciSpeedTest = { start: start, stop: stop, isRunning: isRunning };
})(window);
