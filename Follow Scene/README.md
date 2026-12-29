# Follow Scene

Next or repeat scene after clip end, dead simple.

Follow Scene is a tiny Max for Live device that launches the next scene or repeats the current one the moment your guide clip ends.
It suits backing tracks for bands, theater and dance cues, worship sets, or any performance arranged as scenes where the clips themselves should decide the timing.

Where larger tools offer a full follow-action menu, Follow Scene stays deliberately focused: one device, one guide track, two options. Guide clips can be audio or MIDI — empty MIDI clips work perfectly as silent timing rulers — and the device runs on audio and MIDI tracks, either directly or inside a rack. Looped clips trigger at the loop end, unlooped clips at the clip end; warped audio and MIDI are timed in beats, unwarped audio in seconds. The Follow Action switch is a standard Live parameter, ready for MIDI mapping or automation.

Timing takes care of itself in the background. Instead of asking you to tune a Trigger Time, Follow Scene measures its own polling jitter and the time taken to call Live’s scene launch, then applies a pre-roll between 60 and 400 ms and shows the value in the status LCD when a scene fires. The status display follows your Live theme, hover text explains the controls in Live’s Info View, and the **?** button opens a short built-in explanation.

Built on a single JavaScript engine using the Live API, Follow Scene is designed for modern Live setups rather than legacy device compatibility. It is a single Max Audio Effect — no extra pack, no floating window, no legacy clip-name syntax — just a clean way to let a scene-based set keep moving.

**Requirements:** Ableton Live with Max for Live. Tested with Live 12.4.17 Suite and bundled Max 9.1.5 on Apple Silicon.

## Use

1. Drag `Follow Scene.amxd` onto the guide track (directly on the track or inside a rack/chain). It is a Max Audio Effect like the original: on an audio track it follows audio clips; on a MIDI track (after the instrument) it follows MIDI clips, including **empty MIDI clips**.
2. Put guide clips in that track **in Session View**, one per scene you want to follow. The clip in the scene decides when the follow action fires.
3. Guide clips can be **looped or unlooped, warped or unwarped**. A looped clip fires at each loop end. MIDI and warped audio clips are timed in beats; unwarped audio clips in seconds.
4. Choose **Next** (scene below) or **Again** (current scene again). The switch is a Live device parameter, so it can be MIDI-mapped or automated.
5. Click **?** next to the Follow Action switch to toggle a short explanation. Hovering the switch, help button, or status field shows details in Live's Info View.
6. There is no Trigger Time control. While a guide clip plays the engine polls every 25 ms (idle: 150 ms) and measures its own polling jitter plus the duration of the `scene.fire()` call. The pre-roll is poll period + measured jitter + call time + safety, clamped to 60–400 ms and never allowed to reach back past the previous launch-quantization boundary. It shows the used pre-roll in the status line when firing.
7. Disabling the device cancels the polling task; enabling it resumes. LiveAPI calls check `valid` first so deleted tracks/clips and set teardown don't spam the Max console.

## Status line

- `Loading...` – engine did not finish (`Ready` appears after load) – check Max console
- `Ready` – no guide clip playing
- `Scene N - Next/Again in X.Xs` (countdown to the guide clip/loop end)
- `Fired Next/Again - scene N - X ms` (automatically chosen pre-roll)
- `Disabled` – device is bypassed / disabled
- `Last scene` – Next would leave the set
- `Scene not found` / `No clip` / error messages

## Files

- `src/follow_scene.js` – single JS engine (guarded LiveAPI + adaptive polling task, idle throttling; no `live.path`/`live.object` chains)
- `src/build.js` – builds the Max patch and `.amxd` container with Node, no dependencies
- `test/follow_scene.test.js` – Node tests with a fake LiveAPI

## Build / test

```sh
node test/follow_scene.test.js
node src/build.js
```

Outputs `Follow Scene.amxd` in the project root and `build/Follow Scene.maxpat`.

## Omitted on purpose

Follow CLIP, LE variants, Previous/First/Last/Any/Name/Relative/Cue Next, Time/Clip Stop trigger types, clip-name `FA` parsing, floating window, LaunchSync, MIRA, footswitch. No compatibility with old device automation or old devices (the original pack is untouched).
