# VR Editing

AiWorldEd can run the editor and play mode in a VR headset through WebXR in the browser. You get a body, hands with fingers, a laser that drives the editor, a workbench with every tool, a toolgun, toys, the grapple beam and the keyboard.

> **Status:** VR was built and tested with the desktop simulator (see below). It has **not been tried on a real headset yet**, so expect rough edges and please report what you find.

## What you need

- **Windows PC** with **Chrome** or **Edge**: they reach the headset through the PC's OpenXR runtime. The desktop app cannot do VR, because the system webview has no WebXR.
- A **secure page**: `http://localhost` counts as secure, so the dev server works as is. A LAN address like `http://192.168.1.20:5173` does not, so serve it over HTTPS or open it as localhost.

## Meta Quest with Quest Link or Air Link

1. Install the **Meta Horizon Link** app on the PC, connect the Quest with a Link cable or Air Link, and start Link in the headset.
2. In the Link app, go to **Settings > General** and set **OpenXR Runtime** to **Meta Horizon Link**. For hand tracking over Link, also turn on the developer runtime features in the **Beta** settings.
3. On the PC, run `bun install` and `bun run dev`, then open `http://localhost:5173` in Chrome or Edge.
4. Open the **Debug Menu** from the toolbar, choose the **VR** tab, check that the status reads _Ready_, and press **Start VR**. Put the headset on.

## SteamVR (Index, Vive, Pico, Quest via Steam Link…)

1. Start **SteamVR**. In **SteamVR > Settings > OpenXR**, set SteamVR as the current OpenXR runtime.
2. Run the dev server and open `http://localhost:5173` in Chrome or Edge.
3. Open **Debug Menu > VR** and press **Start VR**.

**Headset put down or idle.** SteamVR pauses VR when the headset is inactive (its proximity sensor sees no face, or it sits idle). It then hides the WebXR session and Chrome stops handing out frames, so the headset seems to try for a moment and goes back to SteamVR Home. To keep VR running while you test at the desk, turn off **SteamVR > Settings > Video > Pause VR when headset is idle** (the setting may sit under another tab in your SteamVR version), or cover the proximity sensor. With the setting on, the editor pauses VR while the session is hidden and carries on when you put the headset back on, without a jump: the hands start fresh and nothing is flung. Alone, your toys and the grapple hold still meanwhile. In a collaboration room (as owner or guest), the shared toys and the connection keep running; only your headset view and input pause, and your body picks up where it stood. If SteamVR ends the session meanwhile, the editor returns to the desktop and **Start VR** works again.

## Quest Browser (standalone)

The Quest Browser has WebXR built in. Connect the headset over USB, run `adb reverse tcp:5173 tcp:5173`, and open `http://localhost:5173` in the Quest Browser. That way the page counts as secure without a certificate.

## Headset render settings (Quest)

Standalone headsets have far less GPU and CPU than a PC, so **Debug Menu > VR > Headset Render** has four controls. Your choices are remembered.

| Control          | Steps                           | What it does                                                                                                                                                |
| ---------------- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Quest Preset** | n/a                             | Sets High foveation, 100% resolution and 72 Hz. This is the default, and leaves the most frame time on a Quest.                                             |
| **Foveation**    | Off, Low, Medium, High          | Fixed foveation (`XRWebGLLayer` foveation through three.js): the lens edges render at lower resolution. Changes right away.                                 |
| **Resolution**   | 80%, 90%, 100%, 120%            | Eye buffer size as a share of the headset's recommended size. Takes effect the next time you start VR.                                                      |
| **Refresh**      | Headset Default, 72, 90, 120 Hz | Asks the headset for this display rate, or the nearest one it offers (`XRSession.updateTargetFrameRate`). Changes right away where the browser supports it. |

On a Quest, start with the preset. If the **Over Budget** count in the frame table keeps climbing, lower **Resolution** to 90% or 80%. Raise **Refresh** to 90 Hz only when **Frame Work Max** stays well under 11 ms. On a PC headset over Link or SteamVR, Foveation Off and Headset Default refresh are a fine choice.

## When the headset hangs or shows "This page isn't responding"

