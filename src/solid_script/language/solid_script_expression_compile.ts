import { solidScriptNameIsSystem } from './solid_script_name_key.js';
import type { SolidScriptExpression } from './solid_script_ast.js';
import {
  SOLID_SCRIPT_FUNCTION_DOCS,
  solidScriptFunctionArguments,
  type SolidScriptFunctionArgument,
} from './solid_script_function_docs.js';
import { solidScriptKindFits, solidScriptKindOf, solidScriptKindsWords } from './solid_script_kinds.js';
import { solidScriptArithmeticBinary } from './solid_script_arithmetic.js';
import type { SolidScriptExpressionEvaluator } from './solid_script_expression_evaluator.js';
import { SOLID_SCRIPT_FUNCTIONS_BUILTIN } from './solid_script_functions_builtin.js';
import { solidScriptHits, solidScriptHitsBox } from './solid_script_hits.js';
import { solidScriptFunctionKey, solidScriptFunctionSpelling, solidScriptNameKey } from './solid_script_name_key.js';
import { SOLID_SCRIPT_VECTOR_AXES } from './solid_script_members.js';
import { solidScriptVectorIsFlat } from './solid_script_vector.js';
import { solidScriptSystemBareHint } from './solid_script_system_names.js';
import type { SolidScriptScope } from './solid_script_scope.js';
import { solidScriptWhereHelperFills } from './solid_script_where_helpers.js';
import { solidScriptValueShow, solidScriptValueTruthy, type SolidScriptValue } from './solid_script_value.js';
import { solidScriptValueSafe, solidScriptValueSafeTop, solidScriptValuesSafeTop } from './solid_script_number_safe.js';

/** A formula turned into a JavaScript closure. */
export type SolidScriptCompiled = (
  evaluator: SolidScriptExpressionEvaluator,
  scope: SolidScriptScope,
) => SolidScriptValue;

/** Values of the bracketed parts of one field formula while it runs. */
export interface SolidScriptSlotFrame {
  values: readonly SolidScriptValue[];
}

/** Frames of slot nodes, so a compiled slot reads its formula's values. */
const SOLID_SCRIPT_SLOT_FRAMES = new WeakMap<SolidScriptExpression, SolidScriptSlotFrame>();

/**
 * Makes a slot node that reads one value of a field formula's frame.
 *
 * @param index Slot index.
 * @param frame Frame holding the values while the formula runs.
 * @returns Slot node.
 */
export function solidScriptSlotNode(index: number, frame: SolidScriptSlotFrame): SolidScriptExpression {
  const node: SolidScriptExpression = { kind: 'slot', index };
  SOLID_SCRIPT_SLOT_FRAMES.set(node, frame);
  return node;
}

/** Official Vector axis members by name key, in X, Y, Z order. */
const SOLID_SCRIPT_MEMBERS: Readonly<Record<string, number>> = Object.fromEntries(
  SOLID_SCRIPT_VECTOR_AXES.map((axis, index) => [solidScriptNameKey(axis), index]),
);

/**
 * Closures by parsed formula; parsed formulas are kept with their fields, so
 * this lasts across runs.
 */
const SOLID_SCRIPT_COMPILED = new WeakMap<SolidScriptExpression, SolidScriptCompiled>();

/**
 * Returns the closure of a parsed formula, making it the first time.
 *
 * @param expression Parsed formula.
 * @returns Closure.
 */
export function solidScriptExpressionCompiled(expression: SolidScriptExpression): SolidScriptCompiled {
  let compiled = SOLID_SCRIPT_COMPILED.get(expression);
  if (!compiled) {
    compiled = solidScriptExpressionCompile(expression);
    SOLID_SCRIPT_COMPILED.set(expression, compiled);
  }
  return compiled;
}

/** A formula node of one kind. */
type SolidScriptExpressionOf<Kind extends SolidScriptExpression['kind']> = Extract<
  SolidScriptExpression,
  { kind: Kind }
>;

/**
 * Compiles a vector: each item is worked out in order.
 *
 * @param expression Vector node.
 * @returns Closure.
 */
