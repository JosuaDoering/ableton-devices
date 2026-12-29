const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(
  path.join(__dirname, "..", "src", "follow_scene.js"),
  "utf8"
);

function createHarness() {
  const state = {
    tempo: 120,
    scenes: 5,
    tracks: [10],
    ownTrackId: 10,
    canonicalParentPath: "live_set tracks 0",
    clip_trigger_quantization: 4, // 1 bar
    signature_numerator: 4,
    signature_denominator: 4,
    now: 0,
    playingSlot: -1,
    clips: {},
    fired: [],
    constructedPaths: [],
  };
  const outputs = [];
  const logs = [];
  let lastTask = null;

  class FakeTask {
    constructor(callback, context) {
      this.callback = callback;
      this.context = context;
      this.interval = 0;
      this.scheduled = false;
      this.repeating = false;
      lastTask = this;
    }
    schedule() {
      this.scheduled = true;
    }
    repeat() {
      this.repeating = true;
      this.scheduled = true;
    }
    cancel() {
      this.scheduled = false;
      this.repeating = false;
    }
    run() {
      this.callback.call(this.context);
    }
  }

  class FakeLiveAPI {
    constructor(_callback, apiPath) {
      this.path = apiPath;
      state.constructedPaths.push(apiPath);
      this.id = "0";

      if (apiPath === "live_set") this.id = "1";
      else if (apiPath === "live_set this_device canonical_parent") {
        this.id = String(state.ownTrackId);
        this.unquotedpath = state.canonicalParentPath;
      } else if (/^live_set tracks (\d+)$/.test(apiPath)) {
        const index = Number(apiPath.match(/\d+$/)[0]);
        this.trackIndex = index;
        this.id = index < state.tracks.length ? String(state.tracks[index]) : "0";
      } else if (/^live_set tracks (\d+) clip_slots (\d+) clip$/.test(apiPath)) {
        const [, , slot] = apiPath.match(/tracks (\d+) clip_slots (\d+)/);
        this.slot = Number(slot);
        this.id = state.clips[this.slot] ? "500" : "0";
      } else if (/^live_set scenes (\d+)$/.test(apiPath)) {
        this.sceneIndex = Number(apiPath.match(/\d+$/)[0]);
        this.id = String(1000 + this.sceneIndex);
      } else {
        throw new Error("unexpected LiveAPI path: " + apiPath);
      }
      const self = this;
      if (/clip$/.test(apiPath)) {
        Object.defineProperty(this, "valid", {
          get() { return state.clips[self.slot] ? 1 : 0; },
        });
      } else {
        this.valid = this.id === "0" ? 0 : 1;
      }
    }
    get(property) {
      if (this.path === "live_set") {
        if (property === "tempo") return state.tempo;
        if (property === "clip_trigger_quantization") return state.clip_trigger_quantization;
        if (property === "signature_numerator") return state.signature_numerator;
        if (property === "signature_denominator") return state.signature_denominator;
        throw new Error("unexpected song.get: " + property);
      }
      if (/^live_set tracks \d+$/.test(this.path)) {
        if (property === "playing_slot_index") return state.playingSlot;
        throw new Error("unexpected track.get: " + property);
      }
      if (/clip$/.test(this.path)) {
        const clip = state.clips[this.slot];
        if (!clip) throw new Error("clip missing");
        if (property in clip) return clip[property];
        throw new Error("unexpected clip.get: " + property);
      }
      throw new Error("unexpected get on " + this.path);
    }
    getcount(child) {
      if (this.path === "live_set") {
        if (child === "scenes") return state.scenes;
        if (child === "tracks") return state.tracks.length;
      }
      throw new Error("unexpected getcount: " + this.path + " " + child);
    }
    call(fn) {
      if (this.path === "live_set" || /^live_set scenes \d+$/.test(this.path)) {
        if (fn === "fire") {
          state.fired.push(this.sceneIndex);
          return;
        }
      }
      throw new Error("unexpected call: " + fn);
    }
  }

  const context = {
    LiveAPI: FakeLiveAPI,
    Task: FakeTask,
    post: (...args) => logs.push(args.join("")),
    outlet: (index, ...args) => outputs.push({ index, args }),
    console,
    Math,
    Number,
    String,
    Array,
    isFinite,
    Date: { now: () => state.now },
    inlet: 0,
  };
  vm.createContext(context);
  vm.runInContext(source, context);

  function setInlet(n) { context.inlet = n; }
  function tick(advance) {
    assert(lastTask && lastTask.repeating, "Task must repeat, not run once");
    state.now += advance === undefined ? 25 : advance;
    lastTask.run();
  }
  function status() {
    for (let i = outputs.length - 1; i >= 0; i--) {
      if (outputs[i].args[0] === "set") return outputs[i].args[1];
    }
    return "";
  }
  function setAction(next) {
    setInlet(0);
    context.msg_int(next ? 1 : 0);
  }
  function init() {
    setInlet(2);
    context.bang();
  }
  function setClip(slot, props) {
    state.clips[slot] = Object.assign(
      { looping: 0, is_midi_clip: 0, warping: 1, playing_position: 0, loop_end: 8 },
      props
    );
  }

  return {
    state, outputs, logs, context, tick, status, setAction, init, setClip, setInlet,
    get lastTask() { return lastTask; },
  };
}