PC VR runtimes such as SteamVR show _This page isn't responding_, or drop back to SteamVR Home, when the page sends the headset no frames. The editor guards against this:

- **Plain WebGL layer.** The editor always presents through a plain `XRWebGLLayer` and no longer asks for the WebXR Layers feature. three.js r185 switches to a projection layer whenever the browser has the Layers API, even when the session was not granted "layers". A browser that then ignores the layer never delivers a frame.
- **The first frames are always sent.** While the editor is still getting ready, it clears the headset view to the background colour instead of skipping the frame. A frame that throws is caught, and the next one runs. This includes a throw inside three.js's own frame code.
- **Watchdog.** If no headset frame arrives within 8 seconds of joining the session, the editor ends the session and gives the desktop back. The same happens if every frame keeps failing, or if frames keep arriving without a head pose for about 16 seconds. The status bar and the VR tab then say why.
- **VR-Ready View.** After your first Start VR, the editor turns **Debug Menu > VR > Headset Render > VR-Ready View** on. From the next page load, the view is created XR compatible, so Start VR skips the late `makeXRCompatible()` switch. The catch: with it on, opening the editor may wake SteamVR. Turn it off in the same place if you stop using VR.

### Finding where a headset problem lies

**Debug Menu > VR > Find A Headset Problem** has two stripped-down starts. They leave the same start-up steps (below), and a second click stops them.

- **Safe VR Start** asks only for `local-floor`: no hand tracking, no bounds, no layers. three.js joins through a plain `XRWebGLLayer` at 75% eye-buffer size and draws the scene. Nothing else runs: no editor runtime, workbench, warm-up, frame pump or tools.
- **Raw WebXR Test** skips three.js entirely. It clears a plain `XRWebGLLayer` (75%, no antialiasing) to a pulsing blue every frame.

If the Raw test stays black, the problem lies in the browser or the VR runtime. If Raw works but Safe does not, it lies in three.js or the layer. If both work but Start VR does not, it lies in the editor's VR runtime.

### Reading the start-up steps

Every Start VR, Safe VR Start and Raw WebXR Test writes the steps it reached to the browser's local storage, so they survive a hang and a reload. To read them:

- **Debug Menu > VR**, section **Last VR Start (Steps Reached, Newest Last)**. The text can be selected and copied.
- Or the browser console (F12). Each step is also logged as `[AiWorldEd VR] …`.
- Or in the console: `JSON.parse(localStorage['aiworlded.vr.breadcrumbs']).join('\n')`.

The first line has the start time in UTC. Each later line has the milliseconds since that start. A healthy start reads roughly:

```
2026-12-02T14:53:18.639Z requesting immersive-vr session
+3 ms session granted (features: local-floor, bounded-floor, viewer, local)
+5 ms session visibility: visible (page visible, window focused)
+7 ms view XR-ready since page load: yes
+7 ms renderer joining session (layers feature not granted)
+10 ms page asked the session for its first frame
+16 ms renderer joined session: XRWebGLLayer 2016x2240, antialias on, scale asked 1, native 1.00, local-floor space
+123 ms editor attached to the session
+130 ms warm-up 0/203
+140 ms browser delivered XR frame 1
+141 ms first headset frame (WebGL layer)
+150 ms drawn headset frame 1
+900 ms warm-up done 203/203
+900 ms VR running
```

The **last line** tells you where it stopped. When the watchdog ended the session, the trail ends with `stalled: …`, `at the stall: …`, `session end event …` and `session ended`, so read the lines before them too:

