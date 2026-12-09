# Navigation

Good navigation in AiWorldEd means using the Perspective view to understand the space and the orthographic views to place things accurately.

## Perspective view

The Perspective viewport uses a first-person fly camera.

| Input                     | Result                                   |
| ------------------------- | ---------------------------------------- |
| Hold right mouse and move | Look around                              |
| Right mouse + `W` / `S`   | Move forward / backward                  |
| Right mouse + `A` / `D`   | Move left / right                        |
| Right mouse + `Q` / `E`   | Move down / up                           |
| Right mouse + `Shift`     | Fly faster while using movement keys     |
| Middle-mouse drag         | Pan across the view plane                |
| Mouse wheel               | Move along the current viewing direction |

Fly and play movement use those physical key positions on every layout, including Colemak (W A R S) and AZERTY (Z Q S D). Command shortcuts still follow the typed letter.

The editor captures the pointer during right- or middle-mouse navigation so you can continue moving without hitting the viewport edge. Release the mouse button to return the pointer.

Tool shortcuts such as `W`, `E`, `P`, `T`, `A`, and the one-shot `G` / `R` / `S` transforms are deliberately suppressed while right-mouse fly navigation is active. This keeps `W` and `S` as fly movement and prevents a one-shot scale from starting while flying backward.

## Play mode physics

Play mode collides the player character with the level through Rapier. Outside play mode there is no physics at all, so editing costs nothing extra. Every brush gets its own collider, so an edit, local or from a collaborator, only rebuilds the colliders of the brushes it touched. Colliders within 8 m of the character are rebuilt in the same frame; the rest follow, nearest first, within about 1 ms per frame, and keep their old shape until then, so nothing vanishes under you.

- **Edits around the player.** A brush that lands on, under or around the character pushes it out to the nearest free spot (up first, at most 2 m sideways), lifts it on top when it is fully enclosed, or puts it back at its last safe position. Removing the floor lets it fall.
- **Third-person camera.** Hold the right mouse button in play mode to orbit the character. The camera sweeps a small sphere from the head to the wanted position and stops in front of walls, ceilings and floors, so it never looks through or hides behind geometry.
- **Toys.** Scroll the mouse wheel (or press 1, 2, 3 or 4) to pick a toy from the hotbar at the bottom of the view: 1 is empty hands, then tennis ball, soccer ball or paper plane. Ctrl+wheel zooms the third-person camera. In first person your right arm (sleeve in your color) holds the picked toy at its true size in the lower right of the view, sways while idle and bobs while you walk; hold the left mouse button to wind it back and charge a throw, then release so it swings forward from the shoulder and leaves from where the hand is when it lets go (pulled back when that point is inside a wall). A short click still throws. The arm is drawn by its own camera with a fixed field of view over the world, so it never clips into walls. In third person your character holds it in its right hand, and other players see what you hold. Hold and release the left mouse button to use it:
  - **Tennis ball.** Thrown in your color where you look (14 m/s with a slight upward lift). Balls bounce with a sound (72 % of the speed is kept), roll, come to rest and fall again when the floor under them is removed.
  - **Soccer ball.** Placed on the ground in front of you as soon as you press (in front of a wall when one is closer). It does not move until a player runs into it, which kicks it; tennis balls barely nudge it.
  - **Paper plane.** Thrown gently (6 m/s) and glides: it climbs a little, arcs down, pulls out of steep dives in a down-then-up swoop, skids over the floor to a halt on landing and flies on when it slides off a ledge.
  - Each player has at most 4 toys of any kind; a fifth replaces their oldest. Toys exist only while you are in play mode. They bounce off each other and off players, and walking players push them, but toys never push players. They are never picked, selected, saved, undone or used for CSG.
- **Gear.** The gear key (`Q` by default, Settings › Keyboard › Next Gear) cycles the gear you wear in play mode: Gravity Boots, then Wall Climbing Kit, then No Gear, and round again. Play mode starts with No Gear. Each press names the new gear in the status bar and shows it in the gear slot of the toy bar. While the keyboard is out, the letter keys play notes, so the gear key does nothing then.
  - **Gravity Boots.** The surface under your feet counts as down: you walk up slopes, step from the floor onto a wall and wrap around outer edges, and in the air the nearest surface pulls you, so a jump can land on a wall or circle a block like a small moon. Without the boots, world gravity pulls and you turn upright while falling.
  - **Wall Climbing Kit.** On a wall at least 70° steep you cling to it facing the wall: forward and back climb up and down, left and right go sideways, and jump pushes off. Climbing up stops at the top edge with your hands on it and pulls you up from there; under an overhang with an edge you hang from that edge instead.
  - **Ledge Grab and Hang.** Airborne, you grab a ledge within reach whatever gear you wear. Hanging from it, moving sideways shimmies along the edge and around corners, moving toward the wall or jumping pulls you up onto the top, and moving away or touching the ground lets go.
- **In a room.** Your editor simulates your toys, and everyone else draws them a quarter second in the past, without physics of their own. Your toys bounce off other players and off the toys of others, which do not move for you. Someone who joins later sees resting toys right away. Toys are a low-priority extra: they never delay edits, and they vanish when their player leaves play mode or the room.

## Top, Front, and Side views

The three orthographic views use simpler CAD-style navigation.

| Input            | Result   |
| ---------------- | -------- |
| Right-mouse drag | Pan      |
| Mouse wheel up   | Zoom in  |
| Mouse wheel down | Zoom out |

These views stay aligned to a world plane:

- Top is ideal for room footprints, corridors, and horizontal spacing.
- Front is useful for height, vertical placement, and front silhouettes.
- Side is useful for depth, slopes, and side silhouettes.

## Frame the work

Use framing whenever you become lost or a newly created object is not visible.

- `F` frames the current selection.
- `Shift+F` fits all viewports.
- The Fit icon in a viewport header frames the selection in that individual view.

If nothing is selected, a fit action may use the scene's available bounds or report that there is nothing suitable to frame.

## A reliable editing rhythm

For architectural work:

1. Establish the footprint in Top view.
2. Check height in Front or Side view.
3. Inspect the volume from Perspective.
4. Press `F` frequently as the selection changes.

For small props:

1. Select the object in the hierarchy.
2. Frame it in Perspective.
3. Use an orthographic view for precise axis edits.
4. Return to Perspective to judge the final form.

## Navigation settings

Open Settings and use the Mouse tab to adjust:

- Look sensitivity and X/Y inversion.
- Pan sensitivity and X/Y inversion.
- Fly movement speed.
- Movement sensitivity.
- Mouse-wheel inversion.
- Optional alternate camera movement behaviors.

If the camera feels wrong, adjust one category at a time. Start with look sensitivity, then movement speed, then inversion preferences.