function test(name, fn) {
  try {
    fn();
    console.log("ok -", name);
  } catch (e) {
    console.error("not ok -", name);
    throw e;
  }
}

test("resolves the owning track when the device sits inside a rack", () => {
  const h = createHarness();
  h.state.canonicalParentPath = "live_set tracks 0 devices 2 chains 1";
  h.init();
  h.setClip(2, { playing_position: 7.9 });
  h.state.playingSlot = 2;
  h.tick();
  assert.deepEqual(h.state.fired, [3]);
});

test("initializes and polls playing_slot_index", () => {
  const h = createHarness();
  h.init();
  assert.equal(h.status(), "Ready");
  h.tick();
  assert.equal(h.status(), "Ready");
});

test("Next fires the scene below the guide clip", () => {
  const h = createHarness();
  h.init();
  h.setClip(2, { playing_position: 0 });
  h.state.playingSlot = 2;
  h.tick();
  assert.equal(h.status(), "Scene 3 - Next in 4.0s");
  assert.deepEqual(h.state.fired, []);

  // 120 bpm: 0.2 beats left = 100 ms, at the default trigger time
  h.state.clips[2].playing_position = 7.9;
  h.tick();
  assert.deepEqual(h.state.fired, [3]);
  assert.ok(h.status().startsWith("Fired Next - scene 4"));
});

test("does not fire twice for one clip end", () => {
  const h = createHarness();
  h.init();
  h.setClip(2, { playing_position: 7.9 });
  h.state.playingSlot = 2;
  h.tick();
  h.tick();
  h.tick();
  assert.deepEqual(h.state.fired, [3]);
});

test("Again fires the current scene and re-arms when the clip restarts", () => {
  const h = createHarness();
  h.init();
  h.setAction(0);
  h.setClip(1, { playing_position: 7.9 });
  h.state.playingSlot = 1;
  h.tick();
  assert.deepEqual(h.state.fired, [1]);
  assert.ok(h.status().startsWith("Fired Again - scene 2"));

  // Scene restarts the clip; playing_position jumps back to the beginning.
  h.state.clips[1].playing_position = 0.1;
  h.tick();
  h.state.clips[1].playing_position = 7.9;
  h.tick();
  assert.deepEqual(h.state.fired, [1, 1]);
});

test("looping clip fires at loop end and re-arms when the loop wraps", () => {
  const h = createHarness();
  h.init();
  // loop runs from 4 to 8 beats; 0.1 beats before loop end = 50 ms
  h.setClip(2, { playing_position: 7.9, loop_end: 8, looping: 1 });
  h.state.playingSlot = 2;
  h.tick();
  assert.deepEqual(h.state.fired, [3]);

  // clip wraps to loop_start; the next pass triggers again
  h.state.clips[2].playing_position = 4.1;
  h.tick();
  h.state.clips[2].playing_position = 7.9;
  h.tick();
  assert.deepEqual(h.state.fired, [3, 3]);
});

test("Next on the last scene does not fire and reports it once", () => {
  const h = createHarness();
  h.init();
  h.setClip(4, { playing_position: 7.9 });
  h.state.playingSlot = 4;
  h.tick();
  assert.deepEqual(h.state.fired, []);
  assert.equal(h.status(), "Last scene");

  h.tick();
  assert.deepEqual(h.state.fired, []);

  // Switching to Again makes the same clip end fire the last scene again.
  h.setAction(0);
  h.tick();
  assert.deepEqual(h.state.fired, [4]);
});

