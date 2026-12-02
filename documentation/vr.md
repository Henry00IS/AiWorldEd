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

## Leaving VR

Press **Stop VR** in the Debug Menu, or use the headset's own exit (the Meta button, the SteamVR dashboard). The editor returns to the normal viewports.

## Controller controls

| Input                            | What it does                                                                                                                                                      |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Left stick                       | Walk where you look (click in to run)                                                                                                                             |
| Right stick left / right         | Snap turn 45°                                                                                                                                                     |
| Right stick forward              | Aim a teleport arc, let go to jump there                                                                                                                          |
| X                                | Jump                                                                                                                                                              |
| Right trigger (laser)            | Left mouse button: select, drag gizmos and bounds handles, use the active tool. The laser turns warm white and buzzes over a widget, and ticks on every snap step |
| A (laser)                        | Right mouse button: tool menus and cancel                                                                                                                         |
| B                                | Bring the workbench to waist height in front of you, or send it away                                                                                              |
| Fingertip on a workbench button  | Pick a tab or page, or run a tool and load it into the toolgun                                                                                                    |
| Grip on a workbench handle       | Carry and turn the workbench                                                                                                                                      |
| Right grip on the toolgun        | Pick it up; the laser leaves the muzzle, and the trigger fires a loaded action (Add Cube, Delete, Undo…) or clicks for a loaded tool mode (Move, Bounds…)         |
| Grip near a toy, or in empty air | Pick up the toy, or take a fresh one; let go mid-swing to throw it                                                                                                |
| Left trigger                     | Fire the grapple beam; hold to be pulled in, let go to release                                                                                                    |
| Y                                | Set up the keyboard in front of you, or put it away                                                                                                               |
| Fingertips on the keys           | Play: each finger is its own key, and how hard you strike sets the loudness (others in the room hear it too)                                                      |
| Walk in your room                | The body follows you; walls push you back                                                                                                                         |

## Hand tracking (no controllers)

Put the controllers down and the hands take over:

| Gesture                                              | What it does                                       |
| ---------------------------------------------------- | -------------------------------------------------- |
| Pinch (thumb to index) with the right hand           | The laser's trigger                                |
| Pinch with the left hand                             | The grapple beam                                   |
| Make a fist                                          | Grip: grab toys, workbench handles and the toolgun |
| Hand on its edge, thumb up (a handshake), then pinch | Aim a teleport arc; let go of the pinch to jump    |
| Hand on its edge, swipe left or right                | Snap turn 45°                                      |
| Fingertips                                           | Press workbench buttons and play the keyboard      |

The gestures never use a palm turned toward your face, which is the headset's own system menu gesture.

## Your arms

Each hand shows a short sleeve, about 16 cm of forearm, that dissolves toward the elbow. The headset doesn't track elbows, so the editor estimates where the elbow hangs and points the forearm at it. The wrist bends at most 60°, so the forearm always runs back toward your body. When a fingertip presses a key or a button, it glows.

**Debug Menu > VR > Full Arms** draws a guessed full arm instead, with an upper sleeve up to an estimated shoulder. It's for checking the arm estimate, is off by default, and isn't remembered.

## Comfort

Turn on the **Comfort Vignette** to dim the edges of the view while the stick or grapple moves you. Walking in your room never triggers it. Switch it from the workbench (**Comfort** tab) or the Debug Menu's VR tab. The choice is remembered.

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
| Esc                       | Leave the simulator                       |

The Debug Menu's VR tab also lists every control, and shows headset frame timing while VR runs.
