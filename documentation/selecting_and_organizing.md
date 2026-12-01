# Selecting and Organizing Objects

Selection determines what nearly every editing command will affect. The hierarchy determines how objects are named, grouped, parented, hidden, and protected.

## Object selection

Use Object Select when you want to transform complete objects or scene groups.

- Click an object to replace the selection.
- `Shift+click` adds another object.
- `Ctrl+click` toggles an object in or out.
- Drag across a viewport to select multiple visible objects.
- Click an item in the hierarchy when objects overlap or are difficult to reach.

Press `Tab` to return to Object Select from another selection tool. The status bar should read **Selection: Object**.

## Face selection

Use Face Select for surface-level work such as extrusion and per-face textures.

1. Press `Shift+Tab` or choose **Face Select** in the Tools panel.
2. Click a visible face.
3. Add more faces with selection modifiers or a drag selection.
4. Watch the face count in the status bar.

Face selection is separate from ordinary object selection. If an object command is unavailable, return to Object Select.

## Selecting through the hierarchy

The hierarchy is the safest way to select:

- Objects hidden behind other geometry.
- Groups and their children.
- Solid models and individual brushes.
- Items with similar silhouettes.

Expand a parent to see its children. A group selection may stand for the entire grouped structure, while selecting a child targets that item more narrowly.

## Rename objects

Double-click an object's name in the hierarchy, type a useful name, and commit it. Names such as `west_wall`, `door_cut`, and `spawn_platform` are easier to work with than a long list of generic cubes.

Renaming changes editor organization; it does not change geometry.

## Group and ungroup

To group:

1. Select two or more objects.
2. Choose **Edit > Group** or press `Shift+G`.

To remove a group while retaining its contents:

1. Select the group.
2. Choose **Edit > Ungroup** or press `Shift+U`.

Grouping is useful when several objects should move together or belong to one logical feature. Avoid grouping unrelated objects merely because they are currently near one another.

## Reparent with drag and drop

Drag an item in the hierarchy onto another suitable item to change its parent. Parenting affects hierarchy and can affect how transforms are inherited.

Inside a solid model the hierarchy order is the CSG order. Brushes, CSG groups
and generators (such as Column or Arch) can be dragged into CSG groups and
dropped before or after their siblings to reorder them; the solid rebuilds with
the new order. The Properties panel's **To First** and **To
Last** buttons do the same for a selected generator. A generator's pieces
combine exactly where its node sits, like a brush there: inside an additive
group a subtractive generator only cuts that group's own contents, so put it in
a subtractive group, or at the solid root after the walls, to cut the world.
Brushes and generators can never leave solid models for the world; such a
drop is refused. Modifier volumes can be dropped in and out of a solid.

### Move content to another solid model

Brushes, CSG groups (with everything inside them), generators and modifier
volumes can move to another solid model: drag them onto the other solid's root,
into one of its CSG groups, or before or after one of its rows. Or right-click
them and choose **Move To Model**, then the solid, which puts them at the end of
that solid. A multi-selection moves together, even from several solids.

Moved content stays exactly where it was in the world, even when the two solids
have different positions, rotations or scales, and keeps its names, operations,
materials and UVs. It joins the CSG order of the receiving solid where you drop
it, so the result is the same as if it had been built there. Only the two solids
involved rebuild, and one **Undo** moves everything back.

Textures look exactly as they did before the move, whatever the **UVs stick to
brush** setting of either solid. Generators whose faces use the default texture
projection (for example Stairs steps) remember the old solid's texture frame, so
their UVs do not shift with the new solid's rotation or scale; the frame is
saved, sent to collaborators, and kept when you bake the generator into
brushes. Moving the generator back to its original solid clears the frame.

A few cases can differ by a hair or not at all exactly:

- When the receiving solid is stretched unevenly (different X, Y and Z scale),
  brushes and CSG groups stay exact by baking the stretch into their geometry,
  but generators and modifier volumes keep a box shape and so cannot follow the
  stretch exactly. A local-space bevel on such a brush also changes slightly.
- Moving between a mirrored solid (negative scale) and an unmirrored one keeps
  the geometry but not a generator's texture frame.
