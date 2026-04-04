// Cromwell API Types

// Workflow-level states
export type WorkflowState = 
  | 'Submitted'
  | 'Running'
  | 'Succeeded'
  | 'Failed'
  | 'Aborted'
  | 'Aborting'
  | 'On Hold';

// Call-level execution states
export type ExecutionStatus =
  | 'NotStarted'
  | 'QueuedInCromwell'
  | 'Starting'
  | 'Running'
  | 'Done'
  | 'Failed'
  | 'RetryableFailure'
  | 'Aborted';

// Workflow metadata response
export interface CromwellMetadata {
  workflowName: string;
  id: string;
  status: WorkflowState;
  start?: string;
  end?: string;
  submission?: string;
  calls: Record<string, CallAttempt[]>;
  inputs?: Record<string, unknown>;
  outputs?: Record<string, unknown>;
  workflowRoot?: string;
  actualWorkflowLanguage?: string;
  actualWorkflowLanguageVersion?: string;
  failures?: Failure[];
  parentWorkflowId?: string;
  rootWorkflowId?: string;
  labels?: Record<string, string>;
}

// Call attempt (for scattered tasks, this is an array)
export interface CallAttempt {
  executionStatus: ExecutionStatus;
  shardIndex: number;
  attempt?: number;
  start?: string;
  end?: string;
  returnCode?: number;
  inputs?: Record<string, unknown>;
  outputs?: Record<string, unknown>;
  backend?: string;
  backendStatus?: string;
  stderr?: string;
  stdout?: string;
  runtimeAttributes?: RuntimeAttributes;
  failures?: Failure[];
  subWorkflowId?: string;
  subWorkflowMetadata?: CromwellMetadata;
}

// Failure information
export interface Failure {
  causedBy?: Failure[];
  message: string;
}

// Runtime attributes
export interface RuntimeAttributes {
  memory?: string;
  cpu?: number;
  disks?: string;
  docker?: string;
  time?: string;
  [key: string]: string | number | undefined;
}

// Workflow status response
export interface WorkflowStatus {
  id: string;
  status: WorkflowState;
}

// Workflow query response
export interface WorkflowQueryResult {
  results: Array<{
    id: string;
    name: string;
    status: WorkflowState;
    submission: string;
    start?: string;
    end?: string;
    labels?: Record<string, string>;
    parentWorkflowId?: string;
    rootWorkflowId?: string;
  }>;
  totalResultsCount: number;
}

// Timing information
export interface WorkflowTiming {
  calls: Record<string, CallTiming[]>;
}

export interface CallTiming {
  shardIndex: number;
  start: string;
  end: string;
  duration: number;
}

// Cost information
export interface WorkflowCost {
  costs: Record<string, number>;
  currency: string;
}