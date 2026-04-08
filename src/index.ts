// Main entry point - visualize function

import { Visualization } from './visualization/visualization';
import { GraphMerger } from './core/graph-merger';
import { WdlParser, ParseResult } from './parser/wdl-parser';
import { CallGraphBuilder } from './parser/call-graph-builder';
import { CromwellClient } from './api/cromwell-client';
import { PollManager } from './api/poll-manager';
import { VisualizationOptions, RenderGraph } from './types';
import { CallGraph, CromwellMetadata } from './types';

export { Visualization } from './visualization/visualization';
export { GraphMerger } from './core/graph-merger';
export { WdlParser } from './parser/wdl-parser';
export { CallGraphBuilder } from './parser/call-graph-builder';
export { CromwellClient } from './api/cromwell-client';
export { PollManager } from './api/poll-manager';

export interface VisualizeOptions extends VisualizationOptions {
  wdlFile?: string;
  wdlBaseUrl?: string;
  pollInterval?: number;
  autoPoll?: boolean;
  showUnexecuted?: boolean;
  collapsedScatter?: boolean;
  layout?: 'force' | 'elk';
}

export interface Visualizer {
  render: (graph: RenderGraph) => Promise<void>;
  update: (graph: RenderGraph) => Promise<void>;
  filterByStates: (states: string[]) => void;
  clearFilters: () => void;
  focusNode: (nodeId: string) => void;
  resetZoom: () => void;
  expandScatter: (nodeId: string) => void;
  collapseScatter: (nodeId: string) => void;
  getNodes: () => import('./types/graph').GraphNode[];
  getNode: (nodeId: string) => import('./types/graph').GraphNode | undefined;
  resize: () => void;
  destroy: () => void;
  startPolling: (interval?: number) => void;
  stopPolling: () => void;
  refresh: () => Promise<void>;
}

/**
 * Create and initialize a workflow visualization
 * 
 * @example
 * ```typescript
 * import { visualize } from 'cromwell-workflow-visualizer';
 * 
 * const viz = visualize({
 *   container: document.getElementById('graph'),
 *   cromwellUrl: 'http://localhost:8000',
 *   workflowId: 'workflow-uuid',
 *   wdlFile: '/wdl/EmpiricalFullPipeline.wdl'
 * });
 * ```
 */
