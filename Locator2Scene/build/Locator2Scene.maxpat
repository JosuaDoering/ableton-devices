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
		"description": "Creates one Session View scene per Arrangement locator, named with the bar count to the next locator. Audio Effect: works on audio, MIDI (after an instrument), return tracks and Main.",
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
					"numinlets": 2,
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
						"text": "// Locator2Scene - Max for Live engine (v8)\n// Creates one Session View scene per Arrangement locator.\n// Scene name: \"<Locator Name> (<bars>)\" where bars run to the next locator.\n\ninlets = 2;  // 0 = Create Scenes, 1 = init\noutlets = 1; // status text for the display comment\n\nvar initialized = false;\nvar lastStatus = \"\";\nvar lastError = \"\";\nvar createTask = null;\nvar createPending = false;\nvar PREVIEW_CHARS = 60;\n\nfunction num(v) {\n    if (Array.isArray(v)) v = v[0];\n    if (v === undefined || v === null || v === \"\") return NaN;\n    var n = Number(v);\n    return isFinite(n) ? n : NaN;\n}\n\nfunction str(v) {\n    if (Array.isArray(v)) v = v[0];\n    if (v === undefined || v === null) return \"\";\n    return String(v);\n}\n\nfunction apiValid(api) {\n    if (!api) return false;\n    try {\n        var v = num(api.valid);\n        if (isFinite(v)) return v > 0;\n    } catch (e) {}\n    var id = api.id;\n    if (id === undefined || id === null) return false;\n    return String(id) !== \"0\";\n}\n\nfunction getNumber(api, prop) {\n    if (!apiValid(api)) return NaN;\n    try { return num(api.get(prop)); } catch (e) { return NaN; }\n}\n\nfunction getCount(api, prop) {\n    if (!apiValid(api)) return NaN;\n    try { return num(api.getcount(prop)); } catch (e) { return NaN; }\n}\n\nfunction messageOf(e) {\n    if (e && e.message) return e.message;\n    return String(e);\n}\n\nfunction setStatus() {\n    var parts = [];\n    for (var i = 0; i < arguments.length; i++) {\n        var part = String(arguments[i]);\n        if (part) parts.push(part);\n    }\n    var key = parts.join(\" \");\n    if (key === lastStatus) return;\n    lastStatus = key;\n    if (key.indexOf(\"Error -\") !== 0) lastError = \"\";\n    outlet(0, \"set\", key);\n}\n\nfunction reportError(msg) {\n    if (msg === lastError) return;\n    lastError = msg;\n    post(\"Locator2Scene error: \" + msg + \"\\n\");\n    setStatus(\"Error -\", msg);\n}\n\nfunction locatorPreview() {\n    var song = new LiveAPI(null, \"live_set\");\n    if (!apiValid(song)) return \"Ready\";\n    var nCues = getCount(song, \"cue_points\");\n    if (!(nCues > 0)) return \"No locators\";\n    var cues = sortedCues(song, nCues);\n    var names = cues.names;\n    if (!names.length) return \"No locators\";\n    var text = \"Locators (\" + names.length + \"): \";\n    var shown = 0;\n    for (var i = 0; i < names.length; i++) {\n        var name = names[i].replace(/\\s+$/, \"\") || (\"Scene \" + (i + 1));\n        var add = (shown ? \", \" : \"\") + name;\n        var remaining = names.length - i - 1;\n        var suffix = remaining > 0 ? \" +\" + remaining + \" more\" : \"\";\n        if (shown > 0 && text.length + add.length + suffix.length > PREVIEW_CHARS) break;\n        text += add;\n        shown++;\n    }\n    remaining = names.length - shown;\n    if (remaining > 0) text += \" +\" + remaining + \" more\";\n    return text;\n}\n\nfunction init() {\n    if (initialized) return;\n    initialized = true;\n    setStatus(locatorPreview());\n}\n\nfunction bang() {\n    if (inlet === 1) {\n        init();\n    } else if (inlet === 0) {\n        createScenes();\n    }\n}\n\nfunction msg_int(v) {\n    var n = num(v);\n    if (!isFinite(n)) return;\n    if (inlet === 0) {\n        if (n >= 0.5) requestCreateScenes();\n    } else if (inlet === 1) {\n        init();\n    }\n}\n\nfunction msg_float(v) {\n    msg_int(v);\n}\n\nfunction sortedCues(song, nCues) {\n    var cues = [];\n    for (var i = 0; i < nCues; i++) {\n        var cue = new LiveAPI(null, \"live_set cue_points \" + i);\n        if (!apiValid(cue)) continue;\n        cues.push({\n            t: getNumber(cue, \"time\"),\n            n: str(cue.get(\"name\"))\n        });\n    }\n    cues.sort(function (a, b) { return a.t - b.t; });\n    var times = [], names = [];\n    for (i = 0; i < cues.length; i++) {\n        if (!isFinite(cues[i].t)) continue;\n        times.push(cues[i].t);\n        names.push(cues[i].n);\n    }\n    return { times: times, names: names };\n}\n\nfunction trySet(obj, prop, val) {\n    try { obj.set(prop, val); return true; } catch (e) { return false; }\n}\n\nfunction requestCreateScenes() {\n    if (createPending) return;\n    if (!initialized) init();\n    createPending = true;\n    setStatus(\"Creating scenes...\");\n    createTask = new Task(runCreateTask, this);\n    createTask.interval = 50;\n    createTask.schedule();\n}\n\nfunction runCreateTask() {\n    createPending = false;\n    createTask = null;\n    createScenes();\n}\n\nfunction createScenes() {\n    if (!initialized) init();\n    try {\n        var song = new LiveAPI(null, \"live_set\");\n        if (!apiValid(song)) {\n            reportError(\"live_set not available\");\n            return;\n        }\n        var nCues = getCount(song, \"cue_points\");\n        if (!(nCues > 0)) {\n            setStatus(\"No locators\");\n            return;\n        }\n\n        var cues = sortedCues(song, nCues);\n        var times = cues.times;\n        var names = cues.names;\n        if (!times.length) {\n            setStatus(\"No locators\");\n            return;\n        }\n\n        var songEnd = getNumber(song, \"song_length\");\n        if (!isFinite(songEnd)) songEnd = 0;\n        var tempo = getNumber(song, \"tempo\");\n        if (!isFinite(tempo)) tempo = 120;\n        var sigNum = Math.round(getNumber(song, \"signature_numerator\"));\n        var sigDen = Math.round(getNumber(song, \"signature_denominator\"));\n        if (!(sigNum > 0)) sigNum = 4;\n        if (!(sigDen > 0)) sigDen = 4;\n        var beatsPerBar = sigNum * 4.0 / sigDen;\n\n        setStatus(\"Creating scenes...\");\n\n        var nScenes = getCount(song, \"scenes\");\n        if (!isFinite(nScenes) || nScenes < 0) nScenes = 0;\n        var created = 0;\n        while (nScenes < times.length) {\n            song.call(\"create_scene\", -1);\n            nScenes = getCount(song, \"scenes\");\n            if (!isFinite(nScenes) || nScenes < 0) nScenes = 0;\n            created++;\n            if (created > 1000) {\n                reportError(\"scene creation did not finish\");\n                return;\n            }\n        }\n\n        var tempoFail = 0;\n        var sigFail = 0;\n        for (var j = 0; j < times.length; j++) {\n            var scene = new LiveAPI(null, \"live_set scenes \" + j);\n            if (!apiValid(scene)) continue;\n            var next = (j + 1 < times.length) ? times[j + 1] : songEnd;\n            var bars = Math.max(0, Math.round((next - times[j]) / beatsPerBar));\n            var name = names[j].replace(/\\s+$/, \"\") || (\"Scene \" + (j + 1));\n            scene.set(\"name\", name + \" (\" + bars + \")\");\n            if (!trySet(scene, \"tempo\", tempo)) tempoFail++;\n            if (!trySet(scene, \"signature_numerator\", sigNum) ||\n                !trySet(scene, \"signature_denominator\", sigDen)) sigFail++;\n        }\n\n        var extra = nScenes - times.length;\n        var tempoText = (Math.round(tempo * 100) / 100) + \" BPM\";\n        setStatus(\"Done -\", times.length, \"scenes\", \"(\" + created + \" new\" +\n            (extra > 0 ? \", \" + extra + \" extra\" : \"\") + \") -\",\n            tempoText + \",\", sigNum + \"/\" + sigDen,\n            (tempoFail ? \"- tempo errors: \" + tempoFail : \"\"),\n            (sigFail ? \"- signature errors: \" + sigFail : \"\"));\n    } catch (e) {\n        reportError(messageOf(e));\n    }\n}\n",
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
						180,
						32
					],
					"presentation": 1,
					"presentation_rect": [
						10,
						10,
						180,
						32
					],
					"parameter_enable": 1,
					"mode": 0,
					"text": "Create Scenes",
					"texton": "Working...",
					"fontsize": 12,
					"annotation": "Creates one Session View scene per Arrangement locator and names it with the bar count to the next locator. Works on audio tracks, MIDI tracks (after an instrument), return tracks and Main.",
					"annotation_name": "Create Scenes",
					"hint": "Create scenes from Arrangement locators (audio/MIDI/return/Main)",
					"varname": "Create Scenes",
					"saved_attribute_attributes": {
						"valueof": {
							"parameter_linknames": 1,
							"parameter_longname": "Create Scenes",
							"parameter_shortname": "Create",
							"parameter_type": 1,
							"parameter_initial_enable": 1,
							"parameter_initial": [
								0
							],
							"parameter_order": 0
						}
					}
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
					"id": "obj-9",
					"maxclass": "comment",
					"numinlets": 1,
					"numoutlets": 0,
					"patching_rect": [
						10,
						420,
						168,
						32
					],
					"presentation": 1,
					"presentation_rect": [
						16,
						62,
						168,
						36
					],
					"fontsize": 10,
					"textjustification": 1,
					"annotation": "Shows the state: ready, number of locators/scenes created, tempo and time signature, or errors.",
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
				"Create Scenes",
				"Create",
				0
			]
		},
		"dependency_cache": [],
		"latency": 0,
		"autosave": 0
	}
}