function solidScriptCompileVector(expression: SolidScriptExpressionOf<'vector'>): SolidScriptCompiled {
  const items = expression.items.map(solidScriptExpressionCompiled);
  return (evaluator, scope) => {
    const values = new Array<SolidScriptValue>(items.length);
    for (let index = 0; index < items.length; index++)
      values[index] = solidScriptValueSafeTop(items[index]!(evaluator, scope));
    return values;
  };
}

/**
 * Compiles an operator before one value.
 *
 * @param expression Unary node.
 * @returns Closure.
 */
function solidScriptCompileUnary(expression: SolidScriptExpressionOf<'unary'>): SolidScriptCompiled {
  const operand = solidScriptExpressionCompiled(expression.operand);
  const operator = expression.operator;
  return (evaluator, scope) => evaluator.evaluateUnary(operator, operand(evaluator, scope));
}

/**
 * Compiles a condition ? a : b choice; only the chosen side is worked out.
 *
 * @param expression Ternary node.
 * @returns Closure.
 */
function solidScriptCompileTernary(expression: SolidScriptExpressionOf<'ternary'>): SolidScriptCompiled {
  const condition = solidScriptExpressionCompiled(expression.condition);
  const whenTrue = solidScriptExpressionCompiled(expression.whenTrue);
  const whenFalse = solidScriptExpressionCompiled(expression.whenFalse);
  return (evaluator, scope) =>
    solidScriptValueTruthy(condition(evaluator, scope)) ? whenTrue(evaluator, scope) : whenFalse(evaluator, scope);
}

/**
 * Compiles an item read such as List[2].
 *
 * @param expression Index node.
 * @returns Closure.
 */
function solidScriptCompileIndex(expression: SolidScriptExpressionOf<'index'>): SolidScriptCompiled {
  const target = solidScriptExpressionCompiled(expression.target);
  const index = solidScriptExpressionCompiled(expression.index);
  return (evaluator, scope) => evaluator.evaluateIndex(target(evaluator, scope), index(evaluator, scope));
}

/**
 * Compiles a node whose kind has no own compiler: a constant, or a walk of the
 * node by the evaluator.
 *
 * @param expression Node.
 * @returns Closure.
 */
function solidScriptCompileOther(expression: SolidScriptExpression): SolidScriptCompiled {
  if (expression.kind === 'number' || expression.kind === 'string' || expression.kind === 'boolean') {
    const value = expression.value;
    return () => value;
  }
  if (expression.kind === 'undef') return () => undefined;
  return (evaluator, scope) => solidScriptValueSafe(evaluator.evaluateWalked(expression, scope));
}

/**
 * How each kind of formula node is compiled; kinds left out are values or
 * walked.
 */
const SOLID_SCRIPT_EXPRESSION_COMPILERS: {
  readonly [Kind in SolidScriptExpression['kind']]?: (expression: SolidScriptExpressionOf<Kind>) => SolidScriptCompiled;
} = {
  slot: (expression) => solidScriptCompileSlot(expression),
  variable: (expression) => solidScriptCompileVariable(expression.name),
  vector: (expression) => solidScriptCompileVector(expression),
  call: (expression) =>
    solidScriptCompileCall(
      expression.name,
      expression.args.map((arg) => solidScriptExpressionCompiled(arg.value)),
    ),
  unary: (expression) => solidScriptCompileUnary(expression),
  binary: (expression) =>
    solidScriptCompileBinary(
      expression.operator,
      solidScriptExpressionCompiled(expression.left),
      solidScriptExpressionCompiled(expression.right),
    ),
  ternary: (expression) => solidScriptCompileTernary(expression),
  index: (expression) => solidScriptCompileIndex(expression),
  member: (expression) => solidScriptCompileMember(expression),
};

/**
 * Turns one formula node into a closure.
 *
 * @param expression Node.
 * @returns Closure.
 */
function solidScriptExpressionCompile(expression: SolidScriptExpression): SolidScriptCompiled {
  const compiler = SOLID_SCRIPT_EXPRESSION_COMPILERS[expression.kind] as
    ((expression: SolidScriptExpression) => SolidScriptCompiled) | undefined;
  return compiler ? compiler(expression) : solidScriptCompileOther(expression);
}

/**
 * Compiles a slot read: the value its formula put in its frame.
 *
 * @param expression Slot node.
 * @returns Closure.
 */