export function visualize(options: VisualizeOptions): Visualizer {
  const {
    container,
    cromwellUrl,
    workflowId,
    wdlFile,
    wdlBaseUrl,
    pollInterval = 5000,
    autoPoll = false,
    showUnexecuted = false,
    collapsedScatter = true,
    layout,
    ...restOptions
  } = options;

  // Create visualization instance
  const viz = new Visualization({
    container,
    cromwellUrl,
    workflowId,
    layout,
    ...restOptions
  });
  
  // Clients
  let cromwellClient: CromwellClient | null = null;
  let pollManager: PollManager | null = null;
  
  // State
  let wdlGraph: CallGraph | null = null;
  let metadata: CromwellMetadata | null = null;
  
  // Initialize Cromwell client — empty string is valid (means relative URLs through the proxy)
  if (workflowId) {
    cromwellClient = new CromwellClient(cromwellUrl ?? '');
  }
  
  // Load WDL and render initial graph
  async function initialize(): Promise<void> {
    try {
      // Parse WDL if provided
      if (wdlFile) {
        let parseResult: ParseResult;
        if (typeof window !== 'undefined') {
          // Browser: delegate to dev server's /wdl/parse endpoint (Python can't run in browser)
          const params = new URLSearchParams({ file: wdlFile });
          if (wdlBaseUrl) params.set('baseDir', wdlBaseUrl);
          const resp = await fetch(`/wdl/parse?${params.toString()}`);
          if (!resp.ok) {
            const body = await resp.json().catch(() => ({ message: resp.statusText }));
            throw new Error(`WDL parse failed: ${body.message ?? body.error ?? resp.statusText}`);
          }
          parseResult = await resp.json() as ParseResult;
        } else {
          parseResult = await WdlParser.parseFile(wdlFile, wdlBaseUrl);
        }
        wdlGraph = CallGraphBuilder.build(parseResult);
      }
      
      // Fetch metadata if Cromwell client is available
      if (cromwellClient && workflowId) {
        metadata = await cromwellClient.getMetadata(workflowId, { expandSubWorkflows: true });
      }
      
      // Render: prefer WDL+metadata merge (gives dependency edges for proper
      // LR layout). Fall back to metadata-only if no WDL, or WDL-only if no
      // metadata yet.
      if (wdlGraph && metadata) {
        const graph = GraphMerger.merge(wdlGraph, metadata, { collapsedScatter });
        viz.render(graph);
      } else if (metadata) {
        const graph = GraphMerger.buildFromMetadata(metadata, { collapsedScatter });
        viz.render(graph);
      } else if (wdlGraph) {
        const emptyMeta: import('./types/cromwell').CromwellMetadata = {
          workflowName: wdlGraph.rootWorkflow, id: '', status: 'Submitted', calls: {}
        };
        const graph = GraphMerger.merge(wdlGraph, emptyMeta, { collapsedScatter });
        viz.render(graph);
      }
      
      // Start polling if auto-poll is enabled
      if (autoPoll && cromwellClient && workflowId) {
        startPolling(pollInterval);
      }
    } catch (error) {
      console.error('Failed to initialize visualization:', error);
      if (restOptions.onError) {
        restOptions.onError(error as Error);
      }
    }
  }
  
  // Poll manager wrapper
  function startPolling(interval?: number): void {
    if (!cromwellClient || !workflowId || pollManager) return;
    
    pollManager = new PollManager(cromwellClient);
    pollManager.start(
      workflowId,
      { interval: interval ?? pollInterval },
      async (newMetadata) => {
        metadata = newMetadata;
        {
          const graph = wdlGraph
            ? GraphMerger.merge(wdlGraph, metadata!, { collapsedScatter })
            : GraphMerger.buildFromMetadata(metadata!, { collapsedScatter });
          viz.update(graph);
        }
        if (restOptions.onStateChange) {
          restOptions.onStateChange({ status: metadata.status });
        }
      },
      (error) => {
        console.error('Polling error:', error);
        if (restOptions.onError) {
          restOptions.onError(error);
        }
      }
    );
  }
  
  function stopPolling(): void {
    if (pollManager) {
      pollManager.stop();
      pollManager = null;
    }
  }
  
  async function refresh(): Promise<void> {
    if (!cromwellClient || !workflowId) return;
    
    try {
      metadata = await cromwellClient.getMetadata(workflowId, { expandSubWorkflows: true });
      if (metadata) {
        const graph = GraphMerger.buildFromMetadata(metadata, { collapsedScatter });
        viz.render(graph);
      }
    } catch (error) {
      console.error('Failed to refresh:', error);
      if (restOptions.onError) {
        restOptions.onError(error as Error);
      }
    }
  }
  
  // Initialize immediately
  initialize().catch(console.error);
  
  // Return visualizer interface
  return {
    render: viz.render.bind(viz),
    update: viz.update.bind(viz),
    filterByStates: viz.filterByStates.bind(viz),
    clearFilters: viz.clearFilters.bind(viz),
    focusNode: viz.focusNode.bind(viz),
    resetZoom: viz.resetZoom.bind(viz),
    expandScatter: viz.expandScatter.bind(viz),
    collapseScatter: viz.collapseScatter.bind(viz),
    getNodes: viz.getNodes.bind(viz),
    getNode: viz.getNode.bind(viz),
    resize: viz.resize.bind(viz),
    destroy: () => {
      stopPolling();
      viz.destroy();
    },
    startPolling,
    stopPolling,
    refresh
  };
}