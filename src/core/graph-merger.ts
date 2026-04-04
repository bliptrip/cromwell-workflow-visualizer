// Graph Merger - Merge WDL call graph with Cromwell execution metadata

import { GraphNode, GraphEdge, RenderGraph, WdlGraphNode, CallGraph } from '../types/graph';
import { CromwellMetadata, CallAttempt, ExecutionStatus, WorkflowState } from '../types/cromwell';
import { ScatterShard, ScatterProgress } from '../types/graph';

export interface MergeOptions {
  expandSubworkflows?: boolean;
  collapsedScatter?: boolean;
}

export class GraphMerger {
  /**
   * Merge WDL call graph with Cromwell execution metadata
   */
  static merge(
    wdlGraph: CallGraph,
    metadata: CromwellMetadata,
    options: MergeOptions = {}
  ): RenderGraph {
    const { collapsedScatter = true } = options;
    
    const nodes: GraphNode[] = [];
    const edges: GraphEdge[] = [];
    
    // Create a map for quick metadata lookup
    const callMetadata = this.buildCallMetadataMap(metadata);
    
    // Process each WDL node and merge with execution state
    for (const wdlNode of wdlGraph.nodes) {
      const mergedNode = this.mergeNode(wdlNode, callMetadata, { collapsedScatter });
      nodes.push(mergedNode);
    }
    
    // Build edges from parent-child relationships
    for (const wdlNode of wdlGraph.nodes) {
      for (const childId of wdlNode.children) {
        edges.push({
          source: wdlNode.id,
          target: childId,
          type: 'parent-child'
        });
      }
    }

    // Build dependency edges from WDL call input bindings
    for (const wdlNode of wdlGraph.nodes) {
      if (!wdlNode.dependencies?.length) continue;
      // Short names are siblings — they share the same parent prefix
      const parentPrefix = wdlNode.parent ? wdlNode.parent + '.' : '';
      for (const depShortName of wdlNode.dependencies) {
        const depId = parentPrefix + depShortName;
        if (wdlGraph.nodes.some(n => n.id === depId)) {
          edges.push({ source: depId, target: wdlNode.id, type: 'dependency' });
        }
      }
    }

    // Propagate failure states up the call graph
    this.propagateStates(nodes);
    
    // Calculate depths for visualization
    this.calculateDepths(nodes, wdlGraph.rootWorkflow);
    
    return {
      nodes,
      edges,
      rootId: wdlGraph.rootWorkflow
    };
  }
  
  /**
   * Build a complete RenderGraph directly from fully-inlined Cromwell metadata
   * (i.e. fetched with expandSubWorkflows=true).  This is the primary rendering
   * path: the metadata tree IS the authoritative execution graph, so no WDL
   * call-graph is needed to determine which nodes exist or how they are nested.
   */
  static buildFromMetadata(
    metadata: CromwellMetadata,
    options: MergeOptions = {}
  ): RenderGraph {
    const { collapsedScatter = true } = options;
    const nodes: GraphNode[] = [];
    const edges: GraphEdge[] = [];
    const rootId = metadata.workflowName;

    nodes.push({
      id: rootId,
      name: metadata.workflowName,
      type: 'workflow',
      parent: null,
      children: [],
      state: this.workflowStateToExecStatus(metadata.status),
      depth: 0,
      radius: this.calculateRadius('workflow'),
      scale: 1.0,
      translateZ: 0,
    });

    if (metadata.calls) {
      this.processMetadataCalls(metadata.calls, rootId, nodes, edges, collapsedScatter);
    }

    this.propagateStates(nodes);
    this.calculateDepths(nodes, rootId);

    return { nodes, edges, rootId };
  }

  private static workflowStateToExecStatus(
    status: WorkflowState
  ): ExecutionStatus | 'PartialFailure' | 'Unknown' {
    switch (status) {
      case 'Succeeded': return 'Done';
      case 'Running':   return 'Running';
      case 'Failed':    return 'Failed';
      case 'Aborted':   return 'Aborted';
      default:          return 'Unknown';
    }
  }

