import type { EditorApiParts } from '@/ai/client/editor_api_parts.js';
import type { GeometrySolidScriptArgs } from '@/ai/client/editor_api_geometry.js';
import {
  EditorApiGeometryScript,
  type GeometryScriptGeneratorSetArgs,
} from '@/ai/client/editor_api_geometry_script.js';
import type { McpToolSchema } from '@/ai/shared/mcp_tool_definition.js';
import type { McpTool } from '@/ai/client/tools/mcp_tool.js';
import { McpToolGroup } from '@/ai/client/tools/mcp_tool_group.js';
import { MCP_SCHEMA_OPERATION, MCP_SCHEMA_VECTOR3 } from '@/ai/client/tools/mcp_tool_schema.js';
import { SOLID_SCRIPT_REFERENCE_SUMMARY } from '@/solid_script/reference/solid_script_reference.js';

/** A script as block lines, shared by every tool that takes one. */
const MCP_GEOMETRY_SCRIPT_LINES_TEXT =
  'The script as block lines, in order, exactly like the script editor: there is no code text. A bare list of {command, values} lines, or the clipboard wrapper {format: "aiworlded-solidscript-lines", lines: [...]} from a copied script, both work. Blocks such as transform, hull or repeat hold the lines up to their {command: "end"}; {command: "blank"} is an empty line. Solids are centered on the origin, the center of the generator (or the build position), so no Transform is needed to place them. Example of a wall with a doorway: [{command: "cube", values: {size: "4, 3, 0.2", anchor: "Center, Center, Center"}}, {command: "transform", values: {move: "0, -0.45, 0"}}, {command: "cube", values: {size: "1, 2.1, 0.4", anchor: "Center, Center, Center", mode: "Subtractive"}}, {command: "end"}]. Errors name the line number in this list, counting from 1.';

const MCP_GEOMETRY_SCRIPT_LINE_ITEMS = {
  type: 'object',
  properties: {
    command: {
      type: 'string',
      description: 'Command id from geometry_script_command_search or geometry_script_command_get.',
    },
    values: {
      type: 'object',
      description:
        'Field values by key, always plain-text strings without quotes: a number "2", a list "1, 2, 3", points "0, 0; 1, 0; 0, 1", Yes or No, a variable "[Width]", a formula "[=[Width] * 2]", or text mixing them "Width is [Width]"; $[ $] $$ write literal brackets and dollars; name fields take a plain name; missing keys keep their defaults.',
      additionalProperties: { type: 'string' },
    },
  },
  required: ['command'],
};

/** A script as block lines, or the clipboard wrapper around one. */
const MCP_GEOMETRY_SCRIPT_LINES = {
  description: MCP_GEOMETRY_SCRIPT_LINES_TEXT,
  anyOf: [
    { type: 'array', items: MCP_GEOMETRY_SCRIPT_LINE_ITEMS, description: MCP_GEOMETRY_SCRIPT_LINES_TEXT },
    {
      type: 'object',
      properties: {
        format: { type: 'string', description: 'Must be "aiworlded-solidscript-lines" when this wrapper is used.' },
        lines: { type: 'array', items: MCP_GEOMETRY_SCRIPT_LINE_ITEMS },
      },
      required: ['lines'],
    },
  ],
};

/** Input schema shared by build and preview. */
const MCP_GEOMETRY_SCRIPT_BUILD_SCHEMA: McpToolSchema = {
  type: 'object',
  properties: {
    lines: MCP_GEOMETRY_SCRIPT_LINES,
    modelId: { type: 'string', description: 'Solid model to add to; omit to create a new solid model.' },
    parentGroupId: { type: 'string', description: 'CSG group of modelId to add under; omit for the model root.' },
    name: {
      type: 'string',
      description: 'New model name when modelId is omitted, otherwise a prefix for every created name.',
    },
    position: {
      ...MCP_SCHEMA_VECTOR3,
      description: 'Editor world offset (Y-up) added to the whole result; default origin.',
    },
    operation: {
      ...MCP_SCHEMA_OPERATION,
      description:
        'Operation of every top-level result; subtractive carves the result out of existing solids. Default additive.',
    },
  },
  required: ['lines'],
};

/** The generator argument of the script generator tools. */
const MCP_GEOMETRY_SCRIPT_OBJECT = {
  type: 'string',
  description: 'SolidScript generator node id (modifier_generator_create kind solidScript).',
};

/** Input schema of geometry_script_generator_get. */
const MCP_GEOMETRY_SCRIPT_GET_SCHEMA: McpToolSchema = {
  type: 'object',
  properties: { objectId: MCP_GEOMETRY_SCRIPT_OBJECT },
  required: ['objectId'],
};