test("auto pre-roll grows with measured polling jitter", () => {
  const h = createHarness();
  h.init();
  // 200 ms left at 120 bpm: outside the 60 ms base window, no fire yet
  h.setClip(0, { playing_position: 7.6 });
  h.state.playingSlot = 0;
  h.tick();
  assert.deepEqual(h.state.fired, []);

  // simulate a 125 ms stall (100 ms jitter) and move to 130 ms before end
  h.state.clips[0].playing_position = 7.74;
  h.tick(125);
  assert.deepEqual(h.state.fired, [1]);

  // the automatic margin is reported in the status line
  const match = h.status().match(/Fired Next - scene 2 - (\d+) ms/);
  assert.ok(match, h.status());
  assert.ok(Number(match[1]) >= 140, match[0]);
});

test("unwarped guide clip uses seconds instead of beats", () => {
  const h = createHarness();
  h.init();
  // 4.0 s long, 50 ms left at the default trigger time
  h.setClip(2, { playing_position: 3.95, loop_end: 4.0, warping: 0 });
  h.state.playingSlot = 2;
  h.tick();
  assert.deepEqual(h.state.fired, [3]);
});

test("empty MIDI guide clip is timed in beats without reading warping", () => {
  const h = createHarness();
  h.init();
  // MIDI clips have no warping property; slot 2, 0.1 beats before end = 50 ms
  h.setClip(2, {
    is_midi_clip: 1,
    playing_position: 7.9,
    loop_end: 8,
    looping: 1,
  });
  h.state.playingSlot = 2;
  h.tick();
  assert.deepEqual(h.state.fired, [3]);
  assert.ok(h.status().startsWith("Fired Next - scene 4"));
});

test("out-of-range slide index is rejected without constructing a clip path", () => {
  const h = createHarness();
  h.init();
  h.state.playingSlot = 5; // scenes = 5, valid indexes 0..4
  h.tick();
  assert.deepEqual(h.state.fired, []);
  const bad = h.state.constructedPaths.filter((p) => /clip_slots 5/.test(p));
  assert.deepEqual(bad, []);
  assert.equal(h.status(), "Scene not found");
});

test("changed scenes count is respected before firing", () => {
  const h = createHarness();
  h.init();
  h.setAction(1);
  h.setClip(3, { playing_position: 0 });
  h.state.playingSlot = 3;
  h.tick(); // enters slot with sceneCount 5
  h.state.scenes = 4; // last scene while the clip is already playing
  h.state.clips[3].playing_position = 7.9;
  h.tick();
  assert.deepEqual(h.state.fired, []);
  assert.equal(h.status(), "Last scene");
});

test("auto pre-roll is capped below a tight launch quantization grid", () => {
  const h = createHarness();
  h.state.clip_trigger_quantization = 11; // 1/16 = 0.25 beats = 125 ms at 120 bpm
  h.init();
  h.setClip(0, { playing_position: 7.6 }); // 200 ms left
  h.state.playingSlot = 0;
  h.tick();
  assert.deepEqual(h.state.fired, []);

  // 125 ms stall -> 100 ms jitter; base margin would be 145 ms, but grid cap is 93.75 ms
  h.state.clips[0].playing_position = 7.8; // 100 ms left: outside capped margin
  h.tick(125);
  assert.deepEqual(h.state.fired, []);

  h.state.clips[0].playing_position = 7.82; // 90 ms left: inside capped margin
  h.tick();
  assert.deepEqual(h.state.fired, [1]);
});

test("disabling the device stops polling and re-enabling resumes it", () => {
  const h = createHarness();
  h.init();
  h.setInlet(2);
  h.context.msg_int(0);
  assert.equal(h.status(), "Disabled");
  assert.equal(h.lastTask.repeating, false);

  h.context.msg_int(1);
  assert.equal(h.status(), "Ready");
  assert.equal(h.lastTask.repeating, true);
});

test("safe API guards skip invalid objects without calling get", () => {
  const h = createHarness();
  h.init();
  h.setClip(2, { playing_position: 0 });
  h.state.playingSlot = 2;
  h.tick();
  assert.equal(h.status(), "Scene 3 - Next in 4.0s");

  // clip disappears while the slot still reports as playing
  h.state.clips[2] = null;
  h.tick();
  assert.equal(h.status(), "No clip");
  assert.deepEqual(h.state.fired, []);
});

process.on("exit", () => {
  if (process.exitCode) console.error("Tests failed");
});