  /**
   * Recursively create GraphNodes from a Cromwell `calls` map.
   * For scattered calls (multiple attempts), a single node is created and the
   * shard structure is captured in node.scatter.  Child nodes are derived from
   * the first shard that has inlined subWorkflowMetadata so the full nested
   * structure is always represented, regardless of scatter depth.
   */
  private static processMetadataCalls(
    calls: Record<string, CallAttempt[]>,
    parentId: string,
    nodes: GraphNode[],
    edges: GraphEdge[],
    collapsedScatter: boolean
  ): void {
    const parentNode = nodes.find(n => n.id === parentId);

    for (const [callName, attempts] of Object.entries(calls)) {
      // Guard: skip if node already created (same call can appear under multiple
      // scatter shards; we only need one structural node per call name).
      if (nodes.some(n => n.id === callName)) continue;

      const shortName = callName.split('.').pop()!;
      const isScattered = attempts.some(a => a.shardIndex >= 0);
      const subWorkflowAttempt = attempts.find(a => a.subWorkflowMetadata?.calls);
      const nodeType = subWorkflowAttempt ? 'subworkflow' : 'task';
      const state = this.determineState(attempts);

      const firstAttempt = attempts[0];
      const node: GraphNode = {
        id: callName,
        name: shortName,
        type: nodeType,
        parent: parentId,
        children: [],
        state,
        depth: 0,
        radius: this.calculateRadius(nodeType),
        scale: 1.0,
        translateZ: 0,
        start: firstAttempt?.start,
        end: firstAttempt?.end,
        returnCode: firstAttempt?.returnCode,
        failures: firstAttempt?.failures?.map(f => ({
          message: f.message,
          causedBy: f.causedBy?.map(cf => ({ message: cf.message })) ?? [],
        })),
        subWorkflowId: firstAttempt?.subWorkflowId ?? firstAttempt?.subWorkflowMetadata?.id,
      };

      if (firstAttempt?.start && firstAttempt?.end) {
        node.duration = new Date(firstAttempt.end).getTime() - new Date(firstAttempt.start).getTime();
      }

      if (isScattered) {
        node.scatter = this.processScatter(attempts, collapsedScatter);
      }

      nodes.push(node);

      if (parentNode && !parentNode.children.includes(callName)) {
        parentNode.children.push(callName);
      }
      edges.push({ source: parentId, target: callName, type: 'parent-child' });

      // Recurse into the first shard that has inlined sub-workflow calls.
      if (subWorkflowAttempt?.subWorkflowMetadata?.calls) {
        this.processMetadataCalls(
          subWorkflowAttempt.subWorkflowMetadata.calls,
          callName,
          nodes,
          edges,
          collapsedScatter
        );
      }
    }
  }

  /**
   * Build a flat map of call FQN → attempts by recursing into subWorkflowMetadata.
   * Sub-workflow calls are populated by CromwellClient.fetchMetadataTree; this
   * method just flattens the resulting tree so GraphMerger can match any depth.
   */
  private static buildCallMetadataMap(
    metadata: CromwellMetadata,
    map: Map<string, CallAttempt[]> = new Map()
  ): Map<string, CallAttempt[]> {
    if (!metadata.calls) return map;

    for (const [callName, attempts] of Object.entries(metadata.calls)) {
      // Merge with any existing entries for this call name — the same call can
      // appear in multiple shards of a parent scatter, each with its own
      // subWorkflowMetadata that contributes attempts for the same child tasks.
      const existing = map.get(callName);
      if (existing) {
        for (const a of attempts) {
          if (!existing.some(e => e.shardIndex === a.shardIndex && e.attempt === a.attempt)) {
            existing.push(a);
          }
        }
      } else {
        map.set(callName, [...attempts]);
      }
      for (const attempt of attempts) {
        if (attempt.subWorkflowMetadata) {
          this.buildCallMetadataMap(attempt.subWorkflowMetadata, map);
        }
      }
    }

    return map;
  }
  
  /**
   * Merge a single WDL node with Cromwell execution state
   */
  private static mergeNode(
    wdlNode: WdlGraphNode,
    callMetadata: Map<string, CallAttempt[]>,
    options: { collapsedScatter: boolean }
  ): GraphNode {
    const { collapsedScatter } = options;
    
    // Find matching call attempts in Cromwell metadata
    const attempts = this.findCallAttempts(wdlNode.id, callMetadata);
    
    // Determine execution state
    const state = this.determineState(attempts);
    
    // Base node properties
    const node: GraphNode = {
      id: wdlNode.id,
      name: wdlNode.name,
      type: wdlNode.type,
      parent: wdlNode.parent,
      children: [...wdlNode.children],
      state,
      depth: 0,
      radius: this.calculateRadius(wdlNode.type),
      scale: 1.0,
      translateZ: 0
    };
    
    // Handle scattered tasks
    if (wdlNode.scatter || (attempts && attempts.length > 1)) {
      node.scatter = this.processScatter(attempts, collapsedScatter);
    }
    
    // Add timing information if available
    if (attempts && attempts.length > 0) {
      const attempt = attempts[0];
      node.start = attempt.start;
      node.end = attempt.end;
      node.returnCode = attempt.returnCode;
      node.failures = attempt.failures?.map(f => ({
        message: f.message,
        causedBy: f.causedBy?.map(cf => ({ message: cf.message })) || []
      }));
      node.subWorkflowId = attempt.subWorkflowId ?? attempt.subWorkflowMetadata?.id;
      
      // Calculate duration
      if (attempt.start && attempt.end) {
        const startTime = new Date(attempt.start).getTime();
        const endTime = new Date(attempt.end).getTime();
        node.duration = endTime - startTime;
      }
    }
    
    return node;
  }
  
  /**
   * Find call attempts matching a node ID
   */
  private static findCallAttempts(
    nodeId: string,
    callMetadata: Map<string, CallAttempt[]>
  ): CallAttempt[] | undefined {
    // Try exact match first
    if (callMetadata.has(nodeId)) {
      return callMetadata.get(nodeId);
    }
    
    // Try leaf name match (without workflow prefix)
    const parts = nodeId.split('.');
    const leafName = parts[parts.length - 1];
    
    for (const [key, attempts] of callMetadata.entries()) {
      if (key.endsWith(`.${leafName}`) || key === leafName) {
        return attempts;
      }
    }
    
    return undefined;
  }
  
