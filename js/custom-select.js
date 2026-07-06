/* custom-select.js — replaces the native <select> POPUP (which renders as an
 * unstyled white/black system list on WebOS regardless of CSS — only the
 * closed box is themable, not the open list) with a themed button + flyout
 * list, while keeping the original <select> as the real data model. Existing
 * code that reads `.value` or listens for `change` on the <select> keeps
 * working completely unchanged — this only replaces how it's drawn.
 */
(function (global) {
    'use strict';

    function enhance(select) {
        if (!select || select.dataset.customized) return;
        select.dataset.customized = '1';

        var wrap = document.createElement('div');
        wrap.className = 'csel-wrap';
        select.parentNode.insertBefore(wrap, select);

        // Keep the real <select> in the DOM (so existing JS keeps working)
        // but invisible — the custom UI drives it instead of the browser.
        select.classList.add('csel-native');
        wrap.appendChild(select);

        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'csel-btn';
        btn.tabIndex = -1;
        var label = document.createElement('span');
        label.className = 'csel-btn-label';
        var chev = document.createElement('span');
        chev.className = 'csel-chev'; chev.textContent = '▾';
        btn.appendChild(label); btn.appendChild(chev);
        wrap.appendChild(btn);

        var list = document.createElement('div');
        list.className = 'csel-list';
        wrap.appendChild(list);

        function buildList() {
            list.innerHTML = '';
            Array.prototype.forEach.call(select.options, function (opt, i) {
                var item = document.createElement('button');
                item.type = 'button';
                item.className = 'csel-opt' + (opt.selected ? ' selected' : '');
                item.textContent = opt.textContent;
                item.addEventListener('click', function () {
                    select.selectedIndex = i;
                    syncLabel();
                    closeList();
                    try { select.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
                });
                list.appendChild(item);
            });
        }
        function syncLabel() {
            var opt = select.options[select.selectedIndex];
            label.textContent = opt ? opt.textContent : '';
            Array.prototype.forEach.call(list.children, function (item, i) {
                item.classList.toggle('selected', i === select.selectedIndex);
            });
        }
        function openList() { buildList(); wrap.classList.add('open'); }
        function closeList() { wrap.classList.remove('open'); }
        function toggleList() { wrap.classList.contains('open') ? closeList() : openList(); }

        btn.addEventListener('click', toggleList);
        document.addEventListener('click', function (e) {
            if (!wrap.contains(e.target)) closeList();
        });

        syncLabel();
        // If other code sets select.value programmatically, keep the label synced.
        var mo = new MutationObserver(syncLabel);
        try { mo.observe(select, { attributes: true, childList: true, subtree: true }); } catch (e) {}
        select.addEventListener('change', syncLabel);

        return { refresh: function () { syncLabel(); }, open: openList, close: closeList };
    }

    function enhanceAll(root) {
        (root || document).querySelectorAll('select.settings-select:not(.csel-native)').forEach(enhance);
    }

    global.CustomSelect = { enhance: enhance, enhanceAll: enhanceAll };
})(window);
