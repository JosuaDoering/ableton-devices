const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(
  path.join(__dirname, "..", "src", "locator2scene.js"),
  "utf8"
);

const state = {
  songEnd: 64,
  tempo: 120,
  sigNum: 4,
  sigDen: 4,
  cues: [
    { time: 16, name: "Verse" },
    { time: 0, name: "Intro" },
    { time: 40, name: "Outro" },
  ],
  scenes: [{ name: "Old" }],
  outputs: [],
  created: 0,
};

class FakeLiveAPI {
  constructor(_callback, apiPath) {
    this.path = apiPath;
    this.id = "1";
    this.valid = 1;
    this.sets = {};
  }
  get(prop) {
    if (this.path === "live_set") {
      if (prop === "song_length") return state.songEnd;
      if (prop === "tempo") return state.tempo;
      if (prop === "signature_numerator") return state.sigNum;
      if (prop === "signature_denominator") return state.sigDen;
    }
    const cue = this.path.match(/^live_set cue_points (\d+)$/);
    if (cue) return state.cues[Number(cue[1])][prop];
    const scene = this.path.match(/^live_set scenes (\d+)$/);
    if (scene) return state.scenes[Number(scene[1])][prop];
    return undefined;
  }
  getcount(prop) {
    if (this.path === "live_set") {
      if (prop === "cue_points") return state.cues.length;
      if (prop === "scenes") return state.scenes.length;
    }
    return 0;
  }
  call(method, arg) {
    if (this.path === "live_set" && method === "create_scene" && arg === -1) {
      state.scenes.push({ name: "Scene" });
      state.created++;
    }
  }
  set(prop, val) {
    const scene = this.path.match(/^live_set scenes (\d+)$/);
    if (!scene) return;
    state.scenes[Number(scene[1])][prop] = val;
  }
}

const context = {
  LiveAPI: FakeLiveAPI,
  inlets: 2,
  outlets: 1,
  inlet: 0,
  post: () => {},
  outlet: (...args) => state.outputs.push(args),
};
vm.createContext(context);
vm.runInContext(source, context);

context.init();
const preview = state.outputs[state.outputs.length - 1].slice(2).join(" ");
assert.strictEqual(preview, "Locators (3): Intro, Verse, Outro");

context.createScenes();

assert.deepStrictEqual(
  state.scenes.map((s) => s.name),
  ["Intro (4)", "Verse (6)", "Outro (6)"]
);
assert.strictEqual(state.created, 2);
assert.strictEqual(state.scenes[0].tempo, 120);
assert.strictEqual(state.scenes[0].signature_numerator, 4);
assert.strictEqual(state.scenes[0].signature_denominator, 4);
const last = state.outputs[state.outputs.length - 1];
assert.strictEqual(
  last.slice(2).join(" "),
  "Done - 3 scenes (2 new) - 120 BPM, 4/4"
);
console.log("Locator2Scene tests passed");
