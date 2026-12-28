// Lyric Lock: the options menu, inside the game's Escape menu. Built from the list in dl_options.js.
// ES5 only. It is only clickable while the Escape menu is open.
(function () {
    "use strict";

    var shared = globalThis.LyricLock;
    var ROOT_ID = "DLMenuRoot";
    var OPEN_ID = "DLMenuOpen";
    var PLAYER_URL = "https://github.com/DanAsad/Lyric-Lock/releases/latest";
    var CHECK_SECONDS = 0.3;       // how often to look whether the Escape menu was closed
    var SAMPLE_SECONDS = 3.6;      // time between preview lines
    var MOST_SEGMENTS = 4;         // choices with more options than this get arrows instead of a row of buttons
    var SAMPLES = ["Lanterns drift along the harbour wall", "Somebody left the evening running", "Under a midnight blue sky", "Your voice echoes home", "Every line a step closer"];

    // api: context, escape, log, status, read, change, swatch, buildPreview, showPreview, hidePreview
    shared.createMenu = function (api) {
        var root, opener, statusLabel, hint;
        var tabs = [];
        var refreshers = [];
        var isOpen = false;
        var current = 0;
        var sample = 0;
        var previewCount = 0;

        function alive(p) {
            return !!p && p.IsValid();
        }

        function make(type, parent, className) {
            var p = $.CreatePanel(type, parent, "");
            var names = className.split(" ");
            var i;
            for (i = 0; i < names.length; i++) {
                p.AddClass(names[i]);
            }
            p.hittest = false;
            return p;
        }

        function text(parent, className, value) {
            var label = make("Label", parent, className);
            label.text = value;
            return label;
        }

        function button(parent, className, value, onClick) {
            var b = make("Button", parent, "DLButton " + className);
            b.hittest = true;
            b.SetPanelEvent("onactivate", onClick);
            make("Panel", b, "DLPaint"); // the game's brushed paint, seen when pointed at or chosen
            return { panel: b, caption: text(b, "DLButtonText", value) };
        }

        // Sized to its words here, so the paint can fill it edge to edge.
        function fit(b, value, letter) {
            b.panel.style.width = Math.round(34 + letter * value.length) + "px";
            return b;
        }

        function valueOf(item) {
            var now = api.read();
            return item.perSong ? now.songSync : now.prefs[item.key];
        }

        function set(item, value) {
            var now = api.read();
            var next = shared.complete(now.prefs);
            value = shared.check(item, value);
            if (item.perSong) {
                now.songSync = value;
            } else {
                next[item.key] = value;
            }
            api.change(next, now.songSync);
            refresh();
            samplesFrom(0.25);
        }

        // ---- One kind of row for each kind of option ----

        function rangeText(item, value) {
            return (value > 0 && item.min < 0 ? "+" : "") + value + item.unit;
        }

        function addRange(row, item) {
            var less = button(row, "DLStep", "\u2212", function () { set(item, valueOf(item) - item.step); });
            var bar = make("Panel", row, "DLBar");
            var fill = make("Panel", bar, "DLBarFill");
            var more = button(row, "DLStep", "+", function () { set(item, valueOf(item) + item.step); });
            var value = text(row, "DLValue", "");
            refreshers.push(function () {
                var now = valueOf(item);
                value.text = rangeText(item, now);
                value.SetHasClass("Changed", now !== item.value);
                fill.style.width = (100 * (now - item.min) / (item.max - item.min)).toFixed(1) + "%";
                if (item.swatch) {
                    fill.style.backgroundColor = api.swatch(now);
                }
                less.panel.SetHasClass("Off", now <= item.min);
                more.panel.SetHasClass("Off", now >= item.max);
            });
        }

        function addToggle(row, item) {
            var b = button(row, "DLToggle", "", function () { set(item, !valueOf(item)); });
            var track = make("Panel", b.panel, "DLSwitch");
            make("Panel", track, "DLKnob");
            refreshers.push(function () {
                b.panel.SetHasClass("Selected", valueOf(item));
                b.caption.text = valueOf(item) ? "On" : "Off";
            });
        }

        function addSegments(row, item) {
            item.options.forEach(function (option) {
                var b = fit(button(row, "DLSegment", option[1], function () { set(item, option[0]); }), option[1], 9.6);
                refreshers.push(function () {
                    b.panel.SetHasClass("Selected", valueOf(item) === option[0]);
                });
            });
        }

        function addArrows(row, item) {
            var value;
            function indexNow() {
                var i;
                for (i = 0; i < item.options.length; i++) {
                    if (item.options[i][0] === valueOf(item)) {
                        return i;
                    }
                }
                return 0;
            }
            function move(by) {
                set(item, item.options[(indexNow() + by + item.options.length) % item.options.length][0]);
            }
            button(row, "DLStep", "\u2039", function () { move(-1); });
            value = text(row, "DLChoice", "");
            button(row, "DLStep", "\u203a", function () { move(1); });
            refreshers.push(function () {
                value.text = item.options[indexNow()][1];
            });
        }

        // Whether an option is for the way of writing in use.
        function belongs(item, prefs) {
            return !item.only || item.only === prefs.write;
        }

        function addItem(page, item) {
            var row = make("Panel", page, "DLRow");
            var controls;
            text(row, "DLLabel", item.label);
            controls = make("Panel", row, "DLControls");
            if (item.type === "range") {
                addRange(controls, item);
            } else if (item.type === "toggle") {
                addToggle(controls, item);
            } else if (item.options.length <= MOST_SEGMENTS) {
                addSegments(controls, item);
            } else {
                addArrows(controls, item);
            }
            refreshers.push(function () {
                var now = api.read();
                row.SetHasClass("Hidden", !belongs(item, now.prefs));
                row.SetHasClass("Off", (!!item.perSong && !now.hasSong) || (!!item.when && (now.prefs[item.when[0]] === item.when[1]) !== item.when[2]));
            });
        }

        function addPreset(page, preset) {
            var b = button(page, "DLPreset", preset.name, function () {
                var now = api.read();
                api.change(shared.applyPreset(now.prefs, preset), now.songSync);
                refresh();
                samplesFrom(0.1);
            });
            text(b.panel, "DLPresetText", preset.text);
            refreshers.push(function () {
                var now = api.read().prefs;
                b.panel.SetHasClass("Selected", JSON.stringify(shared.applyPreset(now, preset)) === JSON.stringify(now));
            });
        }

        function addTab(sidebar, pages, name, fill) {
            var index = tabs.length;
            var tab = { button: button(sidebar, "DLTab", name, function () { choose(index); }), page: make("Panel", pages, "DLPage") };
            tab.page.hittest = true; // so the mouse wheel scrolls it
            text(tab.page, "DLPageTitle", name);
            fill(tab.page);
            tabs.push(tab);
        }

        function choose(index) {
            var i;
            current = index;
            for (i = 0; i < tabs.length; i++) {
                tabs[i].button.panel.SetHasClass("Selected", i === index);
                tabs[i].page.SetHasClass("Chosen", i === index);
            }
            hint.text = index > 0 && shared.TABS[index - 1].name === "Position" ? "Close the menu to see where lyrics sit" : "Changes save by themselves";
        }

        function resetTab() {
            var now = api.read();
            var next = shared.complete(now.prefs);
            var defaults = shared.complete({});
            if (current === 0) { // the presets page: everything
                next = shared.applyPreset(now.prefs, { set: {} });
            } else {
                shared.TABS[current - 1].items.forEach(function (item) {
                    if (item.perSong) {
                        now.songSync = item.value;
                    } else if (item.key !== "write" && belongs(item, now.prefs)) { // only what the page shows
                        next[item.key] = defaults[item.key];
                    }
                });
            }
            api.change(next, now.songSync);
            refresh();
            samplesFrom(0.1);
        }

        function refresh() {
            var now, i;
            if (!alive(root) || !isOpen) {
                return;
            }
            now = api.status();
            statusLabel.text = now.text;
            root.SetHasClass("NeedsPlayer", now.player === false);
            for (i = 0; i < refreshers.length; i++) {
                refreshers[i]();
            }
        }

        // ---- Preview ----

        function samplesFrom(delay) {
            var mine = ++previewCount;
            function next() {
                if (mine !== previewCount || !isOpen || !alive(root)) {
                    return;
                }
                api.showPreview(SAMPLES[sample], SAMPLE_SECONDS - 0.6);
                sample = (sample + 1) % SAMPLES.length;
                $.Schedule(SAMPLE_SECONDS, next);
            }
            $.Schedule(delay, next);
        }

        // ---- Opening and closing ----

        function escapeMenuOpen() {
            var p = api.escape;
            while (alive(p)) {
                if (p.BHasClass("ShowEscapeMenu")) {
                    return true;
                }
                p = p.GetParent();
            }
            return false;
        }

        function close() {
            isOpen = false;
            previewCount++;
            api.hidePreview();
            if (alive(root)) {
                root.RemoveClass("Open");
            }
        }

        function watch() {
            if (!isOpen || !alive(root)) {
                return;
            }
            if (!escapeMenuOpen()) {
                close();
                return;
            }
            $.Schedule(CHECK_SECONDS, watch);
        }

        function open() {
            if (isOpen) {
                close();
                return;
            }
            isOpen = true;
            root.AddClass("Open");
            refresh();
            samplesFrom(0.1);
            watch();
        }

        function removeStale(parent) {
            var i, child;
            for (i = parent.GetChildCount() - 1; i >= 0; i--) {
                child = parent.GetChild(i);
                if (alive(child) && (child.id === ROOT_ID || child.id === OPEN_ID)) {
                    child.DeleteAsync(0);
                }
            }
        }

        // Goes beside Settings rather than on a row of its own, which would push the list up into the big entries.
        function settingsRow(list) {
            var i;
            for (i = 0; i < list.GetChildCount(); i++) {
                if (alive(list.GetChild(i)) && list.GetChild(i).BHasClass("SettingsRow")) {
                    return list.GetChild(i);
                }
            }
            return list;
        }

        function addOpener(row) {
            opener = $.CreatePanel("Button", api.context, OPEN_ID);
            opener.AddClass("DLOpen");
            opener.hittest = true;
            opener.SetPanelEvent("onactivate", open);
            text(opener, "DLOpenText", "Lyric Lock");
            opener.SetParent(row);
        }

        function buildAll() {
            var panel, header, middle, sidebar, pages, footer, stage;

            // Like the lyrics, made under our own layout first so it gets our stylesheet, then moved.
            root = $.CreatePanel("Panel", api.context, ROOT_ID);
            root.hittest = false;

            panel = make("Panel", root, "DLMenu");
            panel.hittest = true; // clicks on the menu must not reach the Escape menu behind it, which would close it
            panel.SetPanelEvent("onactivate", function () {});

            header = make("Panel", panel, "DLHeader");
            text(make("Panel", header, "DLBanner"), "DLTitle", "Lyric Lock");
            statusLabel = text(header, "DLStatus", "");
            fit(button(header, "DLGetPlayer", "Get Lyric Lock Player", function () {
                $.DispatchEvent("ExternalBrowserGoToURL", PLAYER_URL);
            }), "Get Lyric Lock Player", 12.5);
            fit(button(header, "DLClose", "Close", close), "Close", 14);

            middle = make("Panel", panel, "DLMiddle");
            sidebar = make("Panel", middle, "DLSidebar");
            pages = make("Panel", middle, "DLPages");
            addTab(sidebar, pages, "Presets", function (page) {
                shared.PRESETS.forEach(function (preset) { addPreset(page, preset); });
            });
            shared.TABS.forEach(function (tab) {
                addTab(sidebar, pages, tab.name, function (page) {
                    tab.items.forEach(function (item) { addItem(page, item); });
                });
            });

            stage = make("Panel", panel, "DLPreview");
            api.buildPreview(stage);

            footer = make("Panel", panel, "DLFooter");
            fit(button(footer, "DLReset", "Reset this page", resetTab), "Reset this page", 13);
            hint = text(footer, "DLHint", "");

            choose(0);
            root.SetParent(api.escape);
        }

        var options = api.escape.FindChildTraverse("SubOptions");
        removeStale(api.context);
        removeStale(api.escape);
        removeStale(options);
        removeStale(settingsRow(options));
        buildAll();
        addOpener(settingsRow(options));
        api.log("options menu ready");

        return {
            refresh: refresh,
            isAlive: function () {
                return alive(root) && alive(opener);
            },
            remove: function () {
                if (alive(root)) {
                    root.DeleteAsync(0);
                }
                if (alive(opener)) {
                    opener.DeleteAsync(0);
                }
            }
        };
    };
})();