function solidScriptCompileSlot(expression: Extract<SolidScriptExpression, { kind: 'slot' }>): SolidScriptCompiled {
  const frame = SOLID_SCRIPT_SLOT_FRAMES.get(expression);
  if (!frame) throw new Error('a bracketed part of a formula was read outside its field');
  const index = expression.index;
  return () => frame.values[index];
}

/**
 * Compiles a variable read: one walk out through the scopes.
 *
 * @param name Variable name.
 * @returns Closure.
 */
function solidScriptCompileVariable(written: string): SolidScriptCompiled {
  const name = solidScriptNameKey(written);
  const hinted = solidScriptSystemBareHint(written);
  return (evaluator, scope) => {
    const home = scope.variableHome(name);
    if (home) return home.variableOwn(name);
    if (hinted && !evaluator.scriptWrites(name)) throw new Error(hinted);
    return evaluator.variableMissing(name, scope);
  };
}

/**
 * Tells that a built-in function cannot work with the values it was given, and
 * how it is written.
 *
 * @param name Function name as shown.
 * @param key Built-in function key.
 * @param values Values it was given.
 * @returns Error.
 */
function solidScriptCompileCallMistake(name: string, key: string, values: readonly SolidScriptValue[]): Error {
  const usage = SOLID_SCRIPT_FUNCTION_DOCS[key]?.usage;
  const given = values.map(solidScriptValueShow).join(', ') || 'no values';
  return new Error(`${name}() cannot use ${given}${usage ? `; write it as ${usage}` : ''}`);
}

/**
 * Runs a built-in function, including Hits and HitsBox which need the boxes of
 * the running script.
 *
 * @param key Stored name, such as hits.
 * @param builtin Ordinary implementation.
 * @param values Evaluated arguments.
 * @param evaluator Running evaluator.
 * @returns Result, or undefined when the values do not fit.
 */
function solidScriptCompileBuiltin(
  key: string,
  builtin: (args: SolidScriptValue[]) => SolidScriptValue,
  values: readonly SolidScriptValue[],
  evaluator: SolidScriptExpressionEvaluator,
): SolidScriptValue {
  if (key === 'hits') return solidScriptHits(values, (items) => evaluator.bounds(items));
  if (key === 'hits_box') return solidScriptHitsBox(values, (items) => evaluator.bounds(items));
  return builtin([...values]);
}

/**
 * Built-in functions that only give back values they were given, rearranged,
 * such as Concat or Sorted, so their result needs no look for NaN or Infinity
 * once the numbers given to them are ordinary; a long list stays fast.
 */
const SOLID_SCRIPT_FUNCTIONS_KEEPING: ReadonlySet<string> = new Set([
  'concat',
  'list',
  'slice',
  'sorted',
  'reversed',
  'unique',
  'shuffle',
  'first',
  'last',
  'item_or',
  'item_clamp',
  'item_wrap',
  'pick',
  'keys',
  'values',
]);

/**
 * Compiles Parse(text), which reads a text as a formula in the calling scope.
 *
 * @param args Compiled arguments.
 * @returns Closure.
 */
function solidScriptCompileParse(args: readonly SolidScriptCompiled[]): SolidScriptCompiled {
  return (evaluator, scope) => {
    if (args.length !== 1) throw new Error('Parse(text) takes one text');
    return evaluator.parseText(args[0]!(evaluator, scope), scope);
  };
}

/**
 * Works out the arguments of a call, then the inputs a Where helper fills in
 * from per-item values, up to the first one that has no value.
 *
 * @param args Compiled arguments.
 * @param fills Inputs filled in when left off.
 * @param evaluator Running evaluator.
 * @param scope Scope of the call.
 * @returns Values.
 */
function solidScriptCompileArgumentsRead(
  args: readonly SolidScriptCompiled[],
  fills: ReturnType<typeof solidScriptWhereHelperFills>,
  evaluator: Parameters<SolidScriptCompiled>[0],
  scope: Parameters<SolidScriptCompiled>[1],
): SolidScriptValue[] {
  const values = new Array<SolidScriptValue>(args.length);
  for (let index = 0; index < args.length; index++) values[index] = args[index]!(evaluator, scope);
  for (const fill of fills) {
    const value = (fill.variable === null ? undefined : scope.variableGet(fill.variable)) ?? fill.optional;
    if (value === undefined) break;
    values.push(value);
  }
  return values;
}

