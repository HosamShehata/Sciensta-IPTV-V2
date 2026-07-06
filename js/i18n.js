/*
 * Sciensta IPTV — App UI Language
 * -----------------------------------------------------------------------
 * Controls ONLY the interface language/direction (Arabic RTL <-> English
 * LTR) for menus, labels and buttons. This is intentionally separate from
 * subtitle language (settings/advanced) and from server content (titles,
 * descriptions, posters are shown exactly as the server sends them).
 */
(function (global) {
    'use strict';

    var STORAGE_KEY = 'sciensta_lang_v1';

    var STRINGS = {
        ar: {
            app_name: 'Sciensta IPTV',
            switch_lang_label: 'EN',
            continue_watching_banner: 'أكمل المشاهدة',
            continue_now: 'أكمل الآن',
            watch_now: 'شاهد الآن',
            live_tv: 'البث المباشر',
            series: 'المسلسلات',
            movies: 'الأفلام',
            continue_watching: 'متابعة المشاهدة',
            favorites: 'المفضلة',
            advanced_search: 'البحث المتقدم',
            settings: 'الإعدادات',
            nothing_to_continue: 'مفيش حاجة لسه متبدأش، ابدأ تتفرج وهنكمل معاك من هنا',

            settings_tab_server: 'السيرفر',
            settings_tab_themes: 'الثيمات',
            settings_tab_remote: 'الريموت',
            settings_tab_advanced: 'متقدم',
            settings_tab_parental: 'الرقابة الأبوية',
            settings_tab_about: 'حول التطبيق',

            theme_hint: 'اختار لون أساسي وبعدين اضبطه بالظبط زي ما عاوز. كل شاشة في التطبيق بتتحدث فوراً.',
            theme_presets: 'اللون الأساسي',
            theme_hue: 'درجة اللون',
            theme_light: 'غامق ↔ فاتح',
            theme_opacity_heading: 'الشفافية (كل عنصر لوحده)',
            theme_opacity_list: 'القوائم الجانبية',
            theme_opacity_card: 'الكروت / المربعات',
            theme_opacity_header: 'الهيدر',
            theme_reset: 'استرجاع الوضع الافتراضي',

            remote_hint: 'اختار وظيفة كل زرار في الريموت أثناء التشغيل.',

            adv_language: 'لغة التطبيق',
            adv_app_lang: 'لغة الواجهة',
            adv_sub_lang: 'لغة الترجمة',
            adv_language_note: 'اللغتين منفصلتين تماماً — تغيير واحدة مايأثرش على التانية، وأسماء ووصف المحتوى بتيجي من السيرفر زي ما هي.',
            adv_player: 'البلاير',
            adv_seek_secs: 'مقدار التقديم/الترجيع',
            adv_osd_secs: 'اختفاء شريط البلاير تلقائياً',
            adv_epg: 'دليل القنوات (EPG)',
            adv_categories: 'التصنيفات المخفية',
            adv_cache: 'الذاكرة المؤقتة',

            parental_hint: 'الرقابة الأبوية لسه مش متاحة في النسخة دي — هتضاف في تحديث جاي.',

            about_version: 'الإصدار',
            about_developer: 'المطور',

            exit_confirm_title: 'تقفل Sciensta IPTV؟',
            exit_cancel: 'إلغاء',
            exit_confirm: 'خروج',
            sidebar_collapse: 'طي القائمة',
            categories: 'التصنيفات',
            all_series: 'كل المسلسلات',
            all_movies: 'كل الأفلام',
            series_count: 'المسلسلات',
            movies_count: 'الأفلام',
            series_singular: 'مسلسل',
            movie_singular: 'فيلم',
        },
        en: {
            app_name: 'Sciensta IPTV',
            switch_lang_label: 'العربية',
            continue_watching_banner: 'Continue Watching',
            continue_now: 'Continue Now',
            watch_now: 'Watch Now',
            live_tv: 'Live TV',
            series: 'Series',
            movies: 'Movies',
            continue_watching: 'Continue Watching',
            favorites: 'Favorites',
            advanced_search: 'Advanced Search',
            settings: 'Settings',
            nothing_to_continue: 'Nothing here yet — start watching and we\u2019ll pick up right where you left off.',

            settings_tab_server: 'Server',
            settings_tab_themes: 'Themes',
            settings_tab_remote: 'Remote',
            settings_tab_advanced: 'Advanced',
            settings_tab_parental: 'Parental',
            settings_tab_about: 'About',

            theme_hint: 'Pick an accent color, then fine-tune it. Every screen in the app updates live.',
            theme_presets: 'Accent color',
            theme_hue: 'Hue',
            theme_light: 'Dark ↔ Light',
            theme_opacity_heading: 'Transparency (independent per surface)',
            theme_opacity_list: 'Sidebar / lists',
            theme_opacity_card: 'Tiles / cards',
            theme_opacity_header: 'Header',
            theme_reset: 'Reset to Default',

            remote_hint: 'Choose what each remote button does during playback.',

            adv_language: 'App language',
            adv_app_lang: 'Interface language',
            adv_sub_lang: 'Subtitle language',
            adv_language_note: 'These are fully independent — changing one never changes the other, and titles/descriptions always come from the server as-is.',
            adv_player: 'Player',
            adv_seek_secs: 'Seek amount',
            adv_osd_secs: 'Player bar auto-hide',
            adv_epg: 'EPG',
            adv_categories: 'Hidden categories',
            adv_cache: 'Cache',

            parental_hint: 'Parental controls aren\u2019t available in this build yet — coming in a future update.',

            about_version: 'Version',
            about_developer: 'Developer',

            exit_confirm_title: 'Exit Sciensta IPTV?',
            exit_cancel: 'Cancel',
            exit_confirm: 'Exit',
            sidebar_collapse: 'Collapse',
            categories: 'Categories',
            all_series: 'All Series',
            all_movies: 'All Movies',
            series_count: 'Series',
            movies_count: 'Movies',
            series_singular: 'Series',
            movie_singular: 'Movie',
        }
    };

    function load() {
        try { return localStorage.getItem(STORAGE_KEY) || 'ar'; } catch (e) { return 'ar'; }
    }
    function save(lang) {
        try { localStorage.setItem(STORAGE_KEY, lang); } catch (e) {}
    }

    var current = load();

    function applyDocumentDirection(lang) {
        document.documentElement.setAttribute('lang', lang === 'ar' ? 'ar' : 'en');
        document.documentElement.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
        document.body && document.body.classList.toggle('lang-en', lang !== 'ar');
        document.body && document.body.classList.toggle('lang-ar', lang === 'ar');
    }

    function t(key) {
        var dict = STRINGS[current] || STRINGS.ar;
        return dict[key] !== undefined ? dict[key] : key;
    }

    function applyStaticText(root) {
        root = root || document;
        var nodes = root.querySelectorAll('[data-i18n]');
        for (var i = 0; i < nodes.length; i++) {
            var key = nodes[i].getAttribute('data-i18n');
            nodes[i].textContent = t(key);
        }
    }

    function init() {
        applyDocumentDirection(current);
        document.addEventListener('DOMContentLoaded', function () { applyStaticText(document); });
    }
    init();

    global.SciLang = {
        get: function () { return current; },
        t: t,
        applyStaticText: applyStaticText,
        set: function (lang) {
            current = (lang === 'en') ? 'en' : 'ar';
            save(current);
            applyDocumentDirection(current);
            applyStaticText(document);
            document.dispatchEvent(new CustomEvent('sci-lang-changed', { detail: current }));
        },
        toggle: function () {
            global.SciLang.set(current === 'ar' ? 'en' : 'ar');
        }
    };
})(window);
