{
	"patcher": {
		"fileversion": 1,
		"appversion": {
			"major": 9,
			"minor": 0,
			"revision": 0,
			"architecture": "x64",
			"modernui": 1
		},
		"classnamespace": "box",
		"rect": [
			100,
			100,
			500,
			460
		],
		"openrect": [
			0,
			0,
			200,
			118
		],
		"bglocked": 0,
		"openinpresentation": 1,
		"default_fontsize": 12,
		"default_fontface": 0,
		"default_fontname": "Arial",
		"gridonopen": 1,
		"gridsize": [
			15,
			15
		],
		"gridsnaponopen": 1,
		"objectsnaponopen": 1,
		"statusbarvisible": 2,
		"toolbarvisible": 1,
		"lefttoolbarpinned": 0,
		"toptoolbarpinned": 0,
		"righttoolbarpinned": 0,
		"bottomtoolbarpinned": 0,
		"toolbars_unpinned_last_save": 0,
		"tallnewobj": 0,
		"boxanimatetime": 200,
		"enablehscroll": 1,
		"enablevscroll": 1,
		"devicewidth": 200,
		"description": "Follow the guide clip: fire the next scene or repeat the current scene near clip end (automatic pre-roll).",
		"digest": "",
		"tags": "",
		"style": "",
		"subpatcher_template": "",
		"assistshowspatchername": 0,
		"boxes": [
			{
				"box": {
					"id": "obj-1",
					"maxclass": "newobj",
					"numinlets": 1,
					"numoutlets": 3,
					"outlettype": [
						"bang",
						"int",
						"int"
					],
					"patching_rect": [
						20,
						20,
						83,
						20
					],
					"text": "live.thisdevice"
				}
			},
			{
				"box": {
					"id": "obj-2",
					"maxclass": "newobj",
					"numinlets": 2,
					"numoutlets": 2,
					"outlettype": [
						"signal",
						"signal"
					],
					"patching_rect": [
						20,
						90,
						51,
						20
					],
					"text": "plugin~"
				}
			},
			{
				"box": {
					"id": "obj-4",
					"maxclass": "newobj",
					"numinlets": 2,
					"numoutlets": 2,
					"outlettype": [
						"signal",
						"signal"
					],
					"patching_rect": [
						150,
						90,
						53,
						20
					],
					"text": "plugout~"
				}
			},
			{
				"box": {
					"id": "obj-3",
					"maxclass": "newobj",
					"numinlets": 3,
					"numoutlets": 1,
					"outlettype": [
						""
					],
					"patching_rect": [
						20,
						170,
						160,
						22
					],
					"text": "v8",
					"filename": "none",
					"textfile": {
						"text": "// Follow Scene - Max for Live engine (v8)\n// Watches the clip playing on the device's guide track and fires the next\n// scene (or the current scene again) shortly before that clip ends.\n\ninlets = 3;  // 0 = Follow Action (0 Again / 1 Next), 1 = init bang, 2 = device enabled\noutlets = 1; // status text for the display comment\n\nvar POLL_MS = 25;\nvar IDLE_POLL_MS = 150;\nvar MIN_TRIGGER_MS = 60;\nvar MAX_TRIGGER_MS = 400;\nvar ACTION_AGAIN = 0;\nvar ACTION_NEXT = 1;\n\nvar initialized = false;\nvar deviceEnabled = true;\nvar song = null;\nvar track = null;\nvar trackIndex = -1;\nvar sceneCount = 0;\nvar action = ACTION_NEXT;\n\n// Auto pre-roll: poll period + measured tick jitter + measured fire() call time + safety.\nvar jitterPeak = 0;\nvar firePeak = 0;\nvar lastTickWall = 0;\nvar currentInterval = POLL_MS;\nvar taskRunning = false;\nvar tickCount = 0;\nvar gridBeats = 0;\nvar lastTempo = 120;\n\nvar currentSlot = -2;\nvar clipAPI = null;\nvar lastPos = -1;\nvar fired = false;\nvar lastStatus = \"\";\nvar lastError = \"\";\nvar task = null;\n\nfunction num(v) {\n    if (Array.isArray(v)) v = v[0];\n    if (v === undefined || v === null || v === \"\") return NaN;\n    var n = Number(v);\n    return isFinite(n) ? n : NaN;\n}\n\nfunction apiId(api) {\n    if (!api || api.id === undefined || api.id === null) return \"0\";\n    return String(api.id);\n}\n\nfunction apiValid(api) {\n    if (!api) return false;\n    try {\n        var v = num(api.valid);\n        if (isFinite(v)) return v > 0;\n    } catch (e) {}\n    return apiId(api) !== \"0\";\n}\n\nfunction getNumber(api, prop) {\n    if (!apiValid(api)) return NaN;\n    try { return num(api.get(prop)); } catch (e) { return NaN; }\n}\n\nfunction getCount(api, prop) {\n    if (!apiValid(api)) return NaN;\n    try { return num(api.getcount(prop)); } catch (e) { return NaN; }\n}\n\nfunction messageOf(e) {\n    if (e && e.message) return e.message;\n    return String(e);\n}\n\nfunction actionLabel() {\n    return action === ACTION_NEXT ? \"Next\" : \"Again\";\n}\n\nfunction setStatus() {\n    var parts = [];\n    for (var i = 0; i < arguments.length; i++) parts.push(String(arguments[i]));\n    var key = parts.join(\" \");\n    if (key === lastStatus) return;\n    lastStatus = key;\n    if (key.indexOf(\"Error -\") !== 0) lastError = \"\";\n    outlet(0, \"set\", key);\n}\n\nfunction reportError(msg) {\n    if (msg === lastError) return;\n    lastError = msg;\n    post(\"Follow Scene error: \" + msg + \"\\n\");\n    setStatus(\"Error -\", msg);\n}\n\nfunction sanitizeAction(v) {\n    var n = num(v);\n    if (!isFinite(n)) return;\n    var next = n >= 0.5 ? ACTION_NEXT : ACTION_AGAIN;\n    if (next !== action) {\n        action = next;\n        // let the player hear the new choice on the clip that is already playing\n        fired = false;\n    }\n}\n\nfunction handleValue(v) {\n    if (inlet === 0) {\n        sanitizeAction(v);\n    } else if (inlet === 2) {\n        var n = num(v);\n        if (isFinite(n)) setEnabled(n >= 0.5);\n    }\n}\n\nfunction msg_int(v) { handleValue(v); }\nfunction msg_float(v) { handleValue(v); }\n\nfunction bang() {\n    try {\n        init();\n    } catch (e) {\n        reportError(\"init: \" + messageOf(e));\n    }\n}\n\nfunction init() {\n    if (initialized) return;\n    song = new LiveAPI(null, \"live_set\");\n    initializeState();\n    resolveTrack();\n    refreshGrid();\n    if (!task) {\n        task = new Task(tick, this);\n        task.interval = currentInterval;\n    }\n    initialized = true;\n    startTask();\n    setStatus(deviceEnabled ? \"Ready\" : \"Disabled\");\n}\n\nfunction startTask() {\n    if (!task || taskRunning || !deviceEnabled || !initialized) return;\n    task.interval = currentInterval;\n    lastTickWall = 0;\n    task.repeat();\n    taskRunning = true;\n}\n\nfunction stopTask() {\n    if (task && taskRunning) {\n        task.cancel();\n        taskRunning = false;\n    }\n}\n\nfunction setEnabled(on) {\n    if (on === deviceEnabled) return;\n    deviceEnabled = on;\n    if (!initialized) return;\n    if (on) {\n        startTask();\n        setStatus(\"Ready\");\n    } else {\n        stopTask();\n        setStatus(\"Disabled\");\n    }\n}\n\nfunction setPollInterval(ms) {\n    if (currentInterval === ms) return;\n    currentInterval = ms;\n    if (task) task.interval = ms;\n}\n\nfunction free() {\n    stopTask();\n    task = null;\n    initialized = false;\n}\n\n// Separate from init() so the pure state reset can be tested without Max.\nfunction initializeState() {\n    trackIndex = -1;\n    sceneCount = 0;\n    currentSlot = -2;\n    clipAPI = null;\n    lastPos = -1;\n    fired = false;\n    lastStatus = \"\";\n    lastError = \"\";\n    jitterPeak = 0;\n    firePeak = 0;\n    lastTickWall = 0;\n    currentInterval = POLL_MS;\n    tickCount = 0;\n    gridBeats = 0;\n    lastTempo = 120;\n    refreshSceneCount();\n}\n\nfunction refreshSceneCount() {\n    var n = getCount(song, \"scenes\");\n    sceneCount = isFinite(n) && n >= 0 ? Math.floor(n) : 0;\n}\n\nfunction quantizationBeats(q, sigNum, sigDen) {\n    if (!(sigNum > 0)) sigNum = 4;\n    if (!(sigDen > 0)) sigDen = 4;\n    var bar = 4 * sigNum / sigDen;\n    switch (q) {\n        case 1: return 8 * bar;\n        case 2: return 4 * bar;\n        case 3: return 2 * bar;\n        case 4: return bar;\n        case 5: return 2;\n        case 6: return 4 / 3;\n        case 7: return 1;\n        case 8: return 2 / 3;\n        case 9: return 0.5;\n        case 10: return 1 / 3;\n        case 11: return 0.25;\n        case 12: return 1 / 6;\n        case 13: return 0.125;\n        default: return 0;\n    }\n}\n\nfunction refreshGrid() {\n    var q = getNumber(song, \"clip_trigger_quantization\");\n    if (!isFinite(q)) {\n        gridBeats = 0;\n        return;\n    }\n    var sn = getNumber(song, \"signature_numerator\");\n    var sd = getNumber(song, \"signature_denominator\");\n    gridBeats = quantizationBeats(Math.floor(q), sn, sd);\n}\n\n// Resolve the owning track from the device's canonical parent path. Works\n// whether the device sits directly on a track or inside a rack/chain.\nfunction resolveTrack() {\n    var parent = new LiveAPI(null, \"live_set this_device canonical_parent\");\n    if (!apiValid(parent)) {\n        trackIndex = -1;\n        track = null;\n        return false;\n    }\n    var path = \"\";\n    try { path = String(parent.unquotedpath || \"\"); } catch (e) { path = \"\"; }\n    if (!path) {\n        try { path = String(parent.path || \"\"); } catch (e) { path = \"\"; }\n    }\n    path = path.replace(/[\"']/g, \"\");\n    var match = path.match(/live_set tracks (\\d+)/);\n    if (!match) {\n        trackIndex = -1;\n        track = null;\n        return false;\n    }\n    trackIndex = parseInt(match[1], 10);\n    var candidate = new LiveAPI(null, \"live_set tracks \" + trackIndex);\n    if (!apiValid(candidate)) {\n        trackIndex = -1;\n        track = null;\n        return false;\n    }\n    track = candidate;\n    return true;\n}\n\nfunction openClip(slot) {\n    if (slot < 0 || slot >= sceneCount) {\n        setStatus(\"Scene not found\");\n        return null;\n    }\n    if (trackIndex < 0 || !track || !apiValid(track)) {\n        if (!resolveTrack()) {\n            setStatus(\"Place device on a track\");\n            return null;\n        }\n    }\n    var path = \"live_set tracks \" + trackIndex + \" clip_slots \" + slot + \" clip\";\n    var api = new LiveAPI(null, path);\n    if (!apiValid(api)) {\n        setStatus(\"No clip\");\n        return null;\n    }\n    return api;\n}\n\nfunction enterSlot(slot) {\n    currentSlot = slot;\n    clipAPI = null;\n    lastPos = -1;\n    fired = false;\n    refreshSceneCount();\n    refreshGrid();\n    resolveTrack();\n    setStatus(\"Scene\", String(slot + 1), \"-\", actionLabel());\n}\n\nfunction autoTriggerMs() {\n    var base = POLL_MS + jitterPeak + firePeak + 20;\n    var margin = Math.max(MIN_TRIGGER_MS, Math.min(MAX_TRIGGER_MS, base));\n    if (gridBeats > 0 && lastTempo > 0) {\n        // Never let the pre-roll reach the previous launch-quantization boundary.\n        var gridMs = gridBeats * 60000 / lastTempo;\n        var gridCap = Math.max(10, Math.min(MAX_TRIGGER_MS, gridMs * 0.75));\n        if (margin > gridCap) margin = gridCap;\n    }\n    return margin;\n}\n\nfunction tick() {\n    if (!initialized || !deviceEnabled) return;\n    try {\n        var now = Date.now();\n        if (lastTickWall > 0) {\n            var jitter = now - lastTickWall - currentInterval;\n            if (jitter > 0) {\n                // ignore multi-second stalls (device suspended, etc.)\n                jitter = Math.min(jitter, 500);\n                jitterPeak = Math.max(jitter, jitterPeak * 0.99);\n            } else {\n                jitterPeak *= 0.99;\n            }\n        }\n        lastTickWall = now;\n\n        if (!song || !apiValid(song)) {\n            setPollInterval(IDLE_POLL_MS);\n            return;\n        }\n\n        tickCount++;\n        if (tickCount % 20 === 0) refreshGrid();\n\n        if (!track || !apiValid(track)) {\n            if (!resolveTrack()) {\n                setPollInterval(IDLE_POLL_MS);\n                setStatus(\"Place device on a track\");\n                return;\n            }\n        }\n\n        var slot = getNumber(track, \"playing_slot_index\");\n        if (!isFinite(slot) || slot < 0) {\n            setPollInterval(IDLE_POLL_MS);\n            if (currentSlot !== -1) {\n                currentSlot = -1;\n                clipAPI = null;\n                lastPos = -1;\n                fired = false;\n                setStatus(\"Ready\");\n            }\n            return;\n        }\n        slot = Math.floor(slot);\n        setPollInterval(POLL_MS);\n\n        if (slot !== currentSlot) enterSlot(slot);\n        if (!clipAPI) {\n            clipAPI = openClip(slot);\n            if (!clipAPI) return;\n        }\n        if (!apiValid(clipAPI)) {\n            clipAPI = null;\n            currentSlot = -2;\n            setPollInterval(IDLE_POLL_MS);\n            setStatus(\"No clip\");\n            return;\n        }\n\n        var pos = getNumber(clipAPI, \"playing_position\");\n        var end = getNumber(clipAPI, \"loop_end\");\n        if (!isFinite(pos) || !isFinite(end)) return;\n        if (pos < lastPos - 0.0001) fired = false;\n        lastPos = pos;\n\n        // MIDI and warped audio report beats; unwarped audio reports seconds.\n        var useBeats = false;\n        if (getNumber(clipAPI, \"is_midi_clip\") === 1) {\n            useBeats = true;\n        } else {\n            useBeats = (getNumber(clipAPI, \"warping\") === 1);\n        }\n\n        var tempo = getNumber(song, \"tempo\");\n        if (!(tempo > 0)) tempo = 120;\n        lastTempo = tempo;\n\n        var remainingMs;\n        if (useBeats) {\n            remainingMs = (end - pos) * 60000 / tempo;\n        } else {\n            remainingMs = (end - pos) * 1000;\n        }\n\n        if (!fired) {\n            var sec = Math.max(0, remainingMs) / 1000;\n            var secText = (Math.round(sec * 10) / 10).toFixed(1) + \"s\";\n            setStatus(\"Scene\", String(slot + 1), \"-\", actionLabel(), \"in\", secText);\n            if (remainingMs <= autoTriggerMs()) {\n                fireFollow(slot);\n            }\n        }\n    } catch (e) {\n        reportError(messageOf(e));\n        setPollInterval(IDLE_POLL_MS);\n    }\n}\n\nfunction fireFollow(slot) {\n    refreshSceneCount();\n    refreshGrid();\n    var target = action === ACTION_NEXT ? slot + 1 : slot;\n    fired = true;\n    if (target < 0 || target >= sceneCount) {\n        setStatus(\"Last scene\");\n        return;\n    }\n    var scene = new LiveAPI(null, \"live_set scenes \" + target);\n    if (!apiValid(scene)) {\n        setStatus(\"Scene not found\");\n        return;\n    }\n    var t0 = Date.now();\n    scene.call(\"fire\");\n    var callMs = Math.max(0, Date.now() - t0);\n    firePeak = Math.max(callMs, firePeak * 0.99);\n    setStatus(\"Fired\", actionLabel(), \"-\", \"scene\", String(target + 1),\n        \"-\", String(Math.round(autoTriggerMs())), \"ms\");\n}\n",
						"filename": "none",
						"flags": 0,
						"embed": 1,
						"autowatch": 1
					},
					"saved_object_attributes": {
						"parameter_enable": 0
					}
				}
			},
			{
				"box": {
					"id": "obj-5",
					"maxclass": "live.text",
					"numinlets": 1,
					"numoutlets": 2,
					"outlettype": [
						"",
						""
					],
					"patching_rect": [
						220,
						170,
						154,
						32
					],
					"presentation": 1,
					"presentation_rect": [
						10,
						10,
						154,
						32
					],
					"parameter_enable": 1,
					"text": "Again",
					"texton": "Next",
					"fontsize": 12,
					"annotation": "Next starts the scene below the current one; Again restarts the current scene. Fires at the end of the guide clip or its loop.",
					"annotation_name": "Follow Action",
					"hint": "Trigger the scene at the guide clip's end",
					"varname": "Follow Action",
					"saved_attribute_attributes": {
						"valueof": {
							"parameter_linknames": 1,
							"parameter_longname": "Follow Action",
							"parameter_shortname": "Action",
							"parameter_type": 2,
							"parameter_mmax": 1,
							"parameter_enum": [
								"Again",
								"Next"
							],
							"parameter_initial_enable": 1,
							"parameter_initial": [
								1
							],
							"parameter_order": 0
						}
					}
				}
			},
			{
				"box": {
					"id": "obj-14",
					"maxclass": "live.text",
					"numinlets": 1,
					"numoutlets": 2,
					"outlettype": [
						"",
						""
					],
					"patching_rect": [
						220,
						210,
						20,
						32
					],
					"presentation": 1,
					"presentation_rect": [
						170,
						10,
						20,
						32
					],
					"text": "?",
					"texton": "x",
					"fontsize": 12,
					"varname": "Help Button",
					"annotation": "Show or hide the short explanation in the status display.",
					"annotation_name": "Help",
					"hint": "Show/hide help"
				}
			},
			{
				"box": {
					"id": "obj-13",
					"maxclass": "comment",
					"numinlets": 1,
					"numoutlets": 0,
					"patching_rect": [
						10,
						460,
						168,
						52
					],
					"presentation": 1,
					"presentation_rect": [
						16,
						53,
						168,
						52
					],
					"hidden": 1,
					"varname": "HelpText",
					"fontsize": 8,
					"textjustification": 0,
					"bgcolor": [
						0.16,
						0.16,
						0.16,
						1
					],
					"textcolor": [
						0.8,
						0.8,
						0.8,
						1
					],
					"saved_attribute_attributes": {
						"bgcolor": {
							"expression": "themecolor.live_lcd_bg"
						},
						"textcolor": {
							"expression": "themecolor.live_lcd_control_fg"
						}
					},
					"text": "Fires at the guide clip/loop end:\nNext starts the scene below, Again\nrestarts the current scene. Pre-roll\nis calculated automatically.\nGuide clips: Session View, one per scene."
				}
			},
			{
				"box": {
					"id": "obj-9",
					"maxclass": "comment",
					"numinlets": 1,
					"numoutlets": 0,
					"patching_rect": [
						10,
						420,
						168,
						16
					],
					"presentation": 1,
					"presentation_rect": [
						16,
						72,
						168,
						16
					],
					"fontsize": 10,
					"textjustification": 1,
					"annotation": "Shows the state: ready, scene countdown, fired scene with automatic pre-roll in ms, last scene, or errors.",
					"annotation_name": "Status",
					"hint": "Status display",
					"textcolor": [
						0.8,
						0.8,
						0.8,
						1
					],
					"saved_attribute_attributes": {
						"textcolor": {
							"expression": "themecolor.live_lcd_control_fg"
						}
					},
					"text": "Loading..."
				}
			},
			{
				"box": {
					"id": "obj-12",
					"maxclass": "panel",
					"numinlets": 1,
					"numoutlets": 0,
					"background": 1,
					"patching_rect": [
						10,
						380,
						180,
						60
					],
					"presentation": 1,
					"presentation_rect": [
						10,
						50,
						180,
						60
					],
					"rounded": 5,
					"bgcolor": [
						0.16,
						0.16,
						0.16,
						1
					],
					"saved_attribute_attributes": {
						"bgfillcolor": {
							"expression": "themecolor.live_lcd_bg"
						}
					}
				}
			},
			{
				"box": {
					"id": "obj-10",
					"maxclass": "message",
					"numinlets": 2,
					"numoutlets": 1,
					"outlettype": [
						""
					],
					"patching_rect": [
						170,
						220,
						100,
						20
					],
					"text": "outputvalue"
				}
			},
			{
				"box": {
					"id": "obj-19",
					"maxclass": "message",
					"numinlets": 2,
					"numoutlets": 1,
					"outlettype": [
						""
					],
					"patching_rect": [
						290,
						220,
						100,
						20
					],
					"text": "outputvalue"
				}
			},
			{
				"box": {
					"id": "obj-15",
					"maxclass": "newobj",
					"numinlets": 1,
					"numoutlets": 3,
					"outlettype": [
						"",
						"",
						""
					],
					"patching_rect": [
						230,
						290,
						60,
						20
					],
					"text": "sel 0 1"
				}
			},
			{
				"box": {
					"id": "obj-16",
					"maxclass": "message",
					"numinlets": 2,
					"numoutlets": 1,
					"outlettype": [
						""
					],
					"patching_rect": [
						230,
						330,
						160,
						20
					],
					"text": "script hide HelpText"
				}
			},
			{
				"box": {
					"id": "obj-17",
					"maxclass": "message",
					"numinlets": 2,
					"numoutlets": 1,
					"outlettype": [
						""
					],
					"patching_rect": [
						230,
						360,
						280,
						20
					],
					"text": "script bringtofront HelpText, script show HelpText"
				}
			},
			{
				"box": {
					"id": "obj-18",
					"maxclass": "newobj",
					"numinlets": 1,
					"numoutlets": 2,
					"outlettype": [
						"",
						""
					],
					"patching_rect": [
						230,
						405,
						70,
						20
					],
					"text": "thispatcher"
				}
			}
		],
		"lines": [
			{
				"patchline": {
					"source": [
						"obj-2",
						0
					],
					"destination": [
						"obj-4",
						0
					]
				}
			},
			{
				"patchline": {
					"source": [
						"obj-2",
						1
					],
					"destination": [
						"obj-4",
						1
					]
				}
			},
			{
				"patchline": {
					"source": [
						"obj-1",
						0
					],
					"destination": [
						"obj-3",
						1
					]
				}
			},
			{
				"patchline": {
					"source": [
						"obj-1",
						0
					],
					"destination": [
						"obj-10",
						0
					]
				}
			},
			{
				"patchline": {
					"source": [
						"obj-1",
						0
					],
					"destination": [
						"obj-19",
						0
					]
				}
			},
			{
				"patchline": {
					"source": [
						"obj-1",
						1
					],
					"destination": [
						"obj-3",
						2
					]
				}
			},
			{
				"patchline": {
					"source": [
						"obj-10",
						0
					],
					"destination": [
						"obj-5",
						0
					]
				}
			},
			{
				"patchline": {
					"source": [
						"obj-5",
						0
					],
					"destination": [
						"obj-3",
						0
					]
				}
			},
			{
				"patchline": {
					"source": [
						"obj-19",
						0
					],
					"destination": [
						"obj-14",
						0
					]
				}
			},
			{
				"patchline": {
					"source": [
						"obj-14",
						0
					],
					"destination": [
						"obj-15",
						0
					]
				}
			},
			{
				"patchline": {
					"source": [
						"obj-15",
						0
					],
					"destination": [
						"obj-16",
						0
					]
				}
			},
			{
				"patchline": {
					"source": [
						"obj-15",
						1
					],
					"destination": [
						"obj-17",
						0
					]
				}
			},
			{
				"patchline": {
					"source": [
						"obj-16",
						0
					],
					"destination": [
						"obj-18",
						0
					]
				}
			},
			{
				"patchline": {
					"source": [
						"obj-17",
						0
					],
					"destination": [
						"obj-18",
						0
					]
				}
			},
			{
				"patchline": {
					"source": [
						"obj-3",
						0
					],
					"destination": [
						"obj-9",
						0
					]
				}
			}
		],
		"parameters": {
			"obj-5": [
				"Follow Action",
				"Action",
				0
			]
		},
		"dependency_cache": [],
		"latency": 0,
		"autosave": 0
	}
}