| Line                                                                  | Meaning                                                                                                                                                                 |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `requesting immersive-vr session` (last)                              | The browser or runtime never answered the session request (permission prompt, runtime not running).                                                                     |
| `making WebGL context XR compatible` (last)                           | Moving the context to the headset's GPU hangs. Turn VR-Ready View on, reload and try again.                                                                             |
| `renderer joining session …` (last)                                   | Creating the WebGL layer or the `local-floor` reference space hangs.                                                                                                    |
| `renderer joined session: XRWebGLLayer WxH …`                         | The layer three.js made, its size, the scale asked for and the headset's native scale (1.00 = one buffer pixel per display pixel).                                      |
| `page asked the session for its first frame` missing                  | three.js never started its headset loop.                                                                                                                                |
| `browser delivered XR frame 1` missing                                | The browser never handed out a frame: the browser or runtime is waiting (layer, visibility, runtime state). Try Raw WebXR Test.                                         |
| `session visibility: hidden` or `visible-blurred`                     | The runtime hid or blurred the page (SteamVR dashboard, another app in front). Hidden sessions get no frames.                                                           |
| `headset inactive (session hidden, world held \| room keeps running)` | SteamVR paused VR (headset put down or idle, see the SteamVR section). VR waits; the watchdog does not count this time.                                                 |
| `input connected: …`                                                  | A controller or hand appeared: handedness, profiles, finger joints, gamepad buttons and axes.                                                                           |
| `laser click at 3.1 m: "Brush"`                                       | A left click of the hand's laser: how far away it hit (or `at nothing`) and the selection afterwards.                                                                   |
| `toolgun taken (toggle grip), loaded: …` / `toolgun put back`         | The toolgun went into the hand or back on the bench.                                                                                                                    |
| `toolgun fired Brush: Subtract at 3.1 m (picked it) on "Brush": ran`  | A shot: the action, where it was aimed, whether the shot picked what it hit, the selection it acted on and the result (`ran`, `not available right now`, `failed (…)`). |
| `toolgun click with Move at 3.1 m: "Brush"`                           | A laser click from the muzzle with a tool mode (or nothing) loaded, and the selection afterwards.                                                                       |
| `still hidden after 3 s: the runtime holds the session`               | The headset stayed inactive. Put it on, close the SteamVR dashboard, or turn off "Pause VR when headset is idle".                                                       |
| `headset active again after N s`                                      | The session is shown again and VR carries on where it was.                                                                                                              |
| `session ended while the headset was inactive`                        | SteamVR ended the session while paused. The editor is back on the desktop; press Start VR again.                                                                        |
| `browser: …` / `browser versions: …`                                  | The browser and its full version (Chrome or Edge). WebXR does not say which OpenXR runtime runs the session.                                                            |
| `three.js headset frame failed: …`                                    | three.js's own frame code throws before the editor's frame runs. The message names the error, and the console (F12) has the stack.                                      |
| `first headset frame (… no head pose yet)`                            | Frames arrive, but the headset has no tracking yet. Check that SteamVR tracks the headset.                                                                              |
| `headset frame failed: …`                                             | The editor's frame throws. The console has the stack.                                                                                                                   |
| `stalled: no headset frame within 8 s`                                | No frame reached the editor. The next line, `at the stall`, says how many frames were asked for and delivered.                                                          |
| `session end event by the browser or the VR runtime`                  | The browser or SteamVR ended the session, not the editor.                                                                                                               |
| `render settings not applied: …`                                      | The runtime refused foveation or the refresh rate. VR still runs with its defaults.                                                                                     |

## Leaving VR

Press **Stop VR** in the Debug Menu, or use the headset's own exit (the Meta button, the SteamVR dashboard). The editor returns to the normal viewports.

## Controller controls

The **dominant hand** (right by default) holds the laser, the toolgun, teleport and turn. The **off hand** walks, jumps, grapples and opens the keyboard. Left-handed? **Debug Menu > VR > Dominant Hand: Left** swaps the two.

On controllers, every action comes from buttons, sticks and the grip. Controllers that track fingers (Valve Index Knuckles) only move the drawn hand's fingers; a curled or sweaty hand doesn't grab, pinch or take toys. **Debug Menu > VR > Finger Gestures On Controllers** turns pinch and fist back on for them (off by default).

