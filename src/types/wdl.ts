// WDL AST Types

export interface Position {
  line: number;
  column: number;
}

export interface SourceLocation {
  start: Position;
  end: Position;
  source?: string;
}

// Base AST Node
export interface BaseNode {
  location?: SourceLocation;
}

// Import Statement
export interface ImportStmt extends BaseNode {
  type: 'ImportStmt';
  uri: string;
  alias?: string;
  namespace?: string;
}

// Workflow Declaration
export interface WorkflowDecl extends BaseNode {
  type: 'WorkflowDecl';
  name: string;
  inputs?: InputDecl[];
  outputs?: OutputDecl[];
  calls: CallStmt[];
  scatter: ScatterStmt[];
  conditionals: IfStmt[];
  parameterMeta?: Record<string, unknown>;
  meta?: Record<string, unknown>;
}

// Task Declaration
export interface TaskDecl extends BaseNode {
  type: 'TaskDecl';
  name: string;
  inputs?: InputDecl[];
  outputs?: OutputDecl[];
  command: CommandBlock;
  runtime?: RuntimeBlock;
  parameterMeta?: Record<string, unknown>;
  meta?: Record<string, unknown>;
}

// Input Declaration
export interface InputDecl extends BaseNode {
  type: 'InputDecl';
  name: string;
  dataType: string;
  optional: boolean;
  default?: Expression;
}

// Output Declaration
export interface OutputDecl extends BaseNode {
  type: 'OutputDecl';
  name: string;
  dataType: string;
  expression: Expression;
}

// Call Statement
export interface CallStmt extends BaseNode {
  type: 'CallStmt';
  name: string;
  alias?: string;
  task: string;
  inputs?: Record<string, Expression>;
  after?: string[];
}

// Scatter Statement
export interface ScatterStmt extends BaseNode {
  type: 'ScatterStmt';
  variable: string;
  collection: Expression;
  body: Array<CallStmt | ScatterStmt | IfStmt>;
}

// If Statement
export interface IfStmt extends BaseNode {
  type: 'IfStmt';
  condition: Expression;
  body: Array<CallStmt | ScatterStmt | IfStmt>;
}

// CommandBlock
export interface CommandBlock extends BaseNode {
  type: 'CommandBlock';
  parts: CommandPart[];
}

export type CommandPart = string | PlaceholderExpr;

// Placeholder Expression
export interface PlaceholderExpr extends BaseNode {
  type: 'PlaceholderExpr';
  expression: Expression;
  attribute?: string;
}

// Runtime Block
export interface RuntimeBlock extends BaseNode {
  type: 'RuntimeBlock';
  attributes: Record<string, Expression>;
}

// Expression Types
export type Expression = 
  | IdentifierExpr
  | MemberAccessExpr
  | ArrayLiteralExpr
  | ObjectLiteralExpr
  | StringLiteralExpr
  | NumberLiteralExpr
  | BooleanLiteralExpr
  | NullLiteralExpr
  | BinaryExpr
  | UnaryExpr
  | FunctionCallExpr
  | TernaryExpr;

export interface IdentifierExpr extends BaseNode {
  type: 'IdentifierExpr';
  name: string;
}

export interface MemberAccessExpr extends BaseNode {
  type: 'MemberAccessExpr';
  object: Expression;
  property: string;
}

export interface ArrayLiteralExpr extends BaseNode {
  type: 'ArrayLiteralExpr';
  elements: Expression[];
}

export interface ObjectLiteralExpr extends BaseNode {
  type: 'ObjectLiteralExpr';
  properties: Record<string, Expression>;
}

export interface StringLiteralExpr extends BaseNode {
  type: 'StringLiteralExpr';
  value: string;
}

export interface NumberLiteralExpr extends BaseNode {
  type: 'NumberLiteralExpr';
  value: number;
}

export interface BooleanLiteralExpr extends BaseNode {
  type: 'BooleanLiteralExpr';
  value: boolean;
}

export interface NullLiteralExpr extends BaseNode {
  type: 'NullLiteralExpr';
}

export interface BinaryExpr extends BaseNode {
  type: 'BinaryExpr';
  operator: string;
  left: Expression;
  right: Expression;
}

export interface UnaryExpr extends BaseNode {
  type: 'UnaryExpr';
  operator: string;
  operand: Expression;
}

export interface FunctionCallExpr extends BaseNode {
  type: 'FunctionCallExpr';
  function: Expression;
  arguments: Expression[];
}

export interface TernaryExpr extends BaseNode {
  type: 'TernaryExpr';
  condition: Expression;
  consequent: Expression;
  alternate: Expression;
}

// WDL Document (Root)
export interface WdlDocument extends BaseNode {
  type: 'WdlDocument';
  version: string;
  imports: ImportStmt[];
  workflows: WorkflowDecl[];
  tasks: TaskDecl[];
  structs?: StructDecl[];
}

export interface StructDecl extends BaseNode {
  type: 'StructDecl';
  name: string;
  fields: InputDecl[];
}