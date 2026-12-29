// Follow Scene - Max for Live engine (v8)
// Watches the clip playing on the device's guide track and fires the next
// scene (or the current scene again) shortly before that clip ends.

inlets = 3;  // 0 = Follow Action (0 Again / 1 Next), 1 = init bang, 2 = device enabled
outlets = 1; // status text for the display comment

var POLL_MS = 25;
var IDLE_POLL_MS = 150;
var MIN_TRIGGER_MS = 60;
var MAX_TRIGGER_MS = 400;
var ACTION_AGAIN = 0;
var ACTION_NEXT = 1;

var initialized = false;
var deviceEnabled = true;
var song = null;
var track = null;
var trackIndex = -1;
var sceneCount = 0;
var action = ACTION_NEXT;

// Auto pre-roll: poll period + measured tick jitter + measured fire() call time + safety.
var jitterPeak = 0;
var firePeak = 0;
var lastTickWall = 0;
var currentInterval = POLL_MS;
var taskRunning = false;
var tickCount = 0;
var gridBeats = 0;
var lastTempo = 120;

var currentSlot = -2;
var clipAPI = null;
var lastPos = -1;
var fired = false;
var lastStatus = "";
var lastError = "";
var task = null;

function num(v) {
    if (Array.isArray(v)) v = v[0];
    if (v === undefined || v === null || v === "") return NaN;
    var n = Number(v);
    return isFinite(n) ? n : NaN;
}

function apiId(api) {
    if (!api || api.id === undefined || api.id === null) return "0";
    return String(api.id);
}

function apiValid(api) {
    if (!api) return false;
    try {
        var v = num(api.valid);
        if (isFinite(v)) return v > 0;
    } catch (e) {}
    return apiId(api) !== "0";
}

function getNumber(api, prop) {
    if (!apiValid(api)) return NaN;
    try { return num(api.get(prop)); } catch (e) { return NaN; }
}

function getCount(api, prop) {
    if (!apiValid(api)) return NaN;
    try { return num(api.getcount(prop)); } catch (e) { return NaN; }
}

function messageOf(e) {
    if (e && e.message) return e.message;
    return String(e);
}

function actionLabel() {
    return action === ACTION_NEXT ? "Next" : "Again";
}

function setStatus() {
    var parts = [];
    for (var i = 0; i < arguments.length; i++) parts.push(String(arguments[i]));
    var key = parts.join(" ");
    if (key === lastStatus) return;
    lastStatus = key;
    if (key.indexOf("Error -") !== 0) lastError = "";
    outlet(0, "set", key);
}

function reportError(msg) {
    if (msg === lastError) return;
    lastError = msg;
    post("Follow Scene error: " + msg + "\n");
    setStatus("Error -", msg);
}

function sanitizeAction(v) {
    var n = num(v);
    if (!isFinite(n)) return;
    var next = n >= 0.5 ? ACTION_NEXT : ACTION_AGAIN;
    if (next !== action) {
        action = next;
        // let the player hear the new choice on the clip that is already playing
        fired = false;
    }
}

function handleValue(v) {
    if (inlet === 0) {
        sanitizeAction(v);
    } else if (inlet === 2) {
        var n = num(v);
        if (isFinite(n)) setEnabled(n >= 0.5);
    }
}

function msg_int(v) { handleValue(v); }
function msg_float(v) { handleValue(v); }

function bang() {
    try {
        init();
    } catch (e) {
        reportError("init: " + messageOf(e));
    }
}

function init() {
    if (initialized) return;
    song = new LiveAPI(null, "live_set");
    initializeState();
    resolveTrack();
    refreshGrid();
    if (!task) {
        task = new Task(tick, this);
        task.interval = currentInterval;
    }
    initialized = true;
    startTask();
    setStatus(deviceEnabled ? "Ready" : "Disabled");
}

function startTask() {
    if (!task || taskRunning || !deviceEnabled || !initialized) return;
    task.interval = currentInterval;
    lastTickWall = 0;
    task.repeat();
    taskRunning = true;
}

function stopTask() {
    if (task && taskRunning) {
        task.cancel();
        taskRunning = false;
    }
}

function setEnabled(on) {
    if (on === deviceEnabled) return;
    deviceEnabled = on;
    if (!initialized) return;
    if (on) {
        startTask();
        setStatus("Ready");
    } else {
        stopTask();
        setStatus("Disabled");
    }
}

function setPollInterval(ms) {
    if (currentInterval === ms) return;
    currentInterval = ms;
    if (task) task.interval = ms;
}

function free() {
    stopTask();
    task = null;
    initialized = false;
}

// Separate from init() so the pure state reset can be tested without Max.
function initializeState() {
    trackIndex = -1;
    sceneCount = 0;
    currentSlot = -2;
    clipAPI = null;
    lastPos = -1;
    fired = false;
    lastStatus = "";
    lastError = "";
    jitterPeak = 0;
    firePeak = 0;
    lastTickWall = 0;
    currentInterval = POLL_MS;
    tickCount = 0;
    gridBeats = 0;
    lastTempo = 120;
    refreshSceneCount();
}

function refreshSceneCount() {
    var n = getCount(song, "scenes");
    sceneCount = isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

function quantizationBeats(q, sigNum, sigDen) {
    if (!(sigNum > 0)) sigNum = 4;
    if (!(sigDen > 0)) sigDen = 4;
    var bar = 4 * sigNum / sigDen;
    switch (q) {
        case 1: return 8 * bar;
        case 2: return 4 * bar;
        case 3: return 2 * bar;
        case 4: return bar;
        case 5: return 2;
        case 6: return 4 / 3;
        case 7: return 1;
        case 8: return 2 / 3;
        case 9: return 0.5;
        case 10: return 1 / 3;
        case 11: return 0.25;
        case 12: return 1 / 6;
        case 13: return 0.125;
        default: return 0;
    }
}

function refreshGrid() {
    var q = getNumber(song, "clip_trigger_quantization");
    if (!isFinite(q)) {
        gridBeats = 0;
        return;
    }
    var sn = getNumber(song, "signature_numerator");
    var sd = getNumber(song, "signature_denominator");
    gridBeats = quantizationBeats(Math.floor(q), sn, sd);
}

// Resolve the owning track from the device's canonical parent path. Works
// whether the device sits directly on a track or inside a rack/chain.
function resolveTrack() {
    var parent = new LiveAPI(null, "live_set this_device canonical_parent");
    if (!apiValid(parent)) {
        trackIndex = -1;
        track = null;
        return false;
    }
    var path = "";
    try { path = String(parent.unquotedpath || ""); } catch (e) { path = ""; }
    if (!path) {
        try { path = String(parent.path || ""); } catch (e) { path = ""; }
    }
    path = path.replace(/["']/g, "");
    var match = path.match(/live_set tracks (\d+)/);
    if (!match) {
        trackIndex = -1;
        track = null;
        return false;
    }
    trackIndex = parseInt(match[1], 10);
    var candidate = new LiveAPI(null, "live_set tracks " + trackIndex);
    if (!apiValid(candidate)) {
        trackIndex = -1;
        track = null;
        return false;
    }
    track = candidate;
    return true;
}

function openClip(slot) {
    if (slot < 0 || slot >= sceneCount) {
        setStatus("Scene not found");
        return null;
    }
    if (trackIndex < 0 || !track || !apiValid(track)) {
        if (!resolveTrack()) {
            setStatus("Place device on a track");
            return null;
        }
    }
    var path = "live_set tracks " + trackIndex + " clip_slots " + slot + " clip";
    var api = new LiveAPI(null, path);
    if (!apiValid(api)) {
        setStatus("No clip");
        return null;
    }
    return api;
}

function enterSlot(slot) {
    currentSlot = slot;
    clipAPI = null;
    lastPos = -1;
    fired = false;
    refreshSceneCount();
    refreshGrid();
    resolveTrack();
    setStatus("Scene", String(slot + 1), "-", actionLabel());
}

function autoTriggerMs() {
    var base = POLL_MS + jitterPeak + firePeak + 20;
    var margin = Math.max(MIN_TRIGGER_MS, Math.min(MAX_TRIGGER_MS, base));
    if (gridBeats > 0 && lastTempo > 0) {
        // Never let the pre-roll reach the previous launch-quantization boundary.
        var gridMs = gridBeats * 60000 / lastTempo;
        var gridCap = Math.max(10, Math.min(MAX_TRIGGER_MS, gridMs * 0.75));
        if (margin > gridCap) margin = gridCap;
    }
    return margin;
}

function tick() {
    if (!initialized || !deviceEnabled) return;
    try {
        var now = Date.now();
        if (lastTickWall > 0) {
            var jitter = now - lastTickWall - currentInterval;
            if (jitter > 0) {
                // ignore multi-second stalls (device suspended, etc.)
                jitter = Math.min(jitter, 500);
                jitterPeak = Math.max(jitter, jitterPeak * 0.99);
            } else {
                jitterPeak *= 0.99;
            }
        }
        lastTickWall = now;

        if (!song || !apiValid(song)) {
            setPollInterval(IDLE_POLL_MS);
            return;
        }

        tickCount++;
        if (tickCount % 20 === 0) refreshGrid();

        if (!track || !apiValid(track)) {
            if (!resolveTrack()) {
                setPollInterval(IDLE_POLL_MS);
                setStatus("Place device on a track");
                return;
            }
        }

        var slot = getNumber(track, "playing_slot_index");
        if (!isFinite(slot) || slot < 0) {
            setPollInterval(IDLE_POLL_MS);
            if (currentSlot !== -1) {
                currentSlot = -1;
                clipAPI = null;
                lastPos = -1;
                fired = false;
                setStatus("Ready");
            }
            return;
        }
        slot = Math.floor(slot);
        setPollInterval(POLL_MS);

        if (slot !== currentSlot) enterSlot(slot);
        if (!clipAPI) {
            clipAPI = openClip(slot);
            if (!clipAPI) return;
        }
        if (!apiValid(clipAPI)) {
            clipAPI = null;
            currentSlot = -2;
            setPollInterval(IDLE_POLL_MS);
            setStatus("No clip");
            return;
        }

        var pos = getNumber(clipAPI, "playing_position");
        var end = getNumber(clipAPI, "loop_end");
        if (!isFinite(pos) || !isFinite(end)) return;
        if (pos < lastPos - 0.0001) fired = false;
        lastPos = pos;

        // MIDI and warped audio report beats; unwarped audio reports seconds.
        var useBeats = false;
        if (getNumber(clipAPI, "is_midi_clip") === 1) {
            useBeats = true;
        } else {
            useBeats = (getNumber(clipAPI, "warping") === 1);
        }

        var tempo = getNumber(song, "tempo");
        if (!(tempo > 0)) tempo = 120;
        lastTempo = tempo;

        var remainingMs;
        if (useBeats) {
            remainingMs = (end - pos) * 60000 / tempo;
        } else {
            remainingMs = (end - pos) * 1000;
        }

        if (!fired) {
            var sec = Math.max(0, remainingMs) / 1000;
            var secText = (Math.round(sec * 10) / 10).toFixed(1) + "s";
            setStatus("Scene", String(slot + 1), "-", actionLabel(), "in", secText);
            if (remainingMs <= autoTriggerMs()) {
                fireFollow(slot);
            }
        }
    } catch (e) {
        reportError(messageOf(e));
        setPollInterval(IDLE_POLL_MS);
    }
}

function fireFollow(slot) {
    refreshSceneCount();
    refreshGrid();
    var target = action === ACTION_NEXT ? slot + 1 : slot;
    fired = true;
    if (target < 0 || target >= sceneCount) {
        setStatus("Last scene");
        return;
    }
    var scene = new LiveAPI(null, "live_set scenes " + target);
    if (!apiValid(scene)) {
        setStatus("Scene not found");
        return;
    }
    var t0 = Date.now();
    scene.call("fire");
    var callMs = Math.max(0, Date.now() - t0);
    firePeak = Math.max(callMs, firePeak * 0.99);
    setStatus("Fired", actionLabel(), "-", "scene", String(target + 1),
        "-", String(Math.round(autoTriggerMs())), "ms");
}