| Input                           | What it does                                                                                                                                                                                                                            |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Off-hand stick                  | Walk where you look (click in to run)                                                                                                                                                                                                   |
| Off-hand A / X                  | Jump                                                                                                                                                                                                                                    |
| Off-hand trigger                | Grapple beam. Rest a finger on the trigger to see an aim line and a ring where it lands; pull to fire, hold to be pulled in, let go to release                                                                                          |
| Off-hand B / Y                  | Set up the keyboard in front of you, or put it away                                                                                                                                                                                     |
| Dominant stick left / right     | Snap turn 45°                                                                                                                                                                                                                           |
| Dominant stick forward          | Aim a teleport arc, let go to jump there                                                                                                                                                                                                |
| Dominant stick back             | Undo (a firm pull back; a short buzz when there was something to undo)                                                                                                                                                                  |
| Dominant stick click            | Redo                                                                                                                                                                                                                                    |
| Dominant trigger (laser)        | Left mouse button: select, drag gizmos and bounds handles, use the active tool. The laser turns warm white and buzzes over a widget, ticks on every snap                                                                                |
| Dominant A (laser)              | Right mouse button: tool menus and cancel                                                                                                                                                                                               |
| Dominant B                      | Bring the workbench to waist height in front of you, or send it away                                                                                                                                                                    |
| Grip (squeeze)                  | Pick up a toy in reach (off the floor too), the toolgun or a workbench handle; let go mid-swing to throw                                                                                                                                |
| Grip + A / X (the toy button)   | Empty hand: take a fresh toy of the picked kind. Holding a toy: swap it for the next kind (tennis ball, soccer ball, paper plane), which grips then take                                                                                |
| Fingertip on a workbench button | Pick a tab or page, or run a tool and load it into the toolgun. **Toys** tab: which toy the toy button takes, Spawn: Here                                                                                                               |
| Dominant grip on the toolgun    | Squeeze once to take it and let go: it stays in your hand. Squeeze again to put it back on the bench (Debug Menu > VR > **Toolgun Grip: Hold** keeps it only while you squeeze). The laser leaves the muzzle; see **The toolgun** below |
| Fingertips on the keys          | Play: each finger is its own key, and how hard you strike sets the loudness (others in the room hear it too)                                                                                                                            |
| Walk in your room               | The body follows you; walls push you back                                                                                                                                                                                               |

### The toolgun

The toolgun rests in a cradle on the workbench. Squeeze the dominant grip near it to take it; it stays in your hand after you let go, and the next squeeze puts it back (or pick **Toolgun Grip: Hold** in Debug Menu > VR to hold it only while squeezing). Load it by poking a tile on the bench with the other hand.

- **Tool mode loaded** (Move, Bounds, Box Select, Edit Faces…): the trigger is the laser's click from the muzzle, so it selects and drags exactly like the hand's laser.
- **Action that changes the selection** (Brush: Subtract, Delete, Duplicate, a color, a texture, a modifier, a transform step…): fire it **at an object** and the gun first selects that object (as a laser click, with Hold Shift / Ctrl from the Laser tab applied), then runs the action on it. Fire it at empty space and it runs on the selection as it is.
- **Other actions** (Undo, Redo, menu items, Add shapes, toggles): the trigger runs them as they are; the laser does not click.
- Holding the gun with an action loaded, the trigger fires instead of clicking. To select without firing, load a tool mode such as Bounds, or put the gun back and use the hand's laser.

A click (hand or toolgun) lands where the laser pointed when the trigger started down: while the trigger travels, the laser holds still for up to 0.35 s, and the press may wobble about 2° before it counts as a drag. The release reaches the editor with the same camera as the press, so a hand that shakes while pulling still selects what it pointed at.

The laser works over the whole 3D view even when a desktop window (the Debug Menu, a dialog, a floating panel) covers the middle of the view on the monitor; only the desktop mouse is blocked by such windows. While you drag a gizmo or a bounds handle, the cursor follows the laser at the distance where the press started.

The laser ends where it hits the level (walls, floor, brushes in the collision world), or 6 m out when it hits nothing. While the trigger is held it keeps the length it had at the press (3 m when the press pointed at nothing), so the line getting shorter when you pull is normal. No stick or trackpad changes the laser's length.

The trigger counts as pulled from about 55% travel (and lets go below 35%), or as soon as the controller reports it pressed (its click), whichever comes first.

### Valve Index (Knuckles), right-handed