/**
 * Compiles a call; built-in functions are looked up once. A Where helper that
 * leaves off an input a per-item field fills in, such as the ID of Random, gets
 * that value, such as [$Index].
 *
 * @param written Function name as written.
 * @param args Compiled arguments.
 * @returns Closure.
 */
function solidScriptCompileCall(written: string, args: readonly SolidScriptCompiled[]): SolidScriptCompiled {
  const found = solidScriptBuiltinFind(written);
  const builtin = found ? SOLID_SCRIPT_FUNCTIONS_BUILTIN[found] : undefined;
  const name = found ? solidScriptFunctionSpelling(found) : solidScriptNameKey(written);
  if (found === 'parse') return solidScriptCompileParse(args);
  const inputs = found ? solidScriptFunctionArguments(found) : [];
  const more = inputs.find((input) => input.name === '...');
  const fills = found ? solidScriptWhereHelperFills(found, args.length) : [];
  const keeps = found !== undefined && SOLID_SCRIPT_FUNCTIONS_KEEPING.has(found);
  return (evaluator, scope) => {
    const values = solidScriptCompileArgumentsRead(args, fills, evaluator, scope);
    if (!found || !builtin) return evaluator.callUser(name, values);
    solidScriptCompileInputsCheck(name, inputs, more, values);
    if (keeps) solidScriptValuesSafeTop(values);
    const result = solidScriptCompileBuiltin(found, builtin, values, evaluator);
    if (result === undefined && found !== 'is_undef') throw solidScriptCompileCallMistake(name, found, values);
    return keeps ? result : solidScriptValueSafe(result);
  };
}

/**
 * Stops a call of a built-in function given a value of a kind one of its inputs
 * does not take, in the words its declared kinds give.
 *
 * @param name Function name as shown.
 * @param inputs Its inputs with their kinds.
 * @param more The input that takes any number of further values, if it has one.
 * @param values Values given.
 */
function solidScriptCompileInputsCheck(
  name: string,
  inputs: readonly SolidScriptFunctionArgument[],
  more: SolidScriptFunctionArgument | undefined,
  values: readonly SolidScriptValue[],
): void {
  for (let index = 0; index < values.length; index++) {
    const input = inputs[index] ?? more;
    if (!input || input.type === 'Any') continue;
    const kind = solidScriptKindOf(values[index]);
    if (!solidScriptKindFits(input.type, kind))
      throw new Error(
        `${name}() needs ${solidScriptKindsWords(input.type)} for ${solidScriptFunctionSpelling(input.name)}, not ${/^[AEIOU]/.test(kind) ? 'an' : 'a'} ${kind}: ${solidScriptValueShow(values[index])}`,
      );
  }
}

/** Works out a binary operator on any two values. */
type SolidScriptBinaryGeneral = (a: SolidScriptValue, b: SolidScriptValue) => SolidScriptValue;

/** Works out a binary operator on two numbers. */
type SolidScriptBinaryFast = (a: number, b: number) => SolidScriptValue;

/**
 * Number shortcuts of binary operators, given the general way for the cases
 * they hand back.
 */
const SOLID_SCRIPT_BINARY_FAST: Readonly<Record<string, (general: SolidScriptBinaryGeneral) => SolidScriptBinaryFast>> =
  {
    '+': () => (a, b) => a + b,
    '-': () => (a, b) => a - b,
    '*': () => (a, b) => a * b,
    '/': (general) => (a, b) => (b === 0 ? general(a, b) : a / b),
    '<': () => (a, b) => a < b,
    '<=': () => (a, b) => a <= b,
    '>': () => (a, b) => a > b,
    '>=': () => (a, b) => a >= b,
  };

/**
 * Compiles && and ||, which work out the right side only when needed.
 *
 * @param operator && or ||.
 * @param left Left side.
 * @param right Right side.
 * @returns Closure, or null for other operators.
 */
function solidScriptCompileLogical(
  operator: string,
  left: SolidScriptCompiled,
  right: SolidScriptCompiled,
): SolidScriptCompiled | null {
  if (operator === '&&')
    return (evaluator, scope) =>
      solidScriptValueTruthy(left(evaluator, scope)) && solidScriptValueTruthy(right(evaluator, scope));
  if (operator === '||')
    return (evaluator, scope) =>
      solidScriptValueTruthy(left(evaluator, scope)) || solidScriptValueTruthy(right(evaluator, scope));
  return null;
}