- A bevel volume over Stairs can differ by a fraction of a texel on the small
  chamfer faces, and a shatter volume over Stairs can pick the other face's
  mapping where two steps touch.
- Overlapping array copies can differ in the last few digits, because the CSG is
  recomputed in the new solid.

A modifier volume (such as a Bevel Volume) inside a solid model follows the
same order. It affects only brushes and generators of its own parent (the CSG
group or solid root it sits in) that come before it there; anything after it,
and anything outside that parent, is never affected, so later edits to the
level cannot change what it does unless you move it. Of those, it affects only
the ones whose built geometry touches its box, the surfaces you could collide
with: a volume floating in a room's air, or in the hollow of a window, affects
nothing until it reaches a wall, a pillar or the window's sides. The built
geometry is what the earlier nodes of its parent build together, before any
volume changes it. The volume's **Affects** list shows exactly these objects,
under its parent, and unchecking one excludes it. A volume outside every solid
model works the same way on every solid, with all of a solid's brushes counted
as coming before it. Duplicating a volume inside a solid places the copy right
after it.

After reparenting, inspect the object in the viewports. The editor preserves the intended scene relationship, but a deeply nested hierarchy can make later transformations harder to reason about.

## Visibility

Temporarily hide distracting objects with their hierarchy visibility control or context action. This is useful for:

- Reaching geometry inside a room.
- Inspecting CSG results.
- Reducing visual clutter.
- Comparing alternate arrangements.

Hidden is not the same as deleted. Restore visibility from the hierarchy.

## Locking

Lock completed or reference objects so that normal edits do not move or alter them. Locked objects remain part of the scene, but editable selection operations filter them out.

If a multi-object change affects only part of the selection, check whether some items are locked.

## Duplicate and delete

- `Ctrl+D` duplicates the selection. Every kind of object can be duplicated:
  brushes, CSG groups, generators, modifier volumes, meshes, groups and whole
  solid models. A group is copied with everything inside it, nested groups
  included. Each copy goes right after its source under the same parent and
  keeps everything a saved file keeps, such as editable faces, textures,
  visibility and modifier settings. One undo removes everything the duplicate
  made.
- Hold `Alt` while dragging a selected object with a viewport transform handle
  or bounds face to create a duplicate and move the copy in one gesture. The
  original stays in place and the new copy becomes selected.
- `Delete` removes the selection.
- The Edit menu and hierarchy context menu provide the same actions.

## Copy and paste

- `Ctrl+C` copies the selected objects to the clipboard, and `Ctrl+V` pastes
  them in place as new, selected objects. The Edit menu has Copy and Paste too.
- Brushes and generators only live inside a solid model. They paste where
  Duplicate would put a copy: in the solid model of the most recent selection,
  right after it under the same parent (the solid root or a CSG group). With no
  selection inside a model they go into the active model (a copied brush
  otherwise back into its own model), and with no model at all a new solid
  model is created for them in the same undo step. A modifier volume pastes
  right after the most recent selection when that selection is inside a solid
  model, and under the world otherwise. Meshes, groups and whole solid models
  paste under the world. CSG groups inside a
  solid model cannot be copied; use Duplicate for them.
- The clipboard holds tagged JSON text, so you can paste into another editor
  window or another project. When the browser does not allow the system
  clipboard, the editor keeps its own copy.
- One paste is one undo step, and collaborators see the pasted objects.

### Modifiers and generator settings

- Every modifier and generator card's `...` menu has Copy and Paste Settings.
  Copy carries the card's settings; Paste Settings overrides every field of a
  card of the same kind with them (it is greyed out while this window holds a
  copy of another kind). Copy All Modifiers copies settings too: Paste Settings
  takes the first copied modifier of the card's kind.
- The volume's `...` menu has Copy All Modifiers and Paste Modifiers, which
  appends the copied modifiers to the selected volume or generator. Generators
  such as Column, Stairs and Arch are never pasted as modifiers.
- Each paste is one undo step.

Duplicate an object before experimenting with a destructive-looking shape change. If the result is unwanted, undo immediately with `Ctrl+Z`.
