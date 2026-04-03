export class CromwellError extends Error {
  constructor(message: string, public statusCode?: number) {
    super(message);
    this.name = 'CromwellError';
  }
}

export class WorkflowNotFoundError extends CromwellError {
  constructor(public workflowId: string) {
    super(`Workflow not found: ${workflowId}`, 404);
    this.name = 'WorkflowNotFoundError';
  }
}

export class NetworkError extends CromwellError {
  constructor(message: string, public cause?: Error) {
    super(message);
    this.name = 'NetworkError';
  }
}

export class TimeoutError extends CromwellError {
  constructor(public timeout: number) {
    super(`Request timed out after ${timeout}ms`);
    this.name = 'TimeoutError';
  }
}