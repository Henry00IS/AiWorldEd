/**
 * Server instructions sent with the MCP initialize answer: how the tools are
 * named and the shortest path to building something.
 */
export const MCP_SERVER_INSTRUCTIONS = [
  'AiWorldEd level editor. Coordinates: right-handed, Y up, meters, rotations in degrees.',
  '',
  'Tool names follow category_subject_verb (category first, verb last), e.g. brush_box_add, modifier_parameters_set. Tools are listed grouped by category; reads come before edits.',
  '',
  'Workflow:',
  '1. editor_context_get, then scene_hierarchy_get to see what exists.',
  '2. Build objects with geometry_script_build. A Solid Script is a list of block lines {command, values}, or the clipboard wrapper {format: "aiworlded-solidscript-lines", lines: [...]} from a copied script. Field values are plain text without quotes: "1, 2, 3", [Name] for a variable, [=formula] for a calculation, Yes or No for a switch. Solids sit on the origin (the center of the generator) by default (Center, Center, Center). Use geometry_script_command_search or geometry_script_command_get to look up the blocks you need: every field, the words it takes, its defaults and what stops it. geometry_script_reference_get explains coordinates, formulas, members, system values, ranges such as [0:2], list comprehensions such as [=[for (i = [0:2]) i * 2]], and common mistakes. geometry_script_example_list and geometry_script_example_get show ready scripts. geometry_script_preview checks the lines first and returns solids with centers and bounds, plus Echo text and warnings. To change the script open in the editor, use geometry_script_editor_get and geometry_script_editor_set; for a Solid Script generator in the level, use geometry_script_generator_get and geometry_script_generator_set.',
  '3. Generators and modifiers (Cylinder, Sphere, Torus, Curved Stairs, Column, Arch and more; arrays, bevel, ...): modifier_kind_list with kindId shows every property with its tooltip, range and choices; modifier_generator_create and modifier_parameters_set build and tune them. A solidScript generator or solidScriptModifier keeps a named SolidScript of the same block lines in the level; geometry_script_generator_set writes its lines and the values of its input lines, geometry_script_command_list lists the commands. Input Objects passes received solids on (Clip of [$Input.Objects] above that line cuts the received units). Transform UVs Offset shifts U and V per copy, Readable Text keeps lettering readable on a mirrored copy, and Textures is Move With Shape or World Aligned, on any solid. The Built-In Modifier examples (Shear, Linear Array, Radial Array, Transform Array, Path Array and Mirror, including Bisect and Flip) match the inspectors of those modifiers.',
  '4. Curves (column profiles and other curve properties): curve_get reads points and handles, curve_point_set and curve_segment_set fix single points and segments, curve_path_set accepts SVG path data.',
  '5. Textures: texture_list, texture_face_list for a solid, then texture_face_assign and texture_uv_set / texture_uv_align / texture_uv_scale / texture_uv_offset / texture_uv_rotate.',
  '6. Anything else a user clicks: editor_menu_list, then editor_menu_run.',
  '7. view_capture to look at the result. history_undo reverts any step.',
  '',
  'Every edit is one undo step and works the same in a shared multiplayer room as a user edit. A failed result with error "locked" or "busy" means another member is editing; try again or pick another object.',
].join('\n');
