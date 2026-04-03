import {
  WorkflowStatus,
  CromwellMetadata,
  WorkflowQueryResult,
  ExecutionStatus
} from '../types/cromwell';
import {
  CromwellError,
  WorkflowNotFoundError,
  NetworkError,
  TimeoutError
} from './errors';

export interface CromwellClientOptions {
  baseUrl?: string;
  timeout?: number;
}

export class CromwellClient {
  private baseUrl: string;
  private timeout: number;

  constructor(baseUrl: string = 'http://localhost:8000', options?: CromwellClientOptions) {
    this.baseUrl = baseUrl;
    this.timeout = options?.timeout ?? 30000;
  }

  async getStatus(workflowId: string): Promise<WorkflowStatus> {
    const url = `${this.baseUrl}/api/workflows/v1/${workflowId}/status`;
    return this.fetchWithRetry<WorkflowStatus>(url, workflowId);
  }

  async getMetadata(
    workflowId: string,
    options?: { expandSubWorkflows?: boolean }
  ): Promise<CromwellMetadata> {
    const params = new URLSearchParams();
    if (options?.expandSubWorkflows !== false) {
      params.append('expandSubWorkflows', 'true');
    }
    
    const queryString = params.toString();
    const url = `${this.baseUrl}/api/workflows/v1/${workflowId}/metadata${queryString ? '?' + queryString : ''}`;
    
    return this.fetchWithRetry<CromwellMetadata>(url, workflowId);
  }

  /**
   * Fetch metadata recursively, fetching each sub-workflow individually to avoid
   * the timeout / "HTTP unsupported" failures caused by expandSubWorkflows=true
   * at the root level (which inlines the entire tree in one huge response).
   *
   * Strategy:
   * - Non-leaf workflows (those whose calls include further sub-workflow UUIDs)
   *   are fetched with expandSubWorkflows=false and recursed into.
   * - Leaf workflows (those whose calls are all tasks with no nested sub-workflows)
   *   are fetched a second time with expandSubWorkflows=true so Cromwell inlines
   *   full task detail (shards, conditional branches, etc.).  Once a workflow ID
   *   is confirmed as a leaf it is recorded in `leafCache` so future poll cycles
   *   skip the probe request and go straight to the expanded fetch.
   * - Completed sub-workflows (Done/Failed/Aborted) are stored in `completedCache`
   *   and never re-fetched across poll cycles.
   * - Scattered sub-workflows (shardIndex >= 0) are skipped at every level —
   *   their aggregate status in the parent call is sufficient for rendering, and
   *   fetching hundreds of shards individually would overwhelm Cromwell.
   */
  async fetchMetadataTree(
    workflowId: string,
    completedCache: Map<string, CromwellMetadata> = new Map(),
    leafCache: Set<string> = new Set()
  ): Promise<CromwellMetadata> {
    // Leaf already confirmed on a prior cycle — fetch expanded directly.
    if (leafCache.has(workflowId)) {
      return this.getMetadata(workflowId, { expandSubWorkflows: true });
    }

    const metadata = await this.getMetadata(workflowId, { expandSubWorkflows: false });

    const subAttempts = Object.values(metadata.calls ?? {}).flatMap(attempts =>
      attempts.filter(a => a.subWorkflowId != null && a.shardIndex < 0)
    );

    if (subAttempts.length === 0) {
      // Leaf: no nested sub-workflows.  Re-fetch with expansion for full task detail.
      leafCache.add(workflowId);
      return this.getMetadata(workflowId, { expandSubWorkflows: true });
    }

    // Non-leaf: recurse into each non-scattered sub-workflow.
    const results = await Promise.allSettled(
      subAttempts.map(async attempt => {
        const subId = attempt.subWorkflowId!;
        if (completedCache.has(subId)) {
          attempt.subWorkflowMetadata = completedCache.get(subId);
          return;
        }
        const subMeta = await this.fetchMetadataTree(subId, completedCache, leafCache);
        attempt.subWorkflowMetadata = subMeta;
        if (CromwellClient.TERMINAL_STATUSES.has(attempt.executionStatus)) {
          completedCache.set(subId, subMeta);
        }
      })
    );

    results
      .filter(r => r.status === 'rejected')
      .forEach(r => console.warn('[fetchMetadataTree] sub-workflow fetch failed:', (r as PromiseRejectedResult).reason));

    return metadata;
  }

  private static readonly TERMINAL_STATUSES = new Set<ExecutionStatus>([
    'Done', 'Failed', 'Aborted'
  ]);

  async query(filters?: Record<string, string>): Promise<WorkflowQueryResult> {
    const params = new URLSearchParams();
    if (filters) {
      Object.entries(filters).forEach(([key, value]) => {
        params.append(key, value);
      });
    }
    
    const queryString = params.toString();
    const url = `${this.baseUrl}/api/workflows/v1/query${queryString ? '?' + queryString : ''}`;
    
    return this.fetchWithRetry<WorkflowQueryResult>(url);
  }

  private async fetchWithRetry<T>(
    url: string,
    workflowId?: string,
    retries: number = 0,
    maxRetries: number = 3
  ): Promise<T> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeout);
    
    try {
      const response = await fetch(url, {
        signal: controller.signal,
      });

      if (!response.ok) {
        if (response.status === 404) {
          throw new WorkflowNotFoundError(workflowId ?? 'unknown');
        }

        if (response.status >= 500 && retries < maxRetries) {
          await this.delay(1000 * Math.pow(2, retries));
          return this.fetchWithRetry<T>(url, workflowId, retries + 1, maxRetries);
        }

        throw new CromwellError(
          `Cromwell API error: ${response.statusText}`,
          response.status
        );
      }

      return await response.json() as T;
    } catch (error) {
      if (error instanceof CromwellError) {
        throw error;
      }

      if (error instanceof Error && error.name === 'AbortError') {
        throw new TimeoutError(this.timeout);
      }

      if (retries < maxRetries) {
        await this.delay(1000 * Math.pow(2, retries));
        return this.fetchWithRetry<T>(url, workflowId, retries + 1, maxRetries);
      }

      throw new NetworkError(
        `Network error after ${maxRetries} retries: ${error instanceof Error ? error.message : 'unknown'}`,
        error instanceof Error ? error : undefined
      );
    } finally {
      clearTimeout(timeoutId);
    }
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}