/** Input schema of geometry_script_generator_set. */
const MCP_GEOMETRY_SCRIPT_SET_SCHEMA: McpToolSchema = {
  type: 'object',
  properties: {
    objectId: MCP_GEOMETRY_SCRIPT_OBJECT,
    name: { type: 'string', description: 'New script name, shown in the inspector and used for its file.' },
    lines: {
      ...MCP_GEOMETRY_SCRIPT_LINES,
      description: `New script; omit to keep the lines. ${MCP_GEOMETRY_SCRIPT_LINES.description}`,
    },
    placement: {
      type: 'string',
      enum: ['origin', 'fit', 'stretch'],
      description:
        "'origin' keeps script units around the box's center, 'fit' scales uniformly into the box, 'stretch' fills it.",
    },
    inputs: {
      type: 'object',
      additionalProperties: { type: ['number', 'string', 'boolean'] },
      description:
        'Values for the Input lines of the script, by input name, like the inspector sets them, e.g. {"steps": 12, "rails": "yes"}; inputs left out keep their value. Each runs the script\'s When Input Changes blocks, which may change values; their messages come back as notices.',
    },
    press: {
      type: 'string',
      description:
        'Name of a button Input to press after the inputs, running its When Button Pressed blocks like a click in the inspector.',
    },
  },
  required: ['objectId'],
};

/** Input schema of geometry_script_command_get. */
const MCP_GEOMETRY_SCRIPT_COMMAND_GET_SCHEMA: McpToolSchema = {
  type: 'object',
  properties: {
    commands: {
      description: 'A command id or label, or a list of them, such as "cube" or ["Scatter Inside", "for_each"].',
      anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
    },
  },
  required: ['commands'],
};

/** Input schema of geometry_script_command_search. */
const MCP_GEOMETRY_SCRIPT_COMMAND_SEARCH_SCHEMA: McpToolSchema = {
  type: 'object',
  properties: {
    query: { type: 'string', description: 'Words to search for, such as scatter or Project UVs.' },
  },
  required: ['query'],
};

/** Input schema of geometry_script_example_get. */
const MCP_GEOMETRY_SCRIPT_EXAMPLE_GET_SCHEMA: McpToolSchema = {
  type: 'object',
  properties: {
    example: { type: 'string', description: 'Example id or name, such as doorway or Icosphere.' },
  },
  required: ['example'],
};

/** Input schema of geometry_script_editor_set. */
const MCP_GEOMETRY_SCRIPT_EDITOR_SET_SCHEMA: McpToolSchema = {
  type: 'object',
  properties: {
    name: { type: 'string', description: 'New script name, shown in the inspector and used for its file.' },
    lines: {
      ...MCP_GEOMETRY_SCRIPT_LINES,
      description: `New script; omit to keep the lines. ${MCP_GEOMETRY_SCRIPT_LINES_TEXT}`,
    },
  },
};

/**
 * Geometry languages: describe solids in an existing standard instead of
 * computing solid math.
 */
export class McpToolsGeometry extends McpToolGroup {
  readonly category = 'geometry';
  readonly summary =
    'Geometry languages: describe solids as a Solid Script and get ordered solids and groups in one undo step.';

  /**
   * Creates the group.
   *
   * @param parts Editor API implementation parts.
   */
  constructor(private readonly parts: EditorApiParts) {
    super();
    this.script = new EditorApiGeometryScript(parts.host);
  }

  /** Script generator reads and writes. */
  private readonly script: EditorApiGeometryScript;

  /**
   * Returns the geometry tools.
   *
   * @returns Tools.
   */
  tools(): McpTool[] {
    return [...this.buildTools(), ...this.referenceTools(), ...this.generatorTools()];
  }

  /**
   * Returns the tools that run Solid Script lines into solids.
   *
   * @returns Tools.
   */
  private buildTools(): McpTool[] {
    return [
      {
        name: 'geometry_script_preview',
        description: `Dry run of geometry_script_build: runs Solid Script block lines and returns the solid/group tree with operations, centers and bounds without changing the scene. ${SOLID_SCRIPT_REFERENCE_SUMMARY}`,
        inputSchema: MCP_GEOMETRY_SCRIPT_BUILD_SCHEMA,
        mutates: false,
        run: (args) => this.parts.geometry.solidScriptPreview(args as unknown as GeometrySolidScriptArgs),
      },
      {
        name: 'geometry_script_build',
        description: `Builds solids from Solid Script block lines as solids and groups in one undo step. The easiest way to make rooms, doorways, stairs, arches and columns: no plane or clip math needed. ${SOLID_SCRIPT_REFERENCE_SUMMARY}`,
        inputSchema: MCP_GEOMETRY_SCRIPT_BUILD_SCHEMA,
        mutates: true,
        run: (args) => this.parts.geometry.solidScriptBuild(args as unknown as GeometrySolidScriptArgs),
      },
    ];
  }

  /**
   * Returns the tools that explain the SolidScript language and its commands.
   *
   * @returns Tools.
   */
  private referenceTools(): McpTool[] {
    return [...this.languageTools(), ...this.commandTools(), ...this.exampleTools()];
  }

