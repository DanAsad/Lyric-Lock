// Lyric Lock: every option in the menu, with its default. The menu is built from this list.
// ES5 only. Saved values are checked against it too, so a damaged save can't break the lyrics.
(function () {
    "use strict";

    // Used by both ways of writing a line.
    var STYLES = [["fade", "Fade"], ["rise", "Rise"], ["wave", "Wave"], ["pop", "Pop"], ["drop", "Drop"], ["slide", "Slide"], ["flip", "Flip"], ["spin", "Spin"], ["focus", "Focus"]];
    var TRAVELS = [["small", "Small"], ["normal", "Normal"], ["big", "Big"]];
    var FADES = [["snap", "Snappy"], ["quick", "Quick"], ["normal", "Normal"], ["slow", "Slow"]];
    var ORDERS = [["forward", "In order"], ["middle", "From the middle"], ["random", "Scattered"]];
    var TIMINGS = [["even", "Steady"], ["fit", "Spread over the line"]];

    // choice: pick one of [value, label]. range: a number. toggle: on or off.
    // only: the "write" choice this option belongs to; the menu hides it for the other.
    // when: [key, value, wanted]: the option does something only if that key has that value (or, if wanted is false, hasn't).
    var TABS = [
        { name: "Text", items: [
            { key: "size", label: "Text size", type: "range", min: 50, max: 180, step: 10, unit: "%", value: 100 },
            { key: "font", label: "Font", type: "choice", value: "oracle", options: [["oracle", "Deadlock"], ["block", "Poster"], ["serif", "Story"], ["clean", "Clean"]] },
            { key: "bold", label: "Bold", type: "toggle", value: true },
            { key: "caps", label: "Capitals", type: "toggle", value: false },
            { key: "spacing", label: "Letter spacing", type: "choice", value: "normal", options: [["tight", "Tight"], ["normal", "Normal"], ["wide", "Wide"]] },
            { key: "opacity", label: "Visibility", type: "range", min: 20, max: 100, step: 5, unit: "%", value: 60 },
            { key: "shadow", label: "Solid letters", type: "toggle", value: true }
        ] },
        { name: "Colour", items: [
            { key: "colour", label: "Colour", type: "choice", value: "album", options: [["album", "Album"], ["warm", "Amber"], ["white", "White"], ["custom", "Custom"]] },
            { key: "hue", label: "Custom colour", type: "range", min: 0, max: 345, step: 15, unit: "\u00b0", value: 30, swatch: true },
            { key: "tint", label: "Colour strength", type: "choice", value: "rich", options: [["pale", "Pale"], ["rich", "Rich"], ["full", "Full"]] },
            { key: "glow", label: "Glow", type: "choice", value: "off", options: [["off", "Off"], ["soft", "Soft"], ["strong", "Strong"]] },
            { key: "sparkle", label: "Sparkles", type: "choice", value: "off", options: [["off", "Off"], ["few", "Few"], ["many", "Many"]] }
        ] },
        { name: "Layout", items: [
            { key: "layout", label: "Layout", type: "choice", value: "stack", options: [["stack", "Stack"], ["rows", "Rows"], ["line", "One line"], ["word", "One word"]] },
            { key: "width", label: "Line width", type: "range", min: 10, max: 40, step: 2, unit: " letters", value: 16 },
            { key: "contrast", label: "Big word size", type: "range", min: 100, max: 220, step: 10, unit: "%", value: 150 }
        ] },
        { name: "Writing", items: [
            { key: "write", label: "Lyrics appear", type: "choice", value: "letter", options: [["letter", "Letter by letter"], ["word", "Word by word"]] },
            { key: "enter", label: "Letter style", only: "letter", type: "choice", value: "wave", options: STYLES },
            { key: "letterTravel", label: "Movement", only: "letter", type: "choice", value: "normal", options: TRAVELS, when: ["enter", "fade", false] },
            { key: "letterFade", label: "Speed", only: "letter", type: "choice", value: "normal", options: FADES },
            { key: "letterOrder", label: "Order", only: "letter", type: "choice", value: "forward", options: ORDERS },
            { key: "letterTiming", label: "Timing", only: "letter", type: "choice", value: "even", options: TIMINGS },
            { key: "letterGap", label: "Time between letters", only: "letter", type: "range", min: 0, max: 200, step: 5, unit: " ms", value: 55, when: ["letterTiming", "even", true] },
            { key: "wordEnter", label: "Word style", only: "word", type: "choice", value: "rise", options: STYLES },
            { key: "wordTravel", label: "Movement", only: "word", type: "choice", value: "normal", options: TRAVELS, when: ["wordEnter", "fade", false] },
            { key: "wordFade", label: "Speed", only: "word", type: "choice", value: "normal", options: FADES },
            { key: "wordOrder", label: "Order", only: "word", type: "choice", value: "forward", options: ORDERS },
            { key: "wordTiming", label: "Timing", only: "word", type: "choice", value: "even", options: TIMINGS },
            { key: "wordGap", label: "Time between words", only: "word", type: "range", min: 0, max: 800, step: 20, unit: " ms", value: 220, when: ["wordTiming", "even", true] }
        ] },
        { name: "Animation", items: [
            { key: "exit", label: "Lines leave", type: "choice", value: "rise", options: [["fade", "Fade"], ["rise", "Rise"], ["sink", "Sink"], ["shrink", "Shrink"], ["grow", "Grow"]] },
            { key: "exitTime", label: "Time to leave", type: "range", min: 100, max: 1000, step: 50, unit: " ms", value: 350 },
            { key: "stay", label: "Longest on screen", type: "range", min: 2, max: 15, step: 1, unit: " s", value: 5 },
            { key: "motion", label: "Motion", type: "choice", value: "float", options: [["none", "None"], ["float", "Hover"], ["sway", "Sway"], ["breathe", "Breathe"]] },
            { key: "motionSpeed", label: "Motion speed", type: "range", min: 25, max: 300, step: 25, unit: "%", value: 100 },
            { key: "motionSize", label: "Motion size", type: "range", min: 25, max: 300, step: 25, unit: "%", value: 100 },
            { key: "mouse", label: "Sway with the mouse", type: "range", min: 0, max: 200, step: 20, unit: "%", value: 100 },
            { key: "mouseWay", label: "Sway direction", type: "choice", value: "behind", options: [["behind", "Drag behind"], ["along", "Move along"]], when: ["mouse", 0, false] },
            { key: "mouseSpring", label: "Springiness", type: "choice", value: "normal", options: [["loose", "Loose"], ["normal", "Normal"], ["tight", "Tight"]], when: ["mouse", 0, false] }
        ] },
        { name: "Position", items: [
            { key: "place", label: "Lyrics sit", type: "choice", value: "beside", options: [["beside", "Beside your aim"], ["lower", "Low centre"], ["top", "Top centre"], ["left", "Lower left"]] },
            { key: "side", label: "Side", type: "choice", value: "both", options: [["both", "Take turns"], ["left", "Left"], ["right", "Right"]] },
            { key: "spread", label: "Distance from aim", type: "range", min: 14, max: 40, step: 2, unit: "\u00b0", value: 24 },
            { key: "height", label: "Height", type: "range", min: -200, max: 300, step: 20, unit: "", value: 0 },
            { key: "depth", label: "3D depth", type: "range", min: 0, max: 200, step: 20, unit: "%", value: 100 },
            { key: "turn", label: "Turn towards you", type: "range", min: 0, max: 100, step: 10, unit: "%", value: 70 }
        ] },
        { name: "Song", items: [
            { key: "show", label: "Show lyrics", type: "toggle", value: true },
            { key: "card", label: "Song title", type: "choice", value: "start", options: [["off", "Off"], ["start", "When it starts"], ["always", "Always"]] },
            { key: "cardPlace", label: "Title corner", type: "choice", value: "topleft", options: [["topleft", "Top left"], ["left", "Left"], ["right", "Right"]] },
            { key: "sync", label: "Sync, all songs", type: "range", min: -5000, max: 5000, step: 50, unit: " ms", value: 0 },
            { key: "songSync", label: "Sync, this song", type: "range", min: -5000, max: 5000, step: 50, unit: " ms", value: 0, perSong: true }
        ] }
    ];

    // Each preset is the defaults plus these changes. Song settings are left alone.
    var PRESETS = [
        { name: "Cinematic", text: "Written letter by letter, hovering in the background", set: {} },
        { name: "Block Party", text: "Bold album colour, bouncy words, lots of sparkle", set: { tint: "full", glow: "strong", sparkle: "many", enter: "pop", size: 130, contrast: 190, opacity: 85 } },
        { name: "Dream", text: "Soft and slow, drifting close", set: { font: "serif", bold: false, tint: "pale", glow: "strong", enter: "focus", exit: "grow", letterGap: 90, letterFade: "slow", motion: "breathe", depth: 180 } },
        { name: "Sing Along", text: "Word by word, spread over each line", set: { write: "word", wordTiming: "fit", wordFade: "quick" } },
        { name: "Poster", text: "Loud capitals in even rows", set: { write: "word", wordEnter: "slide", font: "block", caps: true, layout: "rows", tint: "full", opacity: 80, exit: "sink", motion: "none", width: 20 } },
        { name: "One Word", text: "A single word at a time", set: { layout: "word", size: 140, enter: "pop", exit: "shrink" } },
        { name: "Quiet", text: "Small and faint, for ranked games", set: { size: 80, opacity: 35, enter: "fade", exit: "fade", layout: "rows", width: 22, motion: "none", mouse: 0, spread: 34 } },
        { name: "Subtitles", text: "One plain line, low on the screen", set: { place: "lower", layout: "line", size: 80, tint: "pale", enter: "fade", exit: "fade", motion: "none", mouse: 0, bold: false, opacity: 70 } }
    ];

    function eachItem(fn) {
        var i, j;
        for (i = 0; i < TABS.length; i++) {
            for (j = 0; j < TABS[i].items.length; j++) {
                fn(TABS[i].items[j], TABS[i]);
            }
        }
    }

    // The nearest value the option allows, or its default.
    function check(item, value) {
        var i;
        if (item.type === "toggle") {
            return typeof value === "boolean" ? value : item.value;
        }
        if (item.type === "range") {
            if (typeof value !== "number" || !isFinite(value)) {
                return item.value;
            }
            return Math.max(item.min, Math.min(item.max, Math.round(value / item.step) * item.step));
        }
        for (i = 0; i < item.options.length; i++) {
            if (item.options[i][0] === value) {
                return value;
            }
        }
        return item.value;
    }

    // Saves from before the look changed keep only their Song settings, so the new look is what you see first.
    var LOOK = 3;

    // A full, valid set of preferences from anything: a save, a preset or nothing.
    function complete(from) {
        var prefs = {};
        eachItem(function (item) {
            prefs[item.key] = check(item, from && typeof from === "object" ? from[item.key] : undefined);
        });
        prefs.look = LOOK;
        return prefs;
    }

    function load(saved) {
        var prefs = complete(saved);
        var OLD_PACES = { slow: 90, normal: 55, fast: 30, all: 0 }; // letterGap was once a choice called pace
        if (saved && saved.letterGap === undefined && OLD_PACES[saved.pace] !== undefined) {
            prefs.letterGap = OLD_PACES[saved.pace];
        }
        return saved && saved.look === LOOK ? prefs : applyPreset(prefs, { set: {} });
    }

    function applyPreset(prefs, preset) {
        var next = complete(preset.set);
        eachItem(function (item, tab) {
            if (tab.name === "Song") {
                next[item.key] = prefs[item.key];
            }
        });
        return next;
    }

    globalThis.LyricLock = { TABS: TABS, PRESETS: PRESETS, eachItem: eachItem, check: check, complete: complete, load: load, applyPreset: applyPreset };
})();