  /**
   * Determine execution state from attempts
   */
  private static determineState(attempts?: CallAttempt[]): ExecutionStatus | 'PartialFailure' | 'Unknown' {
    if (!attempts || attempts.length === 0) {
      return 'Unknown';
    }
    
    // Single attempt (non-scattered)
    if (attempts.length === 1) {
      return attempts[0].executionStatus;
    }
    
    // Multiple attempts (scattered) - calculate aggregate state
    const states = attempts.map(a => a.executionStatus);
    
    const doneCount = states.filter(s => s === 'Done').length;
    const runningCount = states.filter(s => s === 'Running').length;
    const failedCount = states.filter(s => s === 'Failed').length;
    
    // If any failed, mark as partial failure
    if (failedCount > 0) {
      return 'PartialFailure';
    }
    
    // If all done, mark as done
    if (doneCount === states.length) {
      return 'Done';
    }
    
    // If any running, mark as running
    if (runningCount > 0) {
      return 'Running';
    }
    
    // Default to first attempt status
    return states[0];
  }
  
  /**
   * Process scattered task into scatter group
   */
  private static processScatter(
    attempts: CallAttempt[] | undefined,
    collapsed: boolean
  ): { total: number; shards: ScatterShard[]; progress: ScatterProgress; expanded: boolean } {
    if (!attempts || attempts.length === 0) {
      return {
        total: 0,
        shards: [],
        progress: { total: 0, done: 0, running: 0, failed: 0, queued: 0 },
        expanded: !collapsed
      };
    }
    
    const shards: ScatterShard[] = attempts.map((attempt, index) => ({
      id: `${attempt.executionStatus === 'Done' ? 'Done' : 'shard'}_${index}`,
      shardIndex: attempt.shardIndex ?? index,
      state: attempt.executionStatus,
      start: attempt.start,
      end: attempt.end,
      returnCode: attempt.returnCode,
      failures: attempt.failures?.map(f => ({ message: f.message }))
    }));
    
    const progress: ScatterProgress = {
      total: shards.length,
      done: shards.filter(s => s.state === 'Done').length,
      running: shards.filter(s => s.state === 'Running').length,
      failed: shards.filter(s => s.state === 'Failed').length,
      queued: shards.filter(s => s.state === 'QueuedInCromwell' || s.state === 'NotStarted').length
    };
    
    return {
      total: shards.length,
      shards,
      progress,
      expanded: !collapsed
    };
  }
  
  /**
   * Calculate node radius based on type
   */
  private static calculateRadius(type: 'workflow' | 'subworkflow' | 'task' | 'scatter-group'): number {
    switch (type) {
      case 'workflow':
        return 30;
      case 'subworkflow':
        return 25;
      case 'task':
        return 20;
      case 'scatter-group':
        return 25;
      default:
        return 20;
    }
  }
  
  /**
   * Propagate failure states up the call graph
   */
  private static propagateStates(nodes: GraphNode[]): void {
    // Sort by depth (deepest first) for bottom-up propagation
    const sorted = [...nodes].sort((a, b) => b.depth - a.depth);
    
    for (const node of sorted) {
      // Only propagate for workflow/subworkflow nodes
      if (node.type === 'task') continue;
      
      // Get all children
      const children = nodes.filter(n => node.children.includes(n.id));
      
      // Check for failures in children
      const failedChildren = children.filter(c => 
        c.state === 'Failed' || 
        c.state === 'PartialFailure' ||
        (c.scatter && c.scatter.progress.failed > 0)
      );
      
      if (failedChildren.length > 0) {
        // Mark as partial failure
        node.state = 'PartialFailure';
        node.failureSummary = {
          failed: failedChildren.length,
          total: children.length,
          failedChildren: failedChildren.map(c => c.id)
        };
      }
      
      // Check for running children
      const runningChildren = children.filter(c => 
        c.state === 'Running' ||
        (c.scatter && c.scatter.progress.running > 0)
      );
      
      if (runningChildren.length > 0 && node.state !== 'PartialFailure') {
        node.state = 'Running';
      }
      
      // Check if all children are done
      const allDone = children.every(c => 
        c.state === 'Done' ||
        (c.scatter && c.scatter.progress.done === c.scatter.progress.total)
      );
      
      if (allDone && children.length > 0 && node.state !== 'PartialFailure') {
        node.state = 'Done';
      }
    }
  }
  
  /**
   * Calculate depth for each node (distance from root)
   */
  private static calculateDepths(nodes: GraphNode[], rootId: string): void {
    const nodeMap = new Map<string, GraphNode>();
    for (const node of nodes) {
      nodeMap.set(node.id, node);
    }
    
    const calculate = (nodeId: string, depth: number): void => {
      const node = nodeMap.get(nodeId);
      if (!node) return;
      
      node.depth = depth;
      
      for (const childId of node.children) {
        calculate(childId, depth + 1);
      }
    };
    
    calculate(rootId, 0);
  }
}