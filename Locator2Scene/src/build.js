// Builds Locator2Scene.maxpat and Locator2Scene.amxd from src/locator2scene.js.
// No dependencies; run with: node src/build.js

const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const source = fs.readFileSync(path.join(__dirname, "locator2scene.js"), "utf8");

const DEVICE_NAME = "Locator2Scene";
const DEVICE_WIDTH = 200;

function box(id, maxclass, props) {
  return { box: Object.assign({ id, maxclass }, props) };
}

function line(sourceId, sourceOutlet, destId, destInlet) {
  return {
    patchline: {
      source: [sourceId, sourceOutlet],
      destination: [destId, destInlet],
    },
  };
}

function buildPatch() {
  const boxes = [
    // --- device shell / Max for Live audio effect ---
    box("obj-1", "newobj", {
      numinlets: 1,
      numoutlets: 3,
      outlettype: ["bang", "int", "int"],
      patching_rect: [20, 20, 83, 20],
      text: "live.thisdevice",
    }),
    box("obj-2", "newobj", {
      numinlets: 2,
      numoutlets: 2,
      outlettype: ["signal", "signal"],
      patching_rect: [20, 90, 51, 20],
      text: "plugin~",
    }),
    box("obj-4", "newobj", {
      numinlets: 2,
      numoutlets: 2,
      outlettype: ["signal", "signal"],
      patching_rect: [150, 90, 53, 20],
      text: "plugout~",
    }),

    // --- single JS engine ---
    box("obj-3", "newobj", {
      numinlets: 2,
      numoutlets: 1,
      outlettype: [""],
      patching_rect: [20, 170, 160, 22],
      text: "v8",
      filename: "none",
      textfile: {
        text: source,
        filename: "none",
        flags: 0,
        embed: 1,
        autowatch: 1,
      },
      saved_object_attributes: { parameter_enable: 0 },
    }),

    // --- UI: one button and one LCD-style status field ---
    box("obj-5", "live.text", {
      numinlets: 1,
      numoutlets: 2,
      outlettype: ["", ""],
      patching_rect: [220, 170, 180, 32],
      presentation: 1,
      presentation_rect: [10, 10, 180, 32],
      parameter_enable: 1,
      mode: 0,
      text: "Create Scenes",
      texton: "Working...",
      fontsize: 12,
      annotation:
        "Creates one Session View scene per Arrangement locator and names it with the bar count to the next locator. Works on audio tracks, MIDI tracks (after an instrument), return tracks and Main.",
      annotation_name: "Create Scenes",
      hint: "Create scenes from Arrangement locators (audio/MIDI/return/Main)",
      varname: "Create Scenes",
      saved_attribute_attributes: {
        valueof: {
          parameter_linknames: 1,
          parameter_longname: "Create Scenes",
          parameter_shortname: "Create",
          parameter_type: 1,
          parameter_initial_enable: 1,
          parameter_initial: [0],
          parameter_order: 0,
        },
      },
    }),
    box("obj-12", "panel", {
      numinlets: 1,
      numoutlets: 0,
      background: 1,
      patching_rect: [10, 380, 180, 60],
      presentation: 1,
      presentation_rect: [10, 50, 180, 60],
      rounded: 5,
      bgcolor: [0.16, 0.16, 0.16, 1.0],
      saved_attribute_attributes: {
        bgfillcolor: { expression: "themecolor.live_lcd_bg" },
      },
    }),
    box("obj-9", "comment", {
      numinlets: 1,
      numoutlets: 0,
      patching_rect: [10, 420, 168, 32],
      presentation: 1,
      presentation_rect: [16, 62, 168, 36],
      fontsize: 10,
      textjustification: 1,
      annotation:
        "Shows the state: ready, number of locators/scenes created, tempo and time signature, or errors.",
      annotation_name: "Status",
      hint: "Status display",
      textcolor: [0.8, 0.8, 0.8, 1.0],
      saved_attribute_attributes: {
        textcolor: { expression: "themecolor.live_lcd_control_fg" },
      },
      text: "Loading...",
    }),
  ];

  const lines = [
    // audio passthrough
    line("obj-2", 0, "obj-4", 0),
    line("obj-2", 1, "obj-4", 1),

    // live.thisdevice -> engine init
    line("obj-1", 0, "obj-3", 1),

    // button -> engine inlet 0
    line("obj-5", 0, "obj-3", 0),

    // engine status -> comment
    line("obj-3", 0, "obj-9", 0),
  ];

  return {
    patcher: {
      fileversion: 1,
      appversion: {
        major: 9,
        minor: 0,
        revision: 0,
        architecture: "x64",
        modernui: 1,
      },
      classnamespace: "box",
      rect: [100, 100, 500, 460],
      openrect: [0, 0, DEVICE_WIDTH, 118],
      bglocked: 0,
      openinpresentation: 1,
      default_fontsize: 12,
      default_fontface: 0,
      default_fontname: "Arial",
      gridonopen: 1,
      gridsize: [15, 15],
      gridsnaponopen: 1,
      objectsnaponopen: 1,
      statusbarvisible: 2,
      toolbarvisible: 1,
      lefttoolbarpinned: 0,
      toptoolbarpinned: 0,
      righttoolbarpinned: 0,
      bottomtoolbarpinned: 0,
      toolbars_unpinned_last_save: 0,
      tallnewobj: 0,
      boxanimatetime: 200,
      enablehscroll: 1,
      enablevscroll: 1,
      devicewidth: DEVICE_WIDTH,
      description:
        "Creates one Session View scene per Arrangement locator, named with the bar count to the next locator. Audio Effect: works on audio, MIDI (after an instrument), return tracks and Main.",
      digest: "",
      tags: "",
      style: "",
      subpatcher_template: "",
      assistshowspatchername: 0,
      boxes,
      lines,
      parameters: {
        "obj-5": ["Create Scenes", "Create", 0],
      },
      dependency_cache: [],
      latency: 0,
      autosave: 0,
    },
  };
}

