// Internal Graph Types

import { ExecutionStatus } from './cromwell';

// Graph Node (static from WDL)
export interface WdlGraphNode {
  id: string;                    // Fully qualified name: "workflow.subworkflow.task"
  name: string;                  // Short name: "HaplotypeCaller"
  type: 'workflow' | 'subworkflow' | 'task';
  parent: string | null;         // Parent workflow ID
  children: string[];            // Child call IDs
  source: string;                // WDL file path
  scatter?: boolean;             // Is this a scattered call?
  condition?: string;            // Conditional execution expression
  alias?: string;                // Call alias
  dependencies?: string[];       // Short sibling names this call depends on (data flow)
}

// Call Graph (built from WDL)
export interface CallGraph {
  nodes: WdlGraphNode[];
  imports: Map<string, string>;  // namespace -> file path
  rootWorkflow: string;          // Root workflow name
}

// Graph Node (merged with Cromwell state)
export interface GraphNode {
  id: string;
  name: string;
  type: 'workflow' | 'subworkflow' | 'task' | 'scatter-group';
  parent: string | null;
  children: string[];
  
  // Execution state (from Cromwell)
  state: ExecutionStatus | 'PartialFailure' | 'Unknown';
  
  // For scatter groups
  scatter?: {
    total: number;
    shards: ScatterShard[];
    progress: ScatterProgress;
    expanded: boolean;
  };
  
  // Partial failure tracking
  failureSummary?: {
    failed: number;
    total: number;
    failedChildren: string[];
  };
  
  // Timing
  start?: string;
  end?: string;
  duration?: number;
  
  // Cromwell metadata
  subWorkflowId?: string;
  returnCode?: number;
  stderr?: string;
  stdout?: string;
  failures?: Array<{
    message: string;
    causedBy?: Array<{ message: string }>;
  }>;
  
  // Visual properties (set by styler)
  depth: number;
  x?: number;
  y?: number;
  width?: number;                // Set by ELKLayout for container nodes (workflow/subworkflow)
  height?: number;               // Set by ELKLayout for container nodes
  radius: number;
  scale: number;
  translateZ: number;
}

// Scatter Shard
export interface ScatterShard {
  id: string;                    // "workflow.task.0"
  shardIndex: number;
  state: ExecutionStatus;
  start?: string;
  end?: string;
  returnCode?: number;
  failures?: Array<{ message: string }>;
}

// Scatter Progress
export interface ScatterProgress {
  total: number;
  done: number;
  running: number;
  failed: number;
  queued: number;
}

// Graph Edge
export interface GraphEdge {
  source: string;
  target: string;
  type: 'parent-child' | 'dependency';
}

// Full Graph
export interface RenderGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  rootId: string;
}

// Import Source
export interface ImportSource {
  uri: string;
  namespace?: string;
  content?: string;
}

// State propagation result
export interface PropagatedState {
  state: ExecutionStatus | 'PartialFailure';
  failureCount?: number;
  failedChildren?: string[];
}