Chrome's Valve Index mapping (profiles `valve-index`, `generic-trigger-squeeze-touchpad-thumbstick`) has trigger, grip, trackpad, thumbstick and A, but **no B button** ([Chromium source](https://chromium.googlesource.com/chromium/src/+/HEAD/device/vr/openxr/openxr_interaction_profiles.cc)). A firm **trackpad press** therefore stands in for B. The grip reads squeeze **force**: it grabs from about 30% force and lets go below about 12%, so fingers resting curled around the handle don't count.

| Index input                   | Left hand (off hand)                                         | Right hand (dominant)                                                                                      |
| ----------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| Thumbstick                    | Walk; click in to run                                        | Left / right: snap turn. Forward: teleport. Back: undo                                                     |
| Thumbstick click              | Run                                                          | Redo                                                                                                       |
| A                             | Jump                                                         | Laser right mouse button (menus, cancel)                                                                   |
| Trackpad press (instead of B) | Keyboard in front of you, or away                            | Workbench in front of you, or away                                                                         |
| Trigger                       | Grapple: touch to aim (line and ring), pull to fire and hold | Laser left mouse button (select); fires the toolgun at what it points at                                   |
| Grip (squeeze)                | Grab a toy (also off the floor) or a bench handle; throw     | Grab a toy or a bench handle (throw on release); squeeze to take the toolgun, squeeze again to put it back |
| Grip + A                      | Toy button: fresh toy, or the next kind                      | Toy button: fresh toy, or the next kind                                                                    |
| Finger tracking               | Moves the drawn fingers only                                 | Moves the drawn fingers only                                                                               |

To check a binding, open **Debug Menu > VR > Input Test (Live, Per Hand)** while VR runs. It shows each hand's profile, whether it counts as a controller, trigger and grip values (with the grip's press and release levels), stick and trackpad, and the buttons held. Each connected input source is also logged to the start-up steps as `input connected: right, profiles valve-index …, finger joints yes, gamepad xr-standard 5 buttons 4 axes`.

To see what the headset really sends, open **Debug Menu > VR** and set **Raw Input Log: Recording**, then press the buttons. The **Raw Input Log** section lists every change of each button (value in 0.1 steps, touched, pressed) and each stick or trackpad axis (0.25 steps) per hand, with where it went: `right button 0 value 1.00 pressed touched -> laser click / toolgun fire`, followed by what happened (`trigger -> laser click at 2.6 m`, `trigger -> no laser (hand busy: …)`…). It keeps the last 400 lines. **Copy Raw Input Log** copies them together with the start-up steps; if the copy fails, select the text in the section instead.

## Hand tracking (no controllers)

Put the controllers down and the hands take over:

| Gesture                                              | What it does                                                                       |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Pinch (thumb to index) with the right hand           | The laser's trigger                                                                |
| Pinch with the left hand                             | The grapple beam                                                                   |
| Make a fist                                          | Grip: grab toys, workbench handles and the toolgun; in empty air, take a fresh toy |
| Hand on its edge, thumb up (a handshake), then pinch | Aim a teleport arc; let go of the pinch to jump                                    |
| Hand on its edge, swipe left or right                | Snap turn 45°                                                                      |
| Fingertips                                           | Press workbench buttons and play the keyboard                                      |

The gestures never use a palm turned toward your face, which is the headset's own system menu gesture.

## Your arms

Each hand shows a short sleeve, about 16 cm of forearm, that darkens into a soft cuff and fades out toward the elbow. The headset doesn't track elbows, so the editor estimates where the elbow hangs and points the forearm at it. The wrist bends at most 60°, so the forearm always runs back toward your body. When a fingertip presses a key or a button, it glows.

**Debug Menu > VR > Full Arms** draws a guessed full arm instead, with an upper sleeve up to an estimated shoulder. It's for checking the arm estimate, is off by default, and isn't remembered.

### How things look and sit in the room

- **Lighting.** The editor lights the view from your eyes, which leaves anything held close looking flat. Hands, sleeves and the toolgun therefore get their own light: brighter from above and darker underneath, a soft key light from the same direction as the editor's sun light, a warm glow at the skin's edges where light passes through it, and a faint rim. It costs a few shader instructions and no extra lights.
- **Contact shadows.** A soft shadow sits under each hand, the toolgun and every thrown toy, on the bench, an open pad, the level or the floor. It gets darker and tighter as the object comes down. Under hands and the toolgun it falls slightly away from the key light, so it shows beside them rather than hidden underneath. A toy's shadow sits right under it as a soft dark ring, so a resting ball looks grounded.
- **Fingertip glow.** Over a bench or pad key, a small warm glow appears on the key straight under your index fingertip, where the finger can't hide it. It shrinks and brightens as the finger comes within 9 cm, so you can judge depth before you touch the key.

### Toys

The tennis ball bounces like a real one: dropped from 2.54 m it comes back to about 1.4 m, as the ITF rules ask. The big soccer ball bounces like a match ball: dropped from 2 m it comes back to about 1.2 m. A rolling ball slows steadily and stops, a spinning ball keeps its spin through the flight, and bounces get quieter as they get softer. These settings are the play-mode toys' own, so they apply on the desktop too.

## Comfort

Turn on the **Comfort Vignette** to dim the edges of the view while the stick or grapple moves you. Walking in your room never triggers it. Switch it from the workbench (**Comfort** tab) or the Debug Menu's VR tab. The choice is remembered.

The left stick walks where you look. Turn on **Stick Follows Hand** (Comfort tab, or **Stick Walks** in the Debug Menu's VR tab) to walk where the left controller points instead, so you can look around while you walk. When the controller points straight up or down, the stick falls back to your view. The choice is remembered.

## The workbench

Press **B** for the bench. Its tabs hold the editor's tools and menus:

| Tab                                                                               | What's on it                                                                                                                                                                                                                                                                |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Quick                                                                             | Undo, Redo, Duplicate, Delete, Cancel / Deselect (Esc), Group, Ungroup, the clip tool's Commit / Flip / Split, and **Rename**                                                                                                                                               |
| Tools, Mode                                                                       | Tool modes (Bounds, Move, Rotate, Scale, Clip, Knife, Loop Cut, edit vertices / edges / faces) and Object / Edit mode                                                                                                                                                       |
| Brush                                                                             | Add, Subtract or Intersect for the selected brushes, Pass-Through for a selected group, and Inverted World (the solid starts filled and subtractive brushes carve rooms)                                                                                                    |
| File, Edit, Add, CSG, Object, Align, Select, Mesh, Vertex, Edge, Face, Edit Align | The desktop menus of the same names                                                                                                                                                                                                                                         |
| Inspector                                                                         | One row per part so the axes line up: **Pos X/Y/Z** and **Reset Pos**, **Rot X/Y/Z** and **Reset Rot**, **Scale X/Y/Z** and **Scale All** (uniform); **Name** is on the next page. A field tile shows its value and opens the number pad, or the text keyboard for the name |
| Transform                                                                         | Turn 90°, Tip Forward, Roll Right, Reset Rotation, Scale ×2 / ×½, Reset Scale                                                                                                                                                                                               |
| Shapes                                                                            | Box and Wedge brushes and every solid shape, CSG order To First / To Last, Convert Shape To Brushes                                                                                                                                                                         |
| Modifiers                                                                         | Add an array, mirror, shear, bevel, smooth shading or shatter modifier to the selected brush, group or modifier volume; Remove Last Modifier. The stack is listed first (**1. Linear Array ▸**): a card opens its settings, Move Up / Move Down, On and Remove              |
| Textures                                                                          | The project's textures with thumbnails; a tile applies its texture like the Texture Browser                                                                                                                                                                                 |
| Colors                                                                            | 14 material colors; the selection's color is lit                                                                                                                                                                                                                            |
| View                                                                              | Shading modes and the viewport overlays (wireframes, projected surface grid)                                                                                                                                                                                                |
| Shortcuts                                                                         | Keyboard-only commands (extrude, Tab, snap ±3 steps, toggle additive / subtractive …)                                                                                                                                                                                       |
| Toolbar                                                                           | Snapping, gizmo axes, position and stretch lock                                                                                                                                                                                                                             |
| Laser                                                                             | Hold Shift, Ctrl or Alt for every laser click (Shift adds to the selection)                                                                                                                                                                                                 |
| Toys                                                                              | The keyboard, which toy a grip takes, and the play spawn: **Spawn: Here** puts the play-mode figurine at your feet, facing where you look                                                                                                                                   |
| Comfort                                                                           | Comfort Vignette, Stick Follows Hand                                                                                                                                                                                                                                        |

Poke the bench with a fingertip, or point the laser at it and pull the trigger.

Loading, importing and exporting stay on the desktop.

### The number pad

An Inspector tile or a modifier's number setting opens a number pad over the bench on the side of your free hand (the hand that didn't press the tile), facing you with its display on top so your typing hand never covers it. Without the bench it opens in front of you, on the same side. It stays fixed to the bench while you carry it. Poke its keys or press them with the laser.

