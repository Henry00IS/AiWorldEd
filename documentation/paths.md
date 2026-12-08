# Paths

A **Path** is a line of points you draw in the scene: the bottom corners of a room, the centre of a road, the run of a staircase. A Solid Script generator reads it through a **Path** input, so one script can follow any shape you trace.

## Add a Path to a script

1. Open the script editor of a Solid Script generator and add an **Input** line with **Type** `Path`, such as `Input Wall (Path)`.
2. Use it like any other path: `Sweep Along Path Along [Wall]`, `Resample [Wall]`, or any line that takes a Path.

Adding a Path input turns on **Has Edit Mode** for the script, so its points can be reached in the scene. A new Path is a straight line two metres long.

The **Baseboard** example (Examples window, Basics) sweeps a moulding along a Path input you can edit in the scene, or link to a Path object from the inspector.

## Path objects

A **Path object** is a path that stands in the scene on its own, so several scripts can follow the same line and you can move it like any other object.

1. Select a solid model or one of its brushes and pick **Path** under **Add Shape** in the inspector. It appears as a small box with its path drawn through it.
2. Name it in the outliner, such as `Room Wall`.
3. Select it: it stays in Bounds, like any other object, so you can move or scale it. Click **Edit** at its centre to open its path tools and draw its points as described below. Everything works as for a Path input: selecting points and stretches, multi-select, X, Y and Z locks, Shift, Arcs and the other stretch kinds. Press **Esc** to go back to Bounds; click **Edit** again to draw once more. Selecting anything else, by clicking it in a view or in the outliner, returns to the usual view.

A Path object is saved with the scene, every change to it is one undo step, and it reaches everyone in an online session like any other object. Moving or turning it carries its path along.

### Follow a Path object from a script

Every Path input in the inspector has a choice beside its name: **Own Path** keeps a path of the input's own, or pick a Path object of the scene by name. While the input follows a Path object:

- The script reads that path as it lies in the scene, measured from the script origin at the centre of the generator box, so the result lines up with it in **Script Units** placement.
- Moving the Path object, or editing its points, rebuilds every script that follows it at once.
- Its points are edited on the Path object, not on the script.
- The input keeps the shape it had before it was linked. Picking **Own Path** again goes back to that shape; while no Path object has the name, the script uses it and says which name is missing.

A Path input can name a Path object under **Follows**, and then follows it as soon as the scene has one by that name.

## Repeat an object along a Path

The **Path Array** modifier repeats the object it sits on evenly along a path, from its start to its end, like fence posts along a road.

1. Select the object and pick **Path Array** under **Add Modifier**.
2. Set **Count**, the number of copies including the original.
3. Click **Edit** to draw its own path in the scene, or pick a Path object by name in the choice beside **Path** to follow it.
4. **Align** is on to begin with, so each copy turns as the path turns and rolls by the path's twists; turn it off to keep every copy facing the way the object does. A Path Array saved with Align off stays off.

Every copy sits on the path, the first one included: the centre of the object goes to the start of the path, and the others spread evenly along it up to its end (around a closed path they share the loop evenly). A new path starts at the object's centre, so the first copy stays where it is. A path the modifier follows from a Path object is used where that Path object lies, so the copies sit on its drawn line wherever the object is. With **Align** on each copy's front faces the way the path runs and its top faces up. A path with no length keeps only the original and says so. The **Path Array** example (Examples window, Built-In Modifiers) builds the same copies with **Array Along Path**.

## Draw and edit in the scene

Select the object and click **Edit** at its centre. Every Path input of the object is drawn as a line with a dot on each point. A Path object works the same way: its path tools open only after **Edit**, and they act on the whole path until you pick a point or stretch.

