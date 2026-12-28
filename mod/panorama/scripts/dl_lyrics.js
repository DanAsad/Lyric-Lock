// Lyric Lock: shows the lines that a hidden web page puts in its title. See index.html for the message format.
// ES5 only. The HUD is rebuilt on map load and reconnect, so nothing here assumes a panel is still alive.
(function () {
    "use strict";

    // ---- Tuning. The player's own choices are in dl_options.js, and fades and shapes in dl_lyrics.css. ----
    var FONT_SIZE = 30;            // at 100%, on a 1080p screen
    var ROW_HEIGHT = 1.16;         // of the font size
    var WORD_GAP = 0.32;           // of the font size
    var FILLER = 0.65;             // size of little words like "the", in the Stack layout
    var LETTER_PAD = 16;           // empty space round a letter, so nothing is cut off. The same as in dl_lyrics.css.
    var GLOW_PAD = 24;             // the same for glows
    var ROW_MARGIN = 32;           // space above and below a row that it shares with the next. The same as in dl_lyrics.css.
    var STACK_PAD = 60;            // space round a whole line. The same as in dl_lyrics.css.
    var BASELINE = 0.24;           // of the font size: lifts small words to sit on the same line as big ones
    var WRITTEN_WITHIN = 0.6;      // the last letter or word appears by this share of the line's time...
    var FIT_WITHIN = 0.8;          // ...or by this one, if they are spread over the line
    var QUICK_UNDER_SECONDS = 1.8; // lines shorter than this move faster...
    var RAPID_UNDER_SECONDS = 0.8; // ...and shorter than this, faster still

    // Where letters and words come from: right, down, tip (degrees), spin (degrees), size and blur, for small, normal and big movement.
    // The script moves them itself. The game's own transitions take their time from the look a panel is leaving, which can't be relied on here.
    var ENTRANCES = {
        fade: { from: [[0, 0, 0, 0, 1, 3], [0, 0, 0, 0, 1, 3], [0, 0, 0, 0, 1, 3]] },
        rise: { from: [[0, 14, 0, 0, 1, 0], [0, 32, 0, 0, 1, 0], [0, 64, 0, 0, 1, 0]] },
        wave: { from: [[6, 14, 0, 8, 0.75, 0], [14, 32, 0, 20, 0.5, 0], [24, 60, 0, 36, 0.3, 0]], bounce: true },
        pop: { from: [[0, 0, 0, 0, 0.6, 0], [0, 0, 0, 0, 0.15, 0], [0, 0, 0, 0, 0.02, 0]], bounce: true },
        drop: { from: [[0, -20, 0, 0, 1, 0], [0, -55, 0, 0, 1, 0], [0, -100, 0, 0, 1, 0]], bounce: true },
        slide: { from: [[-24, 0, 0, 0, 1, 0], [-70, 0, 0, 0, 1, 0], [-140, 0, 0, 0, 1, 0]] },
        flip: { from: [[0, 0, 50, 0, 1, 0], [0, 0, 88, 0, 1, 0], [0, 24, 88, 0, 1.5, 0]], bounce: true },
        spin: { from: [[0, 0, 0, -60, 0.7, 0], [0, 0, 0, -180, 0.3, 0], [0, 0, 0, -360, 0.1, 0]] },
        focus: { from: [[0, 0, 0, 0, 1.3, 4], [0, 0, 0, 0, 1.9, 7], [0, 0, 0, 0, 2.8, 9]] }
    };
    var TRAVELS = ["small", "normal", "big"];
    var SPEEDS = { snap: [0.12, 0.05], quick: [0.24, 0.1], normal: [0.45, 0.15], slow: [0.9, 0.3] }; // seconds to arrive, and until fully seen
    var WORDS_SLOWER = 1.3;        // whole words are bigger, so they take this much longer
    var MOST_SPEEDS = { Quick: [0.26, 0.1], Rapid: [0.16, 0.07] };                                     // quick lines take no longer than this
    var LEAVE_WITHIN = { "": 1, Quick: 0.25, Rapid: 0.14 };                                            // the same for lines leaving
    var EXITS = { fade: [0, 1], rise: [-20, 1], sink: [20, 1], shrink: [0, 0.8], grow: [0, 1.2] };     // down, and size
    var BOUNCE = 1.5;              // how far past the end bouncy ones go
    var GLOWS = { soft: 0.4, strong: 0.95 };
    var GLOW_BLUR = "gaussian(8px)"; // under 12px, or it reaches the edge of its box
    var GLOW_SECONDS = 0.35;

    // Lines beside your aim. Angles are in degrees, distances in pixels on a 1080p screen.
    var FOCAL = 960;               // turns angles into pixels; about right for the game's field of view
    var EDGE = 900;                // lines end before this distance from the middle, so the screen never cuts them off
    var CLEAR = 230;               // and never come closer to the crosshair than this
    var LIFT = -70;                // where lines sit; the crosshair is at 0 and up is negative
    var HEIGHTS = [0, -46, 34, -18];    // lines take turns at these heights...
    var TILTS = [-1.6, 1.2, -0.8, 1.9]; // ...and tilts
    var RAGGED = [-0.5, 0.6, -0.15, 0.45, -0.6, 0.3]; // how far rows are set off to the side, in font sizes
    var FAR = -240;                // at 100% depth, lines start this deep...
    var NEAR = -60;                // ...and drift to here while they are shown

    // Swaying with the mouse: each line hangs on a spring that mouse movement pushes.
    var SPRINGS = { loose: 5, normal: 8, tight: 13 }; // how quickly it swings back
    var DAMPING = 0.4;             // of the swing: 0 never stops, 1 never overshoots
    var MOUSE_PUSH = 0.16;         // pixels for each step the mouse reports
    var SWAY_LIMIT = 70;           // pixels, at 100%
    var TRAIL_SPEED = 14;          // lower rows follow the one above, this quickly
    var MOUSE_JUMP = 4000;         // more than this at once isn't a hand moving

    var CARD_SECONDS = 7;          // how long the song title stays, if it isn't always on
    var STOP_WORDS = " the and but for with that this from into your you're you are was were have has had not its it's they them then than when what who all can will just been our out off over i'm i'll you'll we'll we're they'll he's she's ";

    var ROOT_ID = "DLLyricsRoot";
    var BRIDGE_ID = "DLLyricsBridge";
    var BRIDGE_URL = "%BRIDGE_URL%"; // filled in by build.ps1 from config.json
    var FORMAT = "DLL2";
    var RETRY_SECONDS = 0.5;
    var MENU_WARN_SECONDS = 30;
    var WATCH_SECONDS = 3.0;
    var RELOAD_SECONDS = 30.0; // how long to wait for the page before loading it again
    var GRACE_SECONDS = 2.0;   // a line is hidden this long after it was due to end, if the page goes quiet
    var MAX_HOLD_SECONDS = 15.0;
    var NEXT_FRAME_SECONDS = 0.06; // long enough for the game to have given the letters their places
    var SAVE_AFTER_SECONDS = 0.6;
    var MAX_ROWS = 6;
    var MAX_PIECES = 44; // in a row: its letters or, if there are too many, its words
    var MAX_WORDS = 12;  // in a row; any more are joined
    var SPARKS = 9;     // in a block
    var UNSEEN = "0.01";           // for waiting panels. At 0 the game doesn't give them a place, so the row would jump when they appear...
    var CLEAR_COLOUR = "#00000001"; // ...but 0.01 can still be made out, so their colour is as good as clear. Not 00 at the end: the game
                                    // seems to leave fully clear text where it was in an earlier line, so letters pile up.
    var NUDGE = 0.1;               // pixels: enough to make the game place a letter again
    var MOST_REPORTS = 5;          // in the game's log, about letters in the wrong place...
    var REPORT_EVERY = 25;         // ...and a count after this many lines
    var UNPLACED = 1e30;           // what the game reports for a panel it hasn't given a place is far above this
    var PLACES = { lower: "AtBottom", top: "AtTop", left: "AtLeft" };
    var FONTS = {
        oracle: "VALVEOracle, Reaver, sans-serif",
        block: "VALVEPulp, Noto Sans, sans-serif",
        serif: "Reaver, serif",
        clean: "Radiance, Retail Demo, Noto Sans, sans-serif"
    };
    var WIDE = /[\u1100-\u11ff\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uff00-\uff60]/; // letters twice as wide
    var NARROW = /[iljftrI1'.,!:;|()\u2019]/;
    var BROAD = /[mwMW@]/;
    var FONT_WIDTHS = { oracle: 1, block: 1.15, serif: 0.95, clean: 0.88 };
    var UNSPACED = /[\u3040-\u30ff\u3400-\u9fff]/;                                       // scripts without word spaces
    var LETTERS = /^[\u0020-\u024f\u0370-\u052f\u1e00-\u1eff\u2010-\u2027\u3000-\u30ff\u3400-\u9fff\uac00-\ud7af\uff00-\uff60]*$/; // text that can be split into letters
    var RIGHT_TO_LEFT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/;

    var shared = globalThis.LyricLock;
    var context = $.GetContextPanel();
    var prefs = shared.complete({});
    var songSync = 0;
    var saveCount = 0;
    var messageCount = 0;
    var root = null;
    var stage = null;    // the lyrics in the HUD
    var preview = null;  // the ones in the menu
    var menu = null;
    var card = null;
    var song = null;
    var moving = false;
    var reports = { lines: 0, wrong: 0 };
    var mouse = { seen: null, x: 0, y: 0, speedX: 0, speedY: 0, at: 0, trail: [] };
    var bridge = null;
    var bridgeReady = false;
    var bridgeWait = 0;
    var lastTitle = "";
    var lastReason = "";
    var waitingLogged = false;
    var menuFailed = false;
    var menuWait = 0;

    function log(message) {
        $.Msg("[DLLyrics] " + message + "\n");
    }

    function alive(panel) {
        return !!panel && panel.IsValid();
    }

    function seconds() {
        return new Date().getTime() / 1000;
    }

    function newPanel(type, parent, className) {
        var panel = $.CreatePanel(type, parent, "");
        panel.hittest = false;
        panel.hittestchildren = false;
        panel.AddClass(className);
        return panel;
    }

    // The main HUD container. Searching up from our own panel avoids picking up another HUD's copy.
    function findHudCore() {
        var panel = context;
        var steps = 0;
        while (alive(panel) && steps < 50) {
            if (panel.BHasClass("HudCore")) {
                return panel;
            }
            panel = panel.GetParent();
            steps++;
        }
        return null;
    }

    // Panels left by an earlier load of this script.
    function removeStale(parent) {
        var i, child;
        for (i = parent.GetChildCount() - 1; i >= 0; i--) {
            child = parent.GetChild(i);
            if (alive(child) && child.id === ROOT_ID) {
                child.DeleteAsync(0);
            }
        }
    }

    // ---- Colours ----

    function hsl(hue, saturation, lightness) {
        var a = saturation * Math.min(lightness, 1 - lightness);
        function part(n) {
            var k = (n + hue / 30) % 12;
            var value = Math.round(255 * (lightness - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
            return (value < 16 ? "0" : "") + value.toString(16);
        }
        return "#" + part(0) + part(8) + part(4);
    }

    // Blue and purple look darker than other colours of the same lightness, so they get more.
    function lift(hue) {
        var dark = Math.max(0, 1 - Math.abs(hue - 245) / 75);
        return 0.2 * dark + (hue < 20 || hue > 330 ? 0.03 : 0);
    }

    // hue is the album colour in degrees, or null. side is the darker colour behind the letters, which makes them look solid.
    function palette(hue) {
        var light = prefs.tint === "pale" ? 0.8 : prefs.tint === "rich" ? 0.52 : 0.47;
        if (prefs.colour === "white") {
            return { text: "#f2efe8", glow: "#9aa0b8", side: "#26262b" };
        }
        if (prefs.colour === "custom") {
            hue = prefs.hue;
        }
        if (prefs.colour === "warm" || typeof hue !== "number") {
            hue = 34;
        }
        light = Math.min(0.88, light + lift(hue));
        return { text: hsl(hue, prefs.tint === "full" ? 0.95 : 0.64, light), glow: hsl(hue, 0.9, 0.45 + lift(hue)), side: hsl(hue, 0.6, light * 0.3) };
    }

    // ---- Breaking a line into rows ----

    function widthOf(text) {
        var width = 0;
        var i;
        for (i = 0; i < text.length; i++) {
            width += WIDE.test(text.charAt(i)) ? 2 : 1;
        }
        return width;
    }

    function rowWidth(row) {
        var width = 0;
        var i;
        for (i = 0; i < row.length; i++) {
            width += widthOf(row[i].text) * row[i].scale + (row[i].gap && i < row.length - 1 ? 1 : 0);
        }
        return width;
    }

    // Words, each with whether a space follows it.
    function splitWords(text) {
        var words = [];
        var parts = text.split(/\s+/);
        var i, j, step;
        for (i = 0; i < parts.length; i++) {
            if (parts[i] === "") {
                continue;
            }
            step = UNSPACED.test(parts[i]) ? 3 : parts[i].length;
            for (j = 0; j < parts[i].length; j += step) {
                words.push({ text: parts[i].substr(j, step), gap: j + step >= parts[i].length, scale: 1 });
            }
        }
        return words;
    }

    // Rows of similar length, none longer than limit unless one word is.
    function evenRows(words, limit) {
        var length = rowWidth(words);
        var target = length / Math.ceil(length / limit);
        var rows = [];
        var row = [];
        var used = 0;
        var i, width;
        for (i = 0; i < words.length; i++) {
            width = widthOf(words[i].text) * words[i].scale;
            if (row.length && (used + width > limit || used + width / 2 > target)) {
                rows.push(row);
                row = [];
                used = 0;
            }
            row.push(words[i]);
            used += width + (words[i].gap ? 1 : 0);
        }
        if (row.length) {
            rows.push(row);
        }
        return rows;
    }

    // About how wide a row will be, in pixels. Rows are placed by this and written from the left, so letters
    // that have appeared never move. Waiting for the real widths would make rows slide as they fill.
    function pixelWidth(row, base) {
        var width = 0;
        each(row, function (word, index) {
            var letters = 0;
            var i, letter;
            for (i = 0; i < word.text.length; i++) {
                letter = word.text.charAt(i);
                letters += WIDE.test(letter) ? 1 : NARROW.test(letter) ? 0.42 : BROAD.test(letter) ? 0.92 : 0.63;
            }
            width += letters * base * word.scale * FONT_WIDTHS[prefs.font] + (word.gap && index < row.length - 1 ? base * WORD_GAP : 0);
        });
        return width;
    }

    // A word without its punctuation, for choosing sizes.
    function plainWord(word) {
        return word.text.toLowerCase().replace(/^[^a-z0-9\u00c0-\uffff]+|[^a-z0-9\u00c0-\uffff]+$/g, "");
    }

    function isFiller(plain) {
        return STOP_WORDS.indexOf(" " + plain + " ") >= 0;
    }

    // The word that carries a phrase: the longest that isn't filler, and the later of two equals.
    function keyWord(words) {
        var best = -1;
        var bestWidth = 3;
        var i, plain, width;
        for (i = 0; i < words.length; i++) {
            plain = plainWord(words[i]);
            width = widthOf(plain);
            if (width >= bestWidth && !isFiller(plain)) {
                best = i;
                bestWidth = width;
            }
        }
        return best;
    }

    // One key word per phrase is big, and little words are small, on the same rows as the rest.
    function sizeWords(words, limit) {
        var phrases = Math.max(1, Math.min(3, Math.round(words.length / 5)));
        var size = Math.ceil(words.length / phrases);
        var most = prefs.contrast / 100;
        var i, key;
        for (i = 0; i < words.length; i++) {
            if (isFiller(plainWord(words[i])) || (widthOf(plainWord(words[i])) < 3 && words.length > 2)) {
                words[i].scale = FILLER;
            }
        }
        for (i = 0; i < words.length; i += size) {
            key = keyWord(words.slice(i, i + size));
            if (key >= 0) {
                key = words[i + key];
                key.scale = Math.max(Math.min(1.1, most), Math.min(most, limit / widthOf(key.text)));
            }
        }
    }

    // Joins a row's words from the given one on, so they share a label.
    function joinFrom(words, first) {
        var text = "";
        var i;
        for (i = first; i < words.length; i++) {
            text += words[i].text + (words[i].gap && i < words.length - 1 ? " " : "");
        }
        return words.slice(0, first).concat([{ text: text, gap: false, scale: words[first].scale }]);
    }

    function layOut(text) {
        var words = splitWords(text);
        var rows;
        if (prefs.layout === "stack" && words.length > 1) {
            sizeWords(words, prefs.width);
        }
        rows = evenRows(words, prefs.layout === "line" ? MAX_PIECES : prefs.width);
        if (rows.length > MAX_ROWS) {
            each(words, function (word) {
                word.scale = 1;
            });
            rows = evenRows(words, Math.max(prefs.width, Math.ceil(rowWidth(words) / (MAX_ROWS - 2))));
        }
        return rows.slice(0, MAX_ROWS);
    }

    // ---- Panels for one line. The game only gives our stylesheet to panels created before they move into the
    // main HUD, so every row, letter and sparkle is made once and reused for each line. ----

    function buildLabels(line, className, count) {
        var labels = [];
        var i;
        for (i = 0; i < count; i++) {
            labels.push(newPanel("Label", line, className));
        }
        return labels;
    }

    // Letters, or whole words when writing word by word, move on their own. Glows are whole words on a second line behind them.
    function buildRow(stack) {
        var panel = newPanel("Panel", stack, "DLLyricsRow");
        var lines = [newPanel("Panel", panel, "DLLyricsRowLine"), newPanel("Panel", panel, "DLLyricsRowLine")];
        return {
            panel: panel,
            lines: lines,
            glows: buildLabels(lines[0], "DLLyricsGlow", MAX_WORDS),
            letters: buildLabels(lines[1], "DLLyricsLetter", MAX_PIECES)
        };
    }

    function buildSpark(sky, i) {
        var spark = newPanel("Panel", sky, "DLLyricsSpark");
        spark.AddClass("Late" + i % 3);
        newPanel("Panel", spark, "DLLyricsRay").AddClass("Tall");
        newPanel("Panel", spark, "DLLyricsRay").AddClass("Wide");
        return spark;
    }

    function buildBlock(holder) {
        var anchor = newPanel("Panel", holder, "DLLyricsAnchor");
        var panel = newPanel("Panel", anchor, "DLLyricsBlock");
        var stack = newPanel("Panel", panel, "DLLyricsStack");
        var sky = newPanel("Panel", panel, "DLLyricsSky");
        var block = { anchor: anchor, panel: panel, stack: stack, sky: sky, rows: [], sparks: [], shifts: [], wide: 0, place: "", side: 0, height: 0, tilt: 0, born: 0, hold: 1, gone: 0, leaving: false, fade: 1, exitDown: 0, exitSize: 1, checked: false, speed: "", exit: "", pieces: [] };
        var i;
        for (i = 0; i < MAX_ROWS; i++) {
            block.rows.push(buildRow(stack));
        }
        for (i = 0; i < SPARKS; i++) {
            block.sparks.push(buildSpark(sky, i));
        }
        return block;
    }

    function buildStage(parent, className, scale) {
        var holder = newPanel("Panel", parent, "DLLyricsHolder");
        holder.AddClass(className);
        return { holder: holder, scale: scale, blocks: [buildBlock(holder), buildBlock(holder)], active: -1, lastUsed: 1, turn: -1, count: 0 };
    }

    function each(list, fn) {
        var i;
        for (i = 0; i < list.length; i++) {
            fn(list[i], i);
        }
    }

    function firstUpper(text) {
        return text.charAt(0).toUpperCase() + text.substring(1);
    }

    // Choices that are plain classes on the holder.
    function applyLook(target) {
        each(["spacing", "glow", "sparkle"], function (key) {
            shared.eachItem(function (item) {
                if (item.key === key) {
                    each(item.options, function (option) {
                        target.holder.SetHasClass(firstUpper(key) + firstUpper(option[0]), prefs[key] === option[0]);
                    });
                }
            });
        });
        target.holder.SetHasClass("Bold", prefs.bold);
        target.holder.style.opacity = String(prefs.opacity / 100);
    }

    // Fills one label, unseen until its turn. size is this word's font size and tallest is its row's.
    // Spare labels stay where they are, empty, taking no room. Hiding them doesn't work: on 2026-12-28 the game's log showed it gives
    // panels that come out of hiding no place, or an old one.
    function setLabel(label, text, size, tallest, pad, gap) {
        if (text === "") {
            if (label.text !== "") {
                label.text = "";
                label.style.marginLeft = label.style.marginRight = -pad + "px";
                label.style.blur = "none";
            }
            return;
        }
        label.text = text;
        label.style.opacity = UNSEEN;
        label.style.color = CLEAR_COLOUR;
        label.style.textShadow = "none";
        label.style.fontSize = size + "px";
        label.style.fontFamily = FONTS[prefs.font];
        label.style.marginLeft = -pad + "px";
        label.style.marginRight = gap - pad + "px";
        label.style.marginBottom = Math.round(ROW_MARGIN - pad + BASELINE * (tallest - size)) + "px";
    }

    // Fills a row and returns its words, each as the panels to reveal in turn.
    function fillRow(row, words, base, colours, edge) {
        var tallest = 0;
        var count = 0;
        var used = 0;
        var shown = [];
        var split, i;
        each(words, function (word) {
            tallest = Math.max(tallest, Math.round(base * word.scale));
            count += LETTERS.test(word.text) ? word.text.length : MAX_PIECES + 1;
        });
        split = prefs.write === "letter" && count <= MAX_PIECES;
        for (i = 0; i < MAX_WORDS; i++) {
            fillWord(words[i], i, i === words.length - 1);
        }
        for (i = used; i < MAX_PIECES; i++) {
            setLabel(row.letters[i], "", 0, 0, LETTER_PAD, 0);
        }
        row.panel.style.height = Math.round(tallest * ROW_HEIGHT + 2 * ROW_MARGIN) + "px"; // an empty row takes no room

        function fillWord(word, index, last) {
            var glow = row.glows[index];
            var size, gap, pieces, j, letter;
            if (!word) {
                setLabel(glow, "", 0, 0, GLOW_PAD, 0);
                return;
            }
            size = Math.round(base * word.scale);
            gap = word.gap && !last ? Math.round(base * WORD_GAP) : 0;
            setLabel(glow, word.text, size, tallest, GLOW_PAD, gap);
            glow.style.blur = GLOW_BLUR;
            pieces = split ? word.text.split("") : [word.text];
            shown.push({ glow: glow, gap: gap, glowColour: colours.glow, colour: colours.text, shadow: edge(size), letters: [] });
            for (j = 0; j < pieces.length; j++) {
                letter = row.letters[used++];
                setLabel(letter, pieces[j] === " " ? "\u00a0" : pieces[j], size, tallest, LETTER_PAD, j === pieces.length - 1 ? gap : 0);
                shown[shown.length - 1].letters.push(letter);
            }
        }
        return { words: shown, size: tallest };
    }

    function scatterSparks(block, tall) {
        var wide = Math.max(140, Math.round(block.wide * 1.15));
        block.sky.style.width = wide + "px";
        block.sky.style.height = Math.round(tall) + "px";
        each(block.sparks, function (spark) {
            spark.style.marginLeft = Math.round(Math.random() * (wide - 16)) + "px";
            spark.style.marginTop = Math.round(Math.random() * Math.max(0, tall - 16)) + "px";
        });
    }

    // Fills a block with waiting words and returns them in reading order.
    function fillBlock(block, text, hue, scale, turn, place) {
        var rows = layOut(prefs.caps ? text.toUpperCase() : text);
        var colours = palette(hue);
        var whole = RIGHT_TO_LEFT.test(text); // the game orders these letters itself, so each row stays in one piece
        var base = FONT_SIZE * prefs.size / 100 * scale * (prefs.layout === "word" ? 1.5 : 1);
        var words = [];
        var tall = 0;
        var widths = [];
        var i, row, filled;

        // Hard darker copies stepping down and to the right make letters look thick, like a sign.
        // Text shadow is x, y, softness, strength, colour.
        function edge(size) {
            var steps = [];
            var deep = Math.max(1, Math.round(size / 14));
            var i;
            if (!prefs.shadow) {
                return "0px 0px 4px 1.0 " + colours.side;
            }
            for (i = 1; i <= deep; i++) {
                steps.push(i + "px " + i + "px 0px 3.0 " + colours.side);
            }
            return steps.join(", ");
        }

        block.leaving = false;
        block.panel.RemoveClass("Out");
        block.checked = false;
        block.pieces = [];
        block.fade = 1;
        block.exitDown = 0;
        block.exitSize = 1;
        block.shifts = [];
        block.wide = 0;
        for (i = 0; i < MAX_ROWS; i++) {
            row = rows[i] || [];
            if (whole && row.length) {
                row = joinFrom(row, 0);
            } else if (row.length > MAX_WORDS) {
                row = joinFrom(row, MAX_WORDS - 1);
            }
            filled = fillRow(block.rows[i], row, base, colours, edge);
            words = words.concat(filled.words);
            tall += filled.size * ROW_HEIGHT;
            widths.push(pixelWidth(row, base));
            block.wide = Math.max(block.wide, widths[i]);
            block.shifts.push(prefs.layout === "stack" && rows.length > 1 ? base * RAGGED[(i + turn) % RAGGED.length] : 0);
        }
        block.stack.style.width = Math.round(block.wide + 2 * STACK_PAD) + "px";
        for (i = 0; i < MAX_ROWS; i++) {
            row = Math.round(place === "left" ? 0 : (block.wide - widths[i]) / 2) + "px";
            block.rows[i].lines[0].style.marginLeft = block.rows[i].lines[1].style.marginLeft = row;
        }
        scatterSparks(block, tall);
        return words;
    }

    function speedFor(hold) {
        if (hold < RAPID_UNDER_SECONDS) {
            return "Rapid";
        }
        return hold < QUICK_UNDER_SECONDS ? "Quick" : "";
    }

    // ---- Moving lines ----

    // Hovering that never stops, so a line never looks pasted on.
    function motionAt(age) {
        var t = age * prefs.motionSpeed / 100;
        var size = prefs.motionSize / 100;
        var move = { x: 0, y: 0, roll: 0, turn: 0, nod: 0, scale: 1 };
        if (prefs.motion === "float") {
            move.x = 6 * Math.sin(t * 0.7) * size;
            move.y = -11 * Math.sin(t * 1.3) * size;
            move.roll = 0.8 * Math.sin(t * 0.9) * size;
            move.turn = 6 * Math.sin(t * 0.8 + 1) * size;
            move.nod = 5 * Math.sin(t * 1.3 + 0.6) * size;
        } else if (prefs.motion === "sway") {
            move.x = 9 * Math.sin(t * 1.2) * size;
            move.roll = 1.8 * Math.sin(t * 1.2) * size;
        } else if (prefs.motion === "breathe") {
            move.scale = 1 + 0.035 * Math.sin(t * 1.6) * size;
        }
        return move;
    }

    // The page sends how far the mouse has gone in all, so a message that gets lost does no harm.
    function onMouse(data) {
        var x = Number(data.x);
        var y = Number(data.y);
        var push = SPRINGS[prefs.mouseSpring] * MOUSE_PUSH;
        if (!isFinite(x) || !isFinite(y)) {
            return;
        }
        if (mouse.seen && moving && Math.abs(x - mouse.seen.x) < MOUSE_JUMP && Math.abs(y - mouse.seen.y) < MOUSE_JUMP) {
            mouse.speedX += (x - mouse.seen.x) * push;
            mouse.speedY += (y - mouse.seen.y) * push;
        }
        mouse.seen = { x: x, y: y };
    }

    // How far a line is pushed aside: nearly all of a small swing, and never more than the limit.
    function swayOf(swing) {
        var way = prefs.mouseWay === "behind" ? -1 : 1;
        return way * prefs.mouse / 100 * swing / (1 + Math.abs(swing) / SWAY_LIMIT);
    }

    function swingLines(now) {
        var pull = SPRINGS[prefs.mouseSpring];
        var time = now - mouse.at;
        var steps, step, i, ahead, part;
        if (time > 0.5 || time < 0) { // nothing was on screen for a while
            mouse.x = mouse.y = mouse.speedX = mouse.speedY = 0;
            mouse.trail = [];
            time = 0;
        }
        mouse.at = now;
        steps = Math.max(1, Math.ceil(time / 0.01));
        step = time / steps;
        for (i = 0; i < steps; i++) {
            mouse.speedX -= (pull * pull * mouse.x + 2 * DAMPING * pull * mouse.speedX) * step;
            mouse.speedY -= (pull * pull * mouse.y + 2 * DAMPING * pull * mouse.speedY) * step;
            mouse.x += mouse.speedX * step;
            mouse.y += mouse.speedY * step;
        }
        part = 1 - Math.exp(-TRAIL_SPEED * time);
        for (i = 0; i < MAX_ROWS; i++) {
            ahead = i ? mouse.trail[i - 1] : { x: swayOf(mouse.x), y: swayOf(mouse.y) };
            if (!mouse.trail[i]) {
                mouse.trail[i] = { x: 0, y: 0 };
            }
            mouse.trail[i].x += (ahead.x - mouse.trail[i].x) * part;
            mouse.trail[i].y += (ahead.y - mouse.trail[i].y) * part;
        }
    }

    function placeBlock(block, now) {
        var age = now - block.born;
        var left = 1 - Math.min(1, age / Math.max(1, block.hold));
        var move = motionAt(age);
        var x = move.x;
        var y = move.y + block.exitDown;
        var size = (move.scale * block.exitSize).toFixed(4);
        var z = 0;
        var turn = move.turn;
        var roll = move.roll;
        var swayX = swayOf(mouse.x);
        var swayY = 0.6 * swayOf(mouse.y);
        var nod = move.nod - swayY * 0.12;
        var out;
        x += swayX;
        y += swayY;
        turn += swayX * 0.12;
        roll += swayX * 0.04;
        if (block.place === "beside") {
            out = Math.min(Math.max(FOCAL * Math.tan(prefs.spread * Math.PI / 180), CLEAR + block.wide / 2), Math.max(CLEAR, EDGE - block.wide / 2));
            x += block.side * out;
            y += LIFT + block.height - prefs.height;
            z = (NEAR + (FAR - NEAR) * left * left) * prefs.depth / 100;
            turn -= block.side * prefs.spread * prefs.turn / 100;
            roll += block.tilt;
        } else if (block.place !== "preview") {
            y -= prefs.height;
        }
        block.anchor.style.transform = "translate3d(" + x.toFixed(1) + "px, " + y.toFixed(1) + "px, " + z.toFixed(1) + "px)" +
            " rotateX(" + nod.toFixed(2) + "deg) rotateY(" + turn.toFixed(2) + "deg) rotateZ(" + roll.toFixed(2) + "deg) scale3d(" + size + ", " + size + ", 1)";
        hoverRows(block, age, swayX, swayY);
    }

    // Puts each row at its ragged offset. While hovering, rows also bob a little, one after another,
    // and rows further down swing after the ones above.
    function hoverRows(block, age, swayX, swayY) {
        var size = prefs.motion === "float" ? prefs.motionSize / 100 : 0;
        var t = age * prefs.motionSpeed / 100;
        each(block.rows, function (row, i) {
            var trail = mouse.trail[i] || { x: swayX, y: swayY / 0.6 };
            row.panel.style.transform = "translate3d(" + (block.shifts[i] + 2.5 * Math.sin(t * 1.1 - i * 0.8) * size + trail.x - swayX).toFixed(1) + "px, " +
                (-3.5 * Math.sin(t * 1.9 - i * 0.9) * size + 0.6 * trail.y - swayY).toFixed(1) + "px, 0px)";
        });
    }

    // Brings in the letters, words and glows whose turn has come, and fades them all while the line leaves.
    function enterLine(block, now) {
        each(block.pieces, function (piece) {
            var time = now - block.born - piece.start;
            if (time < 0 || (block.leaving ? !piece.seen : piece.done)) {
                return;
            }
            if (!piece.done) {
                movePiece(piece, time);
            }
            piece.panel.style.opacity = Math.max(0.01, piece.lit * block.fade).toFixed(3);
        });
    }

    function movePiece(piece, time) {
        var from = piece.from;
        var left;
        if (!piece.seen) {
            piece.seen = true;
            if (piece.colour) {
                piece.panel.style.color = piece.colour;
                piece.panel.style.textShadow = piece.shadow;
                // Now that it can be seen, have it placed again. What one side gains the other loses, so the rest stay put.
                piece.panel.style.marginLeft = NUDGE - piece.pad + "px";
                piece.panel.style.marginRight = piece.gap - piece.pad - NUDGE + "px";
            }
        }
        piece.done = time >= piece.move && time >= piece.see;
        piece.lit = piece.full * Math.min(1, time / piece.see);
        if (from) {
            left = 1 - Math.min(1, time / piece.move); // of the way: 1 at the start, 0 on arrival
            left = piece.bounce ? left * left * ((BOUNCE + 1) * left - BOUNCE) : left * left;
            piece.panel.style.transform = moved(from[0] * left, from[1] * left, from[2] * left, from[3] * left, 1 + (from[4] - 1) * left);
            if (from[5]) {
                piece.panel.style.blur = piece.done ? "none" : "gaussian(" + (from[5] * left).toFixed(1) + "px)";
            }
        }
    }

    // Checks once per line that its letters stand in reading order, and says so in the game's log: the first few times they don't,
    // and a count now and then. Only places are logged, never the words.
    function checkPlaces(block) {
        var places = [];
        var wrong = false;
        if (block.checked || block.leaving) {
            return;
        }
        for (var i = 0; i < block.pieces.length; i++) {
            if (!block.pieces[i].done) {
                return;
            }
        }
        block.checked = true;
        each(block.rows, function (row) {
            var last = -Infinity;
            each(row.letters, function (label) {
                var at = label.actualxoffset;
                if (label.text !== "" && at !== undefined) {
                    wrong = wrong || at <= last || at > UNPLACED;
                    last = at;
                    places.push(at > UNPLACED ? "none" : Math.round(at));
                }
            });
            if (last > -Infinity) {
                places.push("/");
            }
        });
        reports.lines++;
        if (wrong) {
            reports.wrong++;
            if (reports.wrong <= MOST_REPORTS) {
                log("letters out of place: " + places.join(" "));
            }
        }
        if (places.length && (reports.lines === 1 || reports.lines % REPORT_EVERY === 0)) {
            log("lines checked: " + reports.lines + ", with letters out of place: " + reports.wrong);
        }
    }

    function moved(right, down, tip, spin, size) {
        size = Math.max(0.01, size).toFixed(3);
        return "translate3d(" + right.toFixed(1) + "px, " + down.toFixed(1) + "px, 0px) rotateX(" + tip.toFixed(1) + "deg) rotateZ(" + spin.toFixed(1) + "deg) scale3d(" + size + ", " + size + ", 1)";
    }

    // Moves a line on its way out, and empties it once it has gone. Its letters fade in enterLine.
    function leaveLine(block, now) {
        var gone = Math.min(1, (now - block.gone) / Math.min(prefs.exitTime / 1000, LEAVE_WITHIN[block.speed]));
        var exit = EXITS[block.exit];
        block.fade = 1 - gone;
        block.exitDown = exit[0] * gone;
        block.exitSize = 1 + (exit[1] - 1) * gone;
        if (gone >= 1) {
            emptyBlock(block);
        }
    }

    function emptyBlock(block) {
        block.place = "";
        block.pieces = [];
        each(block.rows, function (row) {
            fillRow(row, [], 0, {}, null);
        });
        block.sky.style.opacity = UNSEEN;
    }

    function moveStage(target, now) {
        var busy = false;
        var i, block;
        if (!target || !alive(target.holder)) {
            return false;
        }
        for (i = 0; i < target.blocks.length; i++) {
            block = target.blocks[i];
            if (block.place) {
                if (block.leaving) {
                    leaveLine(block, now);
                }
                placeBlock(block, now);
                enterLine(block, now);
                checkPlaces(block);
                busy = true;
            }
        }
        return busy;
    }

    // Runs every frame while a line is on screen, and stops when there are none.
    function moveLines() {
        var now = seconds();
        var busy;
        moving = false;
        if (!alive(context) || !alive(root)) {
            return;
        }
        swingLines(now);
        busy = moveStage(stage, now);
        busy = moveStage(preview, now) || busy;
        if (busy) {
            moving = true;
            $.Schedule(0.0, moveLines);
        }
    }

    function settle(target, block, hold) {
        var side = prefs.side === "left" ? -1 : prefs.side === "right" ? 1 : target.turn % 2 ? -1 : 1;
        block.place = target === preview ? "preview" : prefs.place;
        block.side = side;
        block.height = HEIGHTS[target.turn % HEIGHTS.length];
        block.tilt = TILTS[target.turn % TILTS.length];
        block.born = seconds();
        block.hold = hold;
        each(["lower", "top", "left"], function (place) {
            block.anchor.SetHasClass(PLACES[place], block.place === place);
        });
        if (moving) {
            placeBlock(block, block.born);
        } else {
            moveLines();
        }
    }

    // ---- Showing and hiding ----

    function hideLine(target, speed) {
        var block = target.blocks[target.active];
        target.count++;
        if (block) {
            block.leaving = true;
            block.panel.AddClass("Out"); // no look of its own: for seeing in a debugger which line is leaving
            block.gone = seconds();
            block.speed = speed || "";
            block.exit = prefs.exit;
            target.active = -1;
        }
    }

    // Runs fn later, unless another line or a hide came first.
    function whileCurrent(target, delay, fn) {
        var mine = target.count;
        $.Schedule(delay, function () {
            if (mine === target.count && alive(target.holder)) {
                fn();
            }
        });
    }

    // The places 0 to count - 1 in the order they should appear.
    function inOrder(count, order) {
        var places = [];
        var i, j, swap;
        for (i = 0; i < count; i++) {
            places.push(i);
        }
        if (order === "middle") {
            places.sort(function (a, b) {
                return Math.abs(a - (count - 1) / 2) - Math.abs(b - (count - 1) / 2) || a - b;
            });
        } else if (order === "random") {
            for (i = count - 1; i > 0; i--) {
                j = Math.floor(Math.random() * (i + 1));
                swap = places[i];
                places[i] = places[j];
                places[j] = swap;
            }
        }
        return places;
    }

    // Plans when each letter or word comes in, one after another across the whole line. A word's glow, which stays put,
    // waits until the word has arrived. The sparkles come after the first word.
    function planLine(block, words, hold, speed) {
        var byWord = prefs.write === "word";
        var fit = prefs[byWord ? "wordTiming" : "letterTiming"] === "fit";
        var gap = prefs[byWord ? "wordGap" : "letterGap"] / 1000;
        var entrance = ENTRANCES[prefs[byWord ? "wordEnter" : "enter"]];
        var from = entrance.from[TRAVELS.indexOf(prefs[byWord ? "wordTravel" : "letterTravel"])];
        var times = SPEEDS[prefs[byWord ? "wordFade" : "letterFade"]];
        var most = MOST_SPEEDS[speed] || [Infinity, Infinity];
        var move = Math.min(times[0] * (byWord ? WORDS_SLOWER : 1), most[0]);
        var see = entrance === ENTRANCES.fade ? move : Math.min(times[1], most[1]); // a fade has nothing else to show
        var pieces = [];
        var total = 0;
        var start = NEXT_FRAME_SECONDS;
        var step = 0;
        each(words, function (word) {
            word.done = 0;
            each(word.letters, function (label) {
                // Spread over a line, longer words get more of it.
                var share = fit && byWord ? 2 + widthOf(label.text) : 1;
                pieces.push({ label: label, word: word, share: share, gap: label === word.letters[word.letters.length - 1] ? word.gap : 0 });
                total += share;
            });
        });
        if (total) {
            step = fit ? hold * FIT_WITHIN / total : Math.min(gap, hold * WRITTEN_WITHIN / total);
        }
        each(inOrder(pieces.length, prefs[byWord ? "wordOrder" : "letterOrder"]), function (place) {
            var piece = pieces[place];
            piece.label.style.transform = moved(from[0], from[1], from[2], from[3], from[4]);
            piece.label.style.blur = "none";
            block.pieces.push({ panel: piece.label, start: start, move: move, see: see, full: 1, from: from, bounce: entrance.bounce, pad: LETTER_PAD, gap: piece.gap, colour: piece.word.colour, shadow: piece.word.shadow });
            piece.word.done = start + move;
            start += step * piece.share;
        });
        each(GLOWS[prefs.glow] ? words : [], function (word) {
            block.pieces.push({ panel: word.glow, start: word.done, move: 0, see: GLOW_SECONDS, full: GLOWS[prefs.glow], pad: GLOW_PAD, gap: word.gap, colour: word.glowColour, shadow: "none" });
        });
        block.sky.style.opacity = UNSEEN;
        block.pieces.push({ panel: block.sky, start: NEXT_FRAME_SECONDS + move, move: 0, see: GLOW_SECONDS, full: 1 });
    }

    function showPiece(target, text, hue, hold) {
        var speed = speedFor(hold);
        var stay = Math.min(hold, prefs.stay);
        var block;

        // The old line must be gone before its block is needed again, so its speed depends on the new line.
        hideLine(target, speed);
        target.active = target.lastUsed = 1 - target.lastUsed;
        block = target.blocks[target.active];
        planLine(block, fillBlock(block, text, hue, target.scale, target.turn, target === preview ? "preview" : prefs.place), stay, speed);
        settle(target, block, stay);
        // The next line normally ends this one. It also ends by itself after the longest time you allow,
        // or if the page or player dies partway through.
        whileCurrent(target, stay < hold ? stay : hold + GRACE_SECONDS, function () {
            hideLine(target);
        });
    }

    // One word at a time: the words share the line's time, longer words a little more of it.
    function showWords(target, words, hue, hold) {
        var total = 0;
        var i = 0;
        each(words, function (word) {
            total += 3 + widthOf(word.text);
        });
        function next() {
            var word = words[i];
            var time = hold * (3 + widthOf(word.text)) / total;
            i++;
            showPiece(target, word.text, hue, time);
            if (i < words.length) {
                whileCurrent(target, time, next);
            }
        }
        next();
    }

    function showLine(target, text, hue, hold) {
        var words = prefs.layout === "word" ? splitWords(text) : [];
        if (!(hold >= 0 && hold <= MAX_HOLD_SECONDS)) {
            hold = MAX_HOLD_SECONDS;
        }
        target.turn++;
        if (words.length > 1 && !RIGHT_TO_LEFT.test(text)) {
            showWords(target, words, hue, hold);
        } else {
            showPiece(target, text, hue, hold);
        }
    }

    // ---- Song title ----

    function buildCard() {
        var panel = newPanel("Panel", root, "DLLyricsCard");
        var bar;
        card = { panel: panel, title: newPanel("Label", panel, "DLLyricsCardTitle"), artist: newPanel("Label", panel, "DLLyricsCardArtist"), count: 0, key: "" };
        bar = newPanel("Panel", panel, "DLLyricsCardBar");
        card.fill = newPanel("Panel", bar, "DLLyricsCardFill");
    }

    function updateCard() {
        var on = !!song && song.playing && prefs.show && prefs.card !== "off" && song.title !== "";
        var key = song ? song.artist + "|" + song.title : "";
        var isNew = on && key !== card.key;
        var mine;
        card.count++;
        if (!on || (prefs.card === "start" && !isNew)) {
            if (!on || seconds() > card.until) {
                card.panel.RemoveClass("Shown");
            } else {
                tickCard(card.count);
            }
            return;
        }
        card.key = key;
        card.until = prefs.card === "always" ? Infinity : seconds() + CARD_SECONDS;
        card.title.text = song.title;
        card.artist.text = song.artist;
        mine = palette(song.hue);
        card.title.style.color = mine.text;
        card.fill.style.backgroundColor = mine.glow;
        card.panel.SetHasClass("OnRight", prefs.cardPlace === "right");
        card.panel.SetHasClass("AtMiddle", prefs.cardPlace !== "topleft");
        card.panel.AddClass("Shown");
        tickCard(card.count);
    }

    function tickCard(mine) {
        var done;
        if (mine !== card.count || !alive(card.panel) || !song) {
            return;
        }
        if (seconds() > card.until) {
            card.panel.RemoveClass("Shown");
            return;
        }
        done = song.length > 0 ? (song.at / 1000 + seconds() - song.since) / (song.length / 1000) : 0;
        card.fill.style.width = (100 * Math.max(0, Math.min(1, done))).toFixed(1) + "%";
        $.Schedule(1.0, function () {
            tickCard(mine);
        });
    }

    // ---- Preferences ----

    function applyPrefs() {
        applyLook(stage);
        if (preview) {
            applyLook(preview);
        }
        if (!prefs.show) {
            hideLine(stage);
        }
        card.key = prefs.card === "always" ? "" : card.key;
        updateCard();
    }

    function tellPage(message) {
        messageCount++;
        message.n = messageCount;
        bridge.SetURL(BRIDGE_URL + "#" + encodeURIComponent(JSON.stringify(message)));
    }

    // Called by the menu. Saving waits a moment, so holding a button down doesn't save every step.
    function changePrefs(next, nextSongSync) {
        var mine;
        prefs = shared.complete(next);
        songSync = nextSongSync;
        applyPrefs();
        mine = ++saveCount;
        $.Schedule(SAVE_AFTER_SECONDS, function () {
            if (mine === saveCount && alive(bridge) && bridgeReady) {
                tellPage({ prefs: prefs, songSync: songSync });
            }
        });
    }

    // ---- Messages from the page ----

    function parseTitle(title) {
        var match = typeof title === "string" ? /^([A-Z0-9]+)\|(\d+)\|(\w+)\|(\{[\s\S]*\})$/.exec(title) : null;
        if (!match || match[1] !== FORMAT) {
            return null;
        }
        try {
            return { kind: match[3], data: JSON.parse(match[4]) };
        } catch (error) {
            log("could not read a message: " + error);
            return null;
        }
    }

    // Album colours arrive as one of 12 steps round the colour wheel.
    function degreesOf(hue) {
        return typeof hue === "number" && hue >= 0 && hue < 12 ? hue * 30 : null;
    }

    function asText(value) {
        return typeof value === "string" ? value : "";
    }

    function onTitle(panel, title) {
        var message, data;
        if (panel !== bridge || !alive(root) || title === lastTitle) {
            return;
        }
        message = parseTitle(title);
        if (!message) {
            return;
        }
        data = message.data;
        lastTitle = title;
        if (message.kind === "mouse") { // many a second, so nothing else is done for these
            onMouse(data);
            return;
        }
        if (!bridgeReady) {
            bridgeReady = true;
            log("bridge page connected");
        }
        if (message.kind === "prefs") {
            saveCount++; // what the page has is newer than anything still waiting here
            prefs = shared.load(data.prefs);
            songSync = typeof data.songSync === "number" ? data.songSync : 0;
            applyPrefs();
            if (!data.prefs || data.prefs.mouse === undefined) { // the page only passes on the mouse once it knows it is wanted
                tellPage({ prefs: prefs, songSync: songSync });
            }
        } else if (message.kind === "song") {
            song = { title: asText(data.title), artist: asText(data.artist), length: Number(data.length) || 0, at: Number(data.at) || 0, hue: degreesOf(data.hue), playing: data.playing === true, since: seconds() };
            updateCard();
        } else if (message.kind === "show" && asText(data.text)) {
            if (lastReason !== "") {
                lastReason = "";
                log("receiving lines");
            }
            if (prefs.show) {
                showLine(stage, data.text, degreesOf(data.hue), Number(data.hold) / 1000);
            }
        } else if (message.kind === "hide") {
            if (asText(data.text) !== lastReason) {
                lastReason = asText(data.text);
                log("hidden: " + lastReason);
            }
            if (lastReason.indexOf("no player") === 0) {
                song = null;
                updateCard();
            }
            hideLine(stage);
        }
        if (menu) {
            menu.refresh();
        }
    }

    // For the menu, in plain words.
    function status() {
        if (!bridgeReady) {
            return { ok: false, text: "Connecting\u2026" };
        }
        if (lastReason.indexOf("no player") === 0 || lastReason.indexOf("starting") === 0) {
            return { ok: false, player: false, text: "Lyric Lock Player isn't running" };
        }
        if (!song || !song.title) {
            return { ok: true, text: "Play a song to see its lyrics" };
        }
        return { ok: true, text: song.title + "  \u2022  " + song.artist + (lastReason === "no lyrics" ? "  (no synced lyrics)" : "") };
    }

    function buildBridge() {
        bridge = $.CreatePanel("CitadelHTMLPanel", root, BRIDGE_ID);
        bridge.hittest = false;
        bridgeReady = false;
        bridgeWait = 0;
        lastTitle = "";
        $.RegisterEventHandler("HTMLTitle", bridge, onTitle);
        bridge.SetURL(BRIDGE_URL);
        log("loading " + BRIDGE_URL);
    }

    // Covers a page that failed to load, for example with no internet at launch. Once loaded it retries by itself.
    function watchBridge() {
        if (!alive(bridge)) {
            buildBridge();
            return;
        }
        if (bridgeReady) {
            return;
        }
        bridgeWait += WATCH_SECONDS;
        if (bridgeWait >= RELOAD_SECONDS) {
            bridgeWait = 0;
            log("no answer from the bridge page, loading it again");
            bridge.SetURL(BRIDGE_URL);
        }
    }

    // The game makes its Escape menu after loading this script, so this is tried again until the menu is there.
    // The lyrics work without it, so a problem here must not stop them.
    function ensureMenu(core) {
        var hud, escape;
        if (menuFailed || (menu && menu.isAlive())) {
            return;
        }
        hud = core.GetParent();
        escape = alive(hud) ? hud.FindChildTraverse("EscapeMenu") : null;
        if (!alive(escape) || !alive(escape.FindChildTraverse("SubOptions"))) {
            menuWait += WATCH_SECONDS;
            if (menuWait === MENU_WARN_SECONDS) {
                log("the Escape menu still isn't there, so no options menu yet");
            }
            return;
        }
        try {
            buildMenu(escape);
        } catch (error) {
            menuFailed = true;
            menu = null;
            preview = null;
            log("menu failed: " + error);
        }
    }

    function buildMenu(escape) {
        menu = shared.createMenu({
            context: context,
            escape: escape,
            log: log,
            status: status,
            read: function () {
                return { prefs: prefs, songSync: songSync, hasSong: !!song && song.title !== "" };
            },
            change: changePrefs,
            swatch: function (hue) {
                return hsl(hue, 1, 0.6);
            },
            buildPreview: function (parent) {
                preview = buildStage(parent, "Preview", 1.15);
                applyLook(preview);
            },
            showPreview: function (text, hold) {
                showLine(preview, text, song ? song.hue : 270, hold);
            },
            hidePreview: function () {
                hideLine(preview);
            }
        });
    }

    function build(core) {
        var anchor;

        removeStale(context);
        removeStale(core);

        // Created here first so it keeps this layout's stylesheet, then moved out of the low-health panel.
        root = $.CreatePanel("Panel", context, ROOT_ID);
        root.hittest = false;
        root.hittestchildren = false;
        stage = buildStage(root, "Hud", 1);
        buildCard();

        // The page only runs while its panel is drawn, so it is made tiny and faint in the CSS, not hidden.
        buildBridge();
        applyPrefs();

        root.SetParent(core);

        // First in line means drawn under the rest of the HUD, the shop and menus.
        anchor = core.FindChildTraverse("gameplay_hud");
        if (alive(anchor) && anchor.GetParent() === core) {
            core.MoveChildBefore(root, anchor);
            log("label ready, placed under gameplay_hud");
        } else {
            log("label ready, gameplay_hud not found so left on top");
        }
    }

    function tick() {
        var core;
        if (!alive(context)) {
            if (alive(root)) {
                root.DeleteAsync(0);
            }
            if (menu) {
                menu.remove();
            }
            return;
        }
        if (alive(root)) {
            watchBridge();
            ensureMenu(root.GetParent());
            $.Schedule(WATCH_SECONDS, tick);
            return;
        }
        core = findHudCore();
        if (core) {
            try {
                build(core);
            } catch (error) {
                log("build failed: " + error);
            }
            $.Schedule(WATCH_SECONDS, tick);
            return;
        }
        if (!waitingLogged) {
            waitingLogged = true;
            log("waiting for the main HUD");
        }
        $.Schedule(RETRY_SECONDS, tick);
    }

    log("script loaded");
    tick();
})();