| Key           | What it does                                                                                        |
| ------------- | --------------------------------------------------------------------------------------------------- |
| 0–9, `.`      | Type a value; the display shows it next to the field's name                                         |
| ±             | Flip the sign                                                                                       |
| ⌫             | Delete the last character                                                                           |
| Enter         | Set the field and close the pad                                                                     |
| Cancel        | Close the pad and keep the field as it was                                                          |
| −step / +step | Nudge by one grid step (move snap, rotation snap or scale snap; 1 for counts) and keep the pad open |

Each Enter and each nudge is one undo step, as on the desktop Inspector. Pressing the open field's tile again closes the pad.

### The text keyboard

**Rename** on the Quick tab, or the **Name** tile on the Inspector tab, opens a compact QWERTY keyboard for the selected object's name. It needs exactly one selected object. It opens in the same place as the number pad and works the same way: poke the keys or press them with the laser.

| Key                    | What it does                                                     |
| ---------------------- | ---------------------------------------------------------------- |
| Letters, digits, `-_.` | Type; the display starts with the current name                   |
| ⇧                      | Capitalize the next letter                                       |
| Space, ⌫, Clear        | Space, delete the last character, empty the line                 |
| Enter                  | Rename and close; one undo step, the same as the Outliner rename |
| Cancel                 | Close and keep the old name                                      |

As on the desktop, spaces at either end are trimmed, an empty name keeps the old one, and locked objects can't be renamed. The keyboard closes without renaming if the selection changes while it is open.

### Modifier cards

On the Modifiers tab, press a modifier in the stack to open its card. A shape from the Shapes tab (Stairs, Cylinder, Arch…) lists its generator first, so its own settings (Target Rise, Thickness…) are edited the same way.

- **◂ name** goes back to the stack.
- **Move Up** and **Move Down** reorder it.
- **On** switches it off and on.
- **Duplicate** copies it right below itself.
- **Remove** deletes it.
- A generator's first modifier (the one that builds the shape) stays first: it can't move, be copied or removed, as on the desktop.
- A number setting (Count, Step X…) opens the number pad.
- A choice (Axis, Spacing…) steps to the next option on every press, and a switch flips.
- A texture setting (Stairs Top, Shatter Inside Texture…) steps through Default and the project's textures, with the texture's thumbnail on the tile.

Settings that do not apply to the current choice are hidden, as on the desktop: Linear Array shows **Step X/Y/Z** only when Spacing is Fixed Step or Size × Plus Step. Every change is one undo step. Object, curve and script settings are still set on the desktop.

## Trying it without a headset

**Debug Menu > VR > Start Simulator** runs the same VR session on the desktop with a simulated headset and controllers:

| Key                       | Does                                      |
| ------------------------- | ----------------------------------------- |
| W A S D (Shift runs)      | Left stick                                |
| Arrow keys                | Look around                               |
| Q / E                     | Snap turn                                 |
| Hold T                    | Teleport arc                              |
| Space                     | Jump                                      |
| Mouse, left / right click | Right hand laser, trigger / A             |
| H, then mouse wheel       | Reach the right hand out along the cursor |
| G                         | Right grip                                |
| B                         | Workbench                                 |
| F / V                     | Left trigger (grapple) / left grip        |
| Y                         | Keyboard                                  |
| Z / X                     | Right stick back (undo) / click (redo)    |
| Esc                       | Leave the simulator                       |

The Debug Menu's VR tab also lists every control, and shows headset frame timing while VR runs.
