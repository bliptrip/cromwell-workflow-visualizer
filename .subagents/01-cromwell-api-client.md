# Subagent Task: Implement Cromwell API Client

## Overview
Implement a TypeScript HTTP client for the Cromwell workflow engine API. This client will fetch workflow execution metadata from Cromwell servers.

## Target Files
Create the following files:
- `src/api/cromwell-client.ts` - Main API client
- `src/api/poll-manager.ts` - Polling lifecycle manager
- `src/api/errors.ts` - Custom error classes
- `src/api/index.ts` - Barrel export

## Context
This is part of a workflow visualization library. The API client fetches execution state from Cromwell to display in a D3.js graph.

## Types (Already Defined)
The types in `src/types/cromwell.ts` are already defined and should be imported:

```typescript
import { 
  WorkflowState, 
  ExecutionStatus, 
  CromwellMetadata, 
  CallAttempt,
  WorkflowStatus 
} from '../types/cromwell';
```

## API Endpoints to Implement

### 1. Get Workflow Status
```
GET /api/workflows/v1/{workflowId}/status
Response: { id: string, status: WorkflowState }
```

### 2. Get Workflow Metadata
```
GET /api/workflows/v1/{workflowId}/metadata?expandSubWorkflows=true
Response: CromwellMetadata (complex nested object)
```

### 3. Query Workflows (Optional)
```
GET /api/workflows/v1/query?status=Running
POST /api/workflows/v1/query (with filters in body)
```

## Implementation Requirements

### CromwellClient Class (`cromwell-client.ts`)

```typescript
export class CromwellClient {
  private baseUrl: string;
  
  constructor(baseUrl: string = 'http://localhost:8000');
  
  // Fetch workflow status
  async getStatus(workflowId: string): Promise<WorkflowStatus>;
  
  // Fetch full metadata
  async getMetadata(
    workflowId: string,
    options?: { expandSubWorkflows?: boolean }
  ): Promise<CromwellMetadata>;
  
  // Query workflows (optional)
  async query(filters?: Record<string, string>): Promise<WorkflowQueryResult>;
}
```

**Implementation Notes:**
- Use native `fetch` API (no axios)
- Handle JSON parsing errors
- Include request timeout (30 seconds default)

### PollManager Class (`poll-manager.ts`)

```typescript
export interface PollOptions {
  interval: number;        // milliseconds
  maxRetries: number;      // default 3
  backoffMultiplier: number; // default 2
}

export class PollManager {
  private client: CromwellClient;
  private intervalId?: NodeJS.Timeout;
  private isPolling: boolean;
  
  constructor(client: CromwellClient);
  
  // Start polling
  start(
    workflowId: string, 
    options: PollOptions,
    callback: (metadata: CromwellMetadata) => void,
    onError?: (error: Error) => void
  ): void;
  
  // Stop polling
  stop(): void;
  
  // Pause/resume
  pause(): void;
  resume(): void;
  
  // Change interval dynamically
  setInterval(newInterval: number): void;
}
```

**Implementation Notes:**
- Exponential backoff on errors: `delay = baseInterval * (backoffMultiplier ^ retryCount)`
- Reset backoff on successful response
- Emit meaningful error events

### Error Classes (`errors.ts`)

```typescript
export class CromwellError extends Error {
  constructor(message: string, public statusCode?: number);
}

export class WorkflowNotFoundError extends CromwellError {
  constructor(workflowId: string);
}

export class NetworkError extends CromwellError {
  constructor(message: string, public cause?: Error);
}

export class TimeoutError extends CromwellError {
  constructor(timeout: number);
}
```

## Error Handling Matrix

| Status Code | Action |
|-------------|--------|
| 200-299 | Success, return data |
| 404 | Throw `WorkflowNotFoundError` |
| 500-599 | Retry up to 3 times, then throw `CromwellError` |
| Network failure | Retry with exponential backoff |
| Timeout | Throw `TimeoutError` |

## Retry Logic

```typescript
async function withRetry<T>(
  fn: () => Promise<T>,
  maxRetries: number = 3,
  backoff: number = 1000
): Promise<T> {
  let lastError: Error;
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error as Error;
      if (attempt < maxRetries - 1) {
        await sleep(backoff * Math.pow(2, attempt));
      }
    }
  }
  throw lastError;
}
```

## Example Usage

```typescript
const client = new CromwellClient('http://localhost:8000');

// Get status
const status = await client.getStatus('workflow-uuid-123');
console.log(status.status); // "Running"

// Get metadata
const metadata = await client.getMetadata('workflow-uuid-123', { 
  expandSubWorkflows: true 
});

// Start polling
const poller = new PollManager(client);
poller.start('workflow-uuid-123', { interval: 5000 }, (metadata) => {
  console.log('Workflow status:', metadata.status);
});
```

## Testing Notes

Tests should mock `fetch` and verify:
1. Correct endpoint URLs are called
2. Query parameters are properly set
3. Errors are properly classified
4. Polling starts/stops correctly
5. Backoff retry logic works

## File Structure

```
src/api/
├── index.ts              # Export all public APIs
├── cromwell-client.ts    # CromwellClient class
├── poll-manager.ts       # PollManager class
└── errors.ts             # Custom error classes
```

## Dependencies
- Node.js `fetch` (built-in) or `undici` for older Node versions
- Types from `src/types/cromwell.ts`

## Deliverables
1. All TypeScript files implemented
2. No TypeScript errors
3. Proper error handling
4. Clean interface matching specification above