- **Click** a point or the line of a stretch to select it, as in the curve editor. The inspector then shows the selected points' positions, one row per axis, or the selected stretches' settings.
- **Shift+Click** adds to the selection and **Ctrl+Click** a point or line toggles it. **Drag** on empty space to box-select points; with Shift the box adds, with Ctrl it toggles.
- **Drag** a selected point to move every selected point together. With **Vertex**, **Edge** or **Face** snapping on, the point lands on the corner, edge or face under the pointer, as objects do with the move gizmo; the object being edited is never a target. Elsewhere they move on the grid plane that faces the camera most: level in the Top view, upright in the Front and Side views, and snap to the grid while grid snapping is on. Hold **Shift** while dragging to turn snapping the other way; pressing or letting go of it takes effect at once. Press **X**, **Y** or **Z** during a drag to move only along that axis, the same key again frees it. The axes follow the Global or Local transform space, as the move gizmo does. One drag is one undo step.
- **Ctrl+Click** on empty space adds a point after the last selected one (or after the last point when none is selected), on the corner, edge or face under the pointer, or else on the same plane and snapped to the grid. Click corner after corner to trace a room.
- **Double-click** the line of a stretch to add a point exactly there; the stretch keeps its shape.
- **Delete** removes the selected points; a Path always keeps two points.
- **Esc** takes back a drag in progress, then clears the selection, then returns to Bounds.
- A Bezier or Quadratic stretch shows its handles while it or its first point is selected; drag them like points, with the same snapping.

With several points or stretches selected, the inspector shows what they share and a dash where they differ; typing a value sets it on all of them.

Every change goes through the generator's input values, so it can be undone and redone, and it reaches everyone in an online session like any other setting.

## Path tools

While a path is selected, a bar of path tools floats at the bottom of the view under the pointer: click a point or the line of a stretch of a script's path, or click **Edit** on a Path object. On a Path object, selecting anything else, by clicking it in a view or in the outliner, hides the bar. While you edit a script's path, a click on another object in a view keeps the path tools; press Esc or pick a different object in the outliner to leave. Most tools act on the selected points and stretches, or on the whole path when nothing on it is selected, and each click is one undo step. Hover a tool to see its name, its key and what it does; a tool that cannot act right now is faded. While you drag a point, handle or twist close to the bar, it fades and lets the pointer through, so points under it stay in reach.

| Tool                                                         | What it does                                                                                                                                                                       |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Add Point**                                                | Adds a point after the selected point: halfway along the next stretch, or past the end of an open path by as much as the last stretch.                                             |
| **Subdivide**                                                | Adds a point halfway along each selected stretch (or the stretches either side of a selected point), keeping the shape exactly.                                                    |
| **Delete Points**                                            | Removes the selected points.                                                                                                                                                       |
| **Straight**, **Smooth**, **Bezier**, **Arc**, **Quadratic** | Gives the stretches that kind; the lit one is the kind they all share. **Straight** makes a sharp corner at a point, **Smooth** a soft one. **Quadratic** bends toward one handle. |
| **Closed**                                                   | Joins the last point back to the first, or opens the path again. A path needs three points to close.                                                                               |
| **Reverse**                                                  | Runs the path the other way; the line stays where it is.                                                                                                                           |
| **−45°**, **Twist**, **+45°**                                | Twists the path; see below. Click the twist shown between them to take it off.                                                                                                     |

### Keys

While the path tools show, these keys run them; each is one undo step. **Settings > Keyboard** lists them too.

| Key                       | Does                                         |
| ------------------------- | -------------------------------------------- |
| **E**                     | Add Point                                    |
| **K**                     | Subdivide                                    |
| **Del**                   | Delete Points                                |
| **Shift+1** … **Shift+5** | Straight, Smooth, Bezier, Arc, Quadratic     |
| **C**                     | Closed                                       |
| **Shift+R**               | Reverse                                      |
| **[** / **]**             | Twist −45° / +45°                            |
| **Shift+[** / **Shift+]** | Twist −15° / +15°                            |
| **Alt+T**                 | Take the twist off                           |
| **Ctrl+A** / **Alt+A**    | Select every point of the path / select none |

## Twist