// --- .amxd container writer (ampf / meta / ptch + dlst directory) ---

function le32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n >>> 0);
  return b;
}
function be32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0);
  return b;
}
function tlv(tag, data) {
  return Buffer.concat([Buffer.from(tag, "ascii"), be32(8 + data.length), data]);
}
function tlvStr(tag, s) {
  const raw = Buffer.from(s, "ascii");
  const pad = (4 - (raw.length % 4)) % 4;
  return tlv(tag, Buffer.concat([raw, Buffer.alloc(pad)]));
}
function tlvU32(tag, n) {
  return tlv(tag, be32(n));
}

function writeAmxd(filePath, patch, deviceType, fileName) {
  const json = Buffer.from(JSON.stringify(patch, null, "\t"), "utf8");
  const dlstChunk = tlv(
    "dlst",
    tlv(
      "dire",
      Buffer.concat([
        tlvStr("type", "JSON"),
        tlvStr("fnam", fileName),
        tlvU32("sz32", json.length + 2),
        tlvU32("of32", 16),
        tlvU32("vers", 0),
        tlvU32("flag", 0x11),
        tlvU32("mdat", 0),
      ])
    )
  );
  const separator = Buffer.from([0x0a, 0x00]);
  const mxHeader = Buffer.concat([
    Buffer.from("mx@c", "ascii"),
    be32(16),
    be32(0),
    be32(16 + json.length + separator.length),
  ]);
  const ptch = Buffer.concat([mxHeader, json, separator, dlstChunk]);
  const typeCode = deviceType === "instrument" ? "iiii" : deviceType === "midi" ? "mmmm" : "aaaa";
  const out = Buffer.concat([
    Buffer.from("ampf", "ascii"),
    le32(4),
    Buffer.from(typeCode, "ascii"),
    Buffer.from("meta", "ascii"),
    le32(4),
    le32(7),
    Buffer.from("ptch", "ascii"),
    le32(ptch.length),
    ptch,
  ]);
  fs.writeFileSync(filePath, out);
}

function main() {
  const buildDir = path.join(root, "build");
  fs.mkdirSync(buildDir, { recursive: true });

  const patch = buildPatch();
  const maxpatPath = path.join(buildDir, DEVICE_NAME + ".maxpat");
  fs.writeFileSync(maxpatPath, JSON.stringify(patch, null, "\t") + "\n", "utf8");
  const amxdPath = path.join(root, DEVICE_NAME + ".amxd");
  writeAmxd(amxdPath, patch, "audio", DEVICE_NAME + ".amxd");
  console.log("Wrote", path.relative(root, maxpatPath));
  console.log("Wrote", path.relative(root, amxdPath));
}

main();