  /**
   * Returns the tools that return the whole SolidScript reference or command
   * list.
   *
   * @returns Tools.
   */
  private languageTools(): McpTool[] {
    return [
      {
        name: 'geometry_script_reference_get',
        description:
          'Returns the full Solid Script reference: coordinates and units, how block lines nest, values and formulas (including ranges and list comprehensions), members and system values, every command with its fields, defaults and what stops it, examples and common mistakes. Use geometry_script_command_search or geometry_script_command_get when you only need a few blocks.',
        inputSchema: { type: 'object', properties: {} },
        mutates: false,
        run: () => this.script.reference(),
      },
      {
        name: 'geometry_script_command_list',
        description:
          'Lists every Solid Script command: id, category, fields with hints, defaults, the words each field takes, whether it may stay empty, the kinds it accepts, manual, what stops each, and an example line. Prefer geometry_script_command_search or geometry_script_command_get when you only need a few blocks.',
        inputSchema: { type: 'object', properties: {} },
        mutates: false,
        run: () => this.script.commandList(),
      },
    ];
  }

  /**
   * Returns the tools that look up SolidScript commands by id, label or words.
   *
   * @returns Tools.
   */
  private commandTools(): McpTool[] {
    return [
      {
        name: 'geometry_script_command_get',
        description:
          'Returns one or more Solid Script commands by id or label, such as "cube" or "Project Path UVs", with the same fields as geometry_script_command_list.',
        inputSchema: MCP_GEOMETRY_SCRIPT_COMMAND_GET_SCHEMA,
        mutates: false,
        run: (args) => this.script.commandGet(args['commands']),
      },
      {
        name: 'geometry_script_command_search',
        description:
          'Finds Solid Script commands whose names or help match a search, such as "scatter" or "project uvs". Returns the same command records as geometry_script_command_get, best match first.',
        inputSchema: MCP_GEOMETRY_SCRIPT_COMMAND_SEARCH_SCHEMA,
        mutates: false,
        run: (args) => this.script.commandSearch(args['query']),
      },
    ];
  }

  /**
   * Returns the tools that list and read the built-in SolidScript examples.
   *
   * @returns Tools.
   */
  private exampleTools(): McpTool[] {
    return [
      {
        name: 'geometry_script_example_list',
        description:
          'Lists the built-in Solid Script examples, the same ones the Examples window shows: id, name, group, a short summary and how many lines each has.',
        inputSchema: { type: 'object', properties: {} },
        mutates: false,
        run: () => this.script.exampleList(),
      },
      {
        name: 'geometry_script_example_get',
        description:
          'Returns one built-in Solid Script example by id or name, such as "doorway" or "Icosphere", including its command lines.',
        inputSchema: MCP_GEOMETRY_SCRIPT_EXAMPLE_GET_SCHEMA,
        mutates: false,
        run: (args) => this.script.exampleGet(args['example']),
      },
    ];
  }

  /**
   * Returns the tools of SolidScript generators, which keep a script in the
   * level and rebuild its solids whenever the script or the box changes.
   *
   * @returns Tools.
   */
  private generatorTools(): McpTool[] {
    return [...this.editorTools(), ...this.generatorScriptTools()];
  }

  /**
   * Returns the tools that read and replace the script open in the script
   * editor.
   *
   * @returns Tools.
   */
  private editorTools(): McpTool[] {
    return [
      {
        name: 'geometry_script_editor_get',
        description:
          "Reads the script open in the script editor: its name, block lines, placement, inputs, solid count and first error. Fails when no script editor is open; use geometry_script_generator_get with that generator's objectId, or open the script from the inspector.",
        inputSchema: { type: 'object', properties: {} },
        mutates: false,
        run: () => this.script.editorGet(),
      },
      {
        name: 'geometry_script_editor_set',
        description:
          "Replaces the name or command lines of the script open in the script editor, as one step of that editor's history. Fails when no script editor is open; use geometry_script_generator_set with that generator's objectId, or open the script from the inspector.",
        inputSchema: MCP_GEOMETRY_SCRIPT_EDITOR_SET_SCHEMA,
        mutates: true,
        run: (args) => this.script.editorSet(args as { name?: string; lines?: unknown }),
      },
    ];
  }

  /**
   * Returns the tools that read and replace the script of a SolidScript
   * generator in the level.
   *
   * @returns Tools.
   */
  private generatorScriptTools(): McpTool[] {
    return [
      {
        name: 'geometry_script_generator_get',
        description:
          'Reads the script of a SolidScript generator: its name, block lines with values and how the editor lists each, placement, its Input lines with their values, group and whether they are shown, Input Note texts, solid count and first error.',
        inputSchema: MCP_GEOMETRY_SCRIPT_GET_SCHEMA,
        mutates: false,
        run: (args) => this.script.generatorGet(String(args['objectId'] ?? '')),
      },
      {
        name: 'geometry_script_generator_set',
        description:
          'Replaces the name, command lines, placement and input values of a Solid Script generator in one undo step; the generator rebuilds its solids. Turn it into ordinary solids with modifier_stack_bake, the Convert to Brush button.',
        inputSchema: MCP_GEOMETRY_SCRIPT_SET_SCHEMA,
        mutates: true,
        run: (args) => this.script.generatorSet(args as unknown as GeometryScriptGeneratorSetArgs),
      },
    ];
  }
}