Every point of a path has a **twist**: how far whatever follows the path, such as the profile of **Sweep Along Path**, turns about the path at that point. Positive twists turn counter-clockwise seen looking back along the path. Between two points the twist blends evenly, so a stretch from 0° to 720° makes two full turns, like a corkscrew; the stretch is drawn in enough steps for every turn to show.

- **See it**: a twisted path shows a violet line from each point toward the way its up side faces, and a violet coil round every stretch whose twist changes, one loop per full turn, so several turns read as a corkscrew. The near side of a coil is drawn bright and the far side faint, so its winding reads in every view; a stretch of a whole turn or more is labelled with its turns, such as **9 turns**, just above the coil. A coil is narrower round a short stretch, so its loops stay apart, but never thinner on screen than a few pixels. Where labels would crowd, such as on many short stretches or on coils seen end on, only those with room show, the most turns first; zoom in to see the rest. A selected point shows its line even without a twist, with a diamond on its tip.
- **Drag it**: drag the diamond on the tip of a selected point's line to twist every selected point. Go round the point to turn it, as many full turns as you like; when the path runs across the view, push the tip along instead. The twist snaps by the rotation step while grid snapping is on (hold **Shift** for the other way), **Esc** takes the drag back, and one drag is one undo step.
- **Type it**: the inspector's **Twist** row shows the twist of the selected points, or a dash where they differ; a typed twist goes to all of them.
- **Step it**: the **−45°** and **+45°** path tools, or **[** and **]**, turn the selected points, or the whole path, by 45°; with **Shift** they turn by 15°.
- A point can twist up to 3600° (ten turns) either way.
- A script reads the twists as the path's **Tilts**, as if **Set Tilt** had set them. **Sweep Along Path** turns its profile by them and adds its own **Twist** on top. **Array Along Path** with **Align** on turns each object's front the way the path runs and rolls it about the path by the tilt at its spot, counter-clockwise looking back along the path and blended between points as a sweep blends it, the same roll a sweep gives its profile there; with **Align** off, or a path without tilts, nothing rolls. **Points From Path** can write the tilt at each point to **Tilts**, for **Place At Points** to use.
- A path with no twist is stored exactly as before.
- Online, dragging a point, handle or twist holds the object for you, as dragging a gizmo does; if someone else already holds it, the drag is taken back.

## Stretch kinds

Each stretch runs from a point to the next and has its own kind, set in the inspector while it or its first point is selected:

| Kind          | Shape                                                                                                                                                    |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Straight**  | A straight line.                                                                                                                                         |
| **Quadratic** | Bends toward one **Control** handle, stored as an offset from the middle of the stretch.                                                                 |
| **Bezier**    | Leaves its start toward **Out** and comes into its end from **In**, each an offset from its point.                                                       |
| **Smooth**    | Runs through its neighbours like a rope, with no handles to set.                                                                                         |
| **Arc**       | An exact circular arc of **Arc Degrees** (1 to 359; negative bends the other way) turning about **Arc Axis** (Up, 0, 1, 0, by default, so it lies flat). |

An Arc turns counter-clockwise seen from the tip of its **Arc Axis**, the way Rotate By turns, so a stretch running to the right with Arc Axis 0, 0, 1 dips below the line in the Front view and one with 0, 1, 0 bulges toward the front in the Top view. To arch over the line instead, make Arc Degrees negative or point Arc Axis the other way (0, 0, -1). An Arc is a true circle: the points a script reads lie on the circle itself, sampled finely enough for a smooth sweep. Handles are offsets, so a curved stretch keeps its shape when you move its points. **Closed** joins the last point back to the first.

## Save and reuse a Path

A Path is stored with the generator or the Path object, so saving it as a file is optional. The inspector row of a Path input or Path object has:

- **Save Path**: downloads the path as a `.aipath` file.
- **Open Path**: reads a `.aipath` file into the input or Path object.

You can also drag a `.aipath` file from the project browser or from the desktop onto the row. A file that is not a path, or holds fewer than two points, shows why it was not opened.
