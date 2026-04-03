import { CromwellMetadata } from '../types/cromwell';
import { CromwellClient } from './cromwell-client';
import { CromwellError } from './errors';

export interface PollOptions {
  interval: number;
  maxRetries?: number;
  backoffMultiplier?: number;
}

export class PollManager {
  private client: CromwellClient;
  private intervalId?: ReturnType<typeof setTimeout>;
  private isPollingFlag: boolean = false;
  private isPaused: boolean = false;
  private currentInterval: number;
  private workflowId?: string;
  private callback?: (metadata: CromwellMetadata) => void;
  private onError?: (error: Error) => void;
  private maxRetries: number;
  private backoffMultiplier: number;
  private retryCount: number = 0;
  // Caches metadata for completed sub-workflows so they are never re-fetched
  private completedCache: Map<string, CromwellMetadata> = new Map();
  // Tracks workflow IDs confirmed as leaves (no nested sub-workflows) so the
  // probe request is skipped and the expanded fetch is used directly each cycle
  private leafCache: Set<string> = new Set();

  constructor(client: CromwellClient) {
    this.client = client;
    this.currentInterval = 5000;
    this.maxRetries = 3;
    this.backoffMultiplier = 2;
  }

  start(
    workflowId: string,
    options: PollOptions,
    callback: (metadata: CromwellMetadata) => void,
    onError?: (error: Error) => void
  ): void {
    this.workflowId = workflowId;
    this.callback = callback;
    this.onError = onError;
    this.currentInterval = options.interval;
    this.maxRetries = options.maxRetries ?? 3;
    this.backoffMultiplier = options.backoffMultiplier ?? 2;
    this.isPollingFlag = true;
    this.isPaused = false;
    this.retryCount = 0;
    
    this.poll();
  }

  stop(): void {
    if (this.intervalId) {
      clearTimeout(this.intervalId);
      this.intervalId = undefined;
    }
    this.isPollingFlag = false;
    this.isPaused = false;
    this.completedCache.clear();
    this.leafCache.clear();
  }

  pause(): void {
    this.isPaused = true;
    if (this.intervalId) {
      clearTimeout(this.intervalId);
      this.intervalId = undefined;
    }
  }

  resume(): void {
    if (this.isPaused && this.isPollingFlag) {
      this.isPaused = false;
      this.poll();
    }
  }

  setInterval(newInterval: number): void {
    this.currentInterval = newInterval;
  }

  isPolling(): boolean {
    return this.isPollingFlag && !this.isPaused;
  }

  private async poll(): Promise<void> {
    if (!this.isPollingFlag || this.isPaused || !this.workflowId) {
      return;
    }

    try {
      const metadata = await this.client.fetchMetadataTree(this.workflowId, this.completedCache, this.leafCache);
      this.retryCount = 0;
      this.callback?.(metadata);
      
      if (this.isPollingFlag && !this.isPaused) {
        this.intervalId = setTimeout(() => this.poll(), this.currentInterval);
      }
    } catch (error) {
      if (error instanceof CromwellError && error.statusCode === 404) {
        this.onError?.(error);
        this.stop();
        return;
      }

      this.retryCount++;
      
      if (this.retryCount >= this.maxRetries) {
        this.onError?.(error instanceof Error ? error : new Error('Unknown error'));
        this.stop();
        return;
      }

      const backoffInterval = this.currentInterval * Math.pow(this.backoffMultiplier, this.retryCount - 1);
      this.intervalId = setTimeout(() => this.poll(), backoffInterval);
    }
  }
}