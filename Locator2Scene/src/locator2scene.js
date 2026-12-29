// Locator2Scene - Max for Live engine (v8)
// Creates one Session View scene per Arrangement locator.
// Scene name: "<Locator Name> (<bars>)" where bars run to the next locator.

inlets = 2;  // 0 = Create Scenes, 1 = init
outlets = 1; // status text for the display comment

var initialized = false;
var lastStatus = "";
var lastError = "";
var createTask = null;
var createPending = false;
var PREVIEW_CHARS = 60;

function num(v) {
    if (Array.isArray(v)) v = v[0];
    if (v === undefined || v === null || v === "") return NaN;
    var n = Number(v);
    return isFinite(n) ? n : NaN;
}

function str(v) {
    if (Array.isArray(v)) v = v[0];
    if (v === undefined || v === null) return "";
    return String(v);
}

function apiValid(api) {
    if (!api) return false;
    try {
        var v = num(api.valid);
        if (isFinite(v)) return v > 0;
    } catch (e) {}
    var id = api.id;
    if (id === undefined || id === null) return false;
    return String(id) !== "0";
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

function setStatus() {
    var parts = [];
    for (var i = 0; i < arguments.length; i++) {
        var part = String(arguments[i]);
        if (part) parts.push(part);
    }
    var key = parts.join(" ");
    if (key === lastStatus) return;
    lastStatus = key;
    if (key.indexOf("Error -") !== 0) lastError = "";
    outlet(0, "set", key);
}

function reportError(msg) {
    if (msg === lastError) return;
    lastError = msg;
    post("Locator2Scene error: " + msg + "\n");
    setStatus("Error -", msg);
}

function locatorPreview() {
    var song = new LiveAPI(null, "live_set");
    if (!apiValid(song)) return "Ready";
    var nCues = getCount(song, "cue_points");
    if (!(nCues > 0)) return "No locators";
    var cues = sortedCues(song, nCues);
    var names = cues.names;
    if (!names.length) return "No locators";
    var text = "Locators (" + names.length + "): ";
    var shown = 0;
    for (var i = 0; i < names.length; i++) {
        var name = names[i].replace(/\s+$/, "") || ("Scene " + (i + 1));
        var add = (shown ? ", " : "") + name;
        var remaining = names.length - i - 1;
        var suffix = remaining > 0 ? " +" + remaining + " more" : "";
        if (shown > 0 && text.length + add.length + suffix.length > PREVIEW_CHARS) break;
        text += add;
        shown++;
    }
    remaining = names.length - shown;
    if (remaining > 0) text += " +" + remaining + " more";
    return text;
}

function init() {
    if (initialized) return;
    initialized = true;
    setStatus(locatorPreview());
}

function bang() {
    if (inlet === 1) {
        init();
    } else if (inlet === 0) {
        createScenes();
    }
}

function msg_int(v) {
    var n = num(v);
    if (!isFinite(n)) return;
    if (inlet === 0) {
        if (n >= 0.5) requestCreateScenes();
    } else if (inlet === 1) {
        init();
    }
}

function msg_float(v) {
    msg_int(v);
}

function sortedCues(song, nCues) {
    var cues = [];
    for (var i = 0; i < nCues; i++) {
        var cue = new LiveAPI(null, "live_set cue_points " + i);
        if (!apiValid(cue)) continue;
        cues.push({
            t: getNumber(cue, "time"),
            n: str(cue.get("name"))
        });
    }
    cues.sort(function (a, b) { return a.t - b.t; });
    var times = [], names = [];
    for (i = 0; i < cues.length; i++) {
        if (!isFinite(cues[i].t)) continue;
        times.push(cues[i].t);
        names.push(cues[i].n);
    }
    return { times: times, names: names };
}

function trySet(obj, prop, val) {
    try { obj.set(prop, val); return true; } catch (e) { return false; }
}

function requestCreateScenes() {
    if (createPending) return;
    if (!initialized) init();
    createPending = true;
    setStatus("Creating scenes...");
    createTask = new Task(runCreateTask, this);
    createTask.interval = 50;
    createTask.schedule();
}

function runCreateTask() {
    createPending = false;
    createTask = null;
    createScenes();
}

function createScenes() {
    if (!initialized) init();
    try {
        var song = new LiveAPI(null, "live_set");
        if (!apiValid(song)) {
            reportError("live_set not available");
            return;
        }
        var nCues = getCount(song, "cue_points");
        if (!(nCues > 0)) {
            setStatus("No locators");
            return;
        }

        var cues = sortedCues(song, nCues);
        var times = cues.times;
        var names = cues.names;
        if (!times.length) {
            setStatus("No locators");
            return;
        }

        var songEnd = getNumber(song, "song_length");
        if (!isFinite(songEnd)) songEnd = 0;
        var tempo = getNumber(song, "tempo");
        if (!isFinite(tempo)) tempo = 120;
        var sigNum = Math.round(getNumber(song, "signature_numerator"));
        var sigDen = Math.round(getNumber(song, "signature_denominator"));
        if (!(sigNum > 0)) sigNum = 4;
        if (!(sigDen > 0)) sigDen = 4;
        var beatsPerBar = sigNum * 4.0 / sigDen;

        setStatus("Creating scenes...");

        var nScenes = getCount(song, "scenes");
        if (!isFinite(nScenes) || nScenes < 0) nScenes = 0;
        var created = 0;
        while (nScenes < times.length) {
            song.call("create_scene", -1);
            nScenes = getCount(song, "scenes");
            if (!isFinite(nScenes) || nScenes < 0) nScenes = 0;
            created++;
            if (created > 1000) {
                reportError("scene creation did not finish");
                return;
            }
        }

        var tempoFail = 0;
        var sigFail = 0;
        for (var j = 0; j < times.length; j++) {
            var scene = new LiveAPI(null, "live_set scenes " + j);
            if (!apiValid(scene)) continue;
            var next = (j + 1 < times.length) ? times[j + 1] : songEnd;
            var bars = Math.max(0, Math.round((next - times[j]) / beatsPerBar));
            var name = names[j].replace(/\s+$/, "") || ("Scene " + (j + 1));
            scene.set("name", name + " (" + bars + ")");
            if (!trySet(scene, "tempo", tempo)) tempoFail++;
            if (!trySet(scene, "signature_numerator", sigNum) ||
                !trySet(scene, "signature_denominator", sigDen)) sigFail++;
        }

        var extra = nScenes - times.length;
        var tempoText = (Math.round(tempo * 100) / 100) + " BPM";
        setStatus("Done -", times.length, "scenes", "(" + created + " new" +
            (extra > 0 ? ", " + extra + " extra" : "") + ") -",
            tempoText + ",", sigNum + "/" + sigDen,
            (tempoFail ? "- tempo errors: " + tempoFail : ""),
            (sigFail ? "- signature errors: " + sigFail : ""));
    } catch (e) {
        reportError(messageOf(e));
    }
}
