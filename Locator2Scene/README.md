# Locator2Scene

All Arrangement locators as Session View scenes, dead simple.

Locator2Scene is a tiny Max for Live device that turns every Arrangement locator into a Session View scene. Each scene is named "Locator Name (bars)", where the bar count runs to the next locator or to the end of the song for the last one. Missing scenes are created at the end, and the set's tempo and time signature are applied to each scene.

Built on a single JavaScript engine using the Live API, Locator2Scene is designed for modern Live setups.

**Requirements:** Ableton Live with Max for Live.

## Use

1. Drag `Locator2Scene.amxd` onto an audio track, a MIDI track (after an instrument), a return track, or the Main track. It is a Max Audio Effect with audio passthrough; MIDI tracks accept it after the instrument slot, as usual in Live.
2. Place locators in the Arrangement. Their names and positions define the scenes.
3. Click **Create Scenes**. The device creates any missing scenes at the end and names one scene per locator with its bar count to the next locator.
4. Read the result in the status field: scene count, newly created scenes, tempo and time signature, plus any tempo/signature errors.
5. The button is a standard Live device parameter, ready for MIDI mapping or automation. The status preview shows the first locators and appends `+X more` when the list is longer than the display.

## Status line

- `Loading...` – engine did not finish – check Max console
- `Locators (N): Name 1, Name 2... +X more` – preview of the first locators found
- `Creating scenes...` – work in progress (button feedback)
- `Done - N scenes (X new) - 120 BPM, 4/4` – finished
- `Ready` – idle when the set could not be read yet
- `No locators` – the Arrangement has no cue points
- `Error - ...` – unexpected Live API failure

## Files

- `src/locator2scene.js` – single JS engine (guarded LiveAPI calls, locator preview, scene creation; no `live.path`/`live.object` chains)
- `src/build.js` – builds the Max patch and `.amxd` container with Node, no dependencies
- `test/locator2scene.test.js` – Node test with a fake LiveAPI

## Build / test

```sh
node test/locator2scene.test.js
node src/build.js
```

Outputs `Locator2Scene.amxd` in the project root and `build/Locator2Scene.maxpat`.

## Omitted on purpose

Arrangement-to-Session clip transfer, audio/MIDI clip creation, warping and loop options, analysis and diagnostics, scene deletion, follow actions, help overlay, floating window, legacy device compatibility. No compatibility with old device automation or old devices.