/**
 * Compiles a binary operator, with a fast path for two numbers.
 *
 * @param operator Operator symbol.
 * @param left Compiled left side.
 * @param right Compiled right side.
 * @returns Closure.
 */
function solidScriptCompileBinary(
  operator: string,
  left: SolidScriptCompiled,
  right: SolidScriptCompiled,
): SolidScriptCompiled {
  const logical = solidScriptCompileLogical(operator, left, right);
  if (logical) return logical;
  const general: SolidScriptBinaryGeneral = (a, b) => solidScriptValueSafe(solidScriptArithmeticBinary(operator, a, b));
  const fast = SOLID_SCRIPT_BINARY_FAST[operator]?.(general) ?? general;
  return (evaluator, scope) => {
    const a = left(evaluator, scope);
    const b = right(evaluator, scope);
    return typeof a === 'number' && typeof b === 'number' ? fast(a, b) : general(a, b);
  };
}

/**
 * Compiles a member read: a built-in value such as $Time.Year when the first
 * name is not a variable, otherwise .X, .Y or .Z of a vector.
 *
 * @param expression Member node.
 * @returns Closure.
 */
function solidScriptCompileMember(expression: Extract<SolidScriptExpression, { kind: 'member' }>): SolidScriptCompiled {
  const target = solidScriptExpressionCompiled(expression.target);
  const index = SOLID_SCRIPT_MEMBERS[solidScriptNameKey(expression.name)];
  const path = solidScriptCompileMemberPath(expression);
  return (evaluator, scope) => {
    const builtIn = path ? solidScriptCompileSystemRead(evaluator, scope, path.root, path.dotted) : undefined;
    if (builtIn !== undefined) return builtIn;
    const value = target(evaluator, scope);
    return index === 2 && solidScriptVectorIsFlat(value) ? 0 : evaluator.evaluateIndex(value, index);
  };
}

/**
 * Reads the dotted name of a member chain, such as $Math.Pi.
 *
 * @param expression Member node.
 * @returns Root and dotted keys, or null when the start is not a name.
 */
function solidScriptCompileMemberPath(
  expression: Extract<SolidScriptExpression, { kind: 'member' }>,
): { root: string; dotted: string } | null {
  const names: string[] = [];
  let part: SolidScriptExpression = expression;
  while (part.kind === 'member') {
    names.unshift(part.name);
    part = part.target;
  }
  if (part.kind !== 'variable') return null;
  const root = solidScriptNameKey(part.name);
  return { root, dotted: solidScriptNameKey([root, ...names].join('.')) };
}

/**
 * Reads a built-in value written as $Math.Pi, or tells the user to add the $
 * when the same name is written without it.
 *
 * @param evaluator Formula evaluator.
 * @param scope Scope of the running formula.
 * @param root First name, folded, such as $math or math.
 * @param dotted Whole name, folded, such as $math.pi.
 * @returns Built-in value, or undefined when this is not a built-in value.
 */
function solidScriptCompileSystemRead(
  evaluator: SolidScriptExpressionEvaluator,
  scope: SolidScriptScope,
  root: string,
  dotted: string,
): SolidScriptValue | undefined {
  if (scope.variableHas(root)) return undefined;
  if (solidScriptNameIsSystem(root)) return evaluator.systemRead(dotted.slice(1));
  const hinted = solidScriptSystemBareHint(dotted);
  if (hinted && !evaluator.scriptWrites(root)) throw new Error(hinted);
  return undefined;
}

/** Built-in function names by key, made on first use. */
let solidScriptBuiltinKeys: Map<string, string> | null = null;

/**
 * Finds a built-in function whatever its case and underscores, such as
 * CharacterCode for character_code.
 *
 * @param name Name as written.
 * @returns Stored name, or undefined for none.
 */
export function solidScriptBuiltinFind(name: string): string | undefined {
  solidScriptBuiltinKeys ??= new Map(
    Object.keys(SOLID_SCRIPT_FUNCTIONS_BUILTIN).map((stored) => [solidScriptFunctionKey(stored), stored]),
  );
  return solidScriptBuiltinKeys.get(solidScriptFunctionKey(name));
}
