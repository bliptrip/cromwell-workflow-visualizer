// Call Graph Builder - Build hierarchical call graph from parsed WDL

import { CallGraph, WdlGraphNode } from '../types/graph';
import { ParseResult } from './wdl-parser';

export class CallGraphBuilder {
  /**
   * Build call graph from parsed WDL document
   * 
   * @param parseResult Result from WdlParser.parseFile()
   * @returns CallGraph with hierarchical node structure
   */
  static build(parseResult: ParseResult): CallGraph {
    const nodes: WdlGraphNode[] = [];
    const imports = new Map<string, string>();
    
    // Process imports
    for (const imp of parseResult.imports || []) {
      imports.set(imp.namespace, imp.uri);
    }
    
    // Build root workflow node
    if (parseResult.workflows && parseResult.workflows.length > 0) {
      const workflow = parseResult.workflows[0];
      
      // Add workflow node
      const workflowNode: WdlGraphNode = {
        id: workflow.name,
        name: workflow.name,
        type: 'workflow',
        parent: null,
        children: [],
        source: parseResult.file,
      };
      nodes.push(workflowNode);
      
      // Process calls within workflow
      this.processCalls(workflow.calls, workflow.name, nodes, parseResult.file);
      
      // Process scatters
      this.processScatters(workflow.scatter, workflow.name, nodes, parseResult.file);
      
      // Process conditionals
      this.processConditionals(workflow.conditionals, workflow.name, nodes, parseResult.file);
    }
    
    // Process tasks
    for (const task of parseResult.tasks || []) {
      const taskNode: WdlGraphNode = {
        id: task.name,
        name: task.name,
        type: 'task',
        parent: null,
        children: [],
        source: parseResult.file,
      };
      nodes.push(taskNode);
    }
    
    // Process resolved imports recursively
    if (parseResult.resolved_imports) {
      for (const resolvedImp of parseResult.resolved_imports) {
        if (resolvedImp.workflows) {
          for (const workflow of resolvedImp.workflows) {
            this.processImportedWorkflow(workflow, resolvedImp.namespace, nodes, resolvedImp.resolved_file);
          }
        }
      }
    }
    
    // Link imported sub-workflow nodes to their call sites — for every workflow
    // in the graph, not just the root.  After processCalls/processScatters, a
    // call like `call snpcalling.SNPCalling` produces a leaf node
    // `mapping.EmpiricalReads.SNPCalling` (type task, no children).
    // processImportedWorkflow produced a separate root node `snpcalling.SNPCalling`
    // (parent null) with the actual task children.
    // Here we merge at all depths: the call node adopts the imported node's
    // children and is promoted to subworkflow, and the redundant imported root
    // node is removed.
    if (parseResult.workflows && parseResult.workflows.length > 0) {
      const rootWf = parseResult.workflows[0];
      this.linkWorkflowSubcalls(
        rootWf.calls, rootWf.scatter ?? [], rootWf.conditionals ?? [],
        rootWf.name, nodes
      );
    }
    for (const resolvedImp of (parseResult.resolved_imports ?? [])) {
      for (const wf of (resolvedImp.workflows ?? [])) {
        const wfId = `${resolvedImp.namespace}.${wf.name}`;
        this.linkWorkflowSubcalls(
          wf.calls ?? [], wf.scatter ?? [], wf.conditionals ?? [],
          wfId, nodes
        );
      }
    }

    return {
      nodes,
      imports,
      rootWorkflow: parseResult.workflows?.[0]?.name || '',
    };
  }
  
  /**
   * Process call statements and add nodes
   */
  private static processCalls(
    calls: ParseResult['workflows'][0]['calls'],
    parentId: string,
    nodes: WdlGraphNode[],
    source: string
  ): void {
    for (const call of calls) {
      const nodeId = `${parentId}.${call.name}`;
      
      const node: WdlGraphNode = {
        id: nodeId,
        name: call.name,
        type: 'task', // Will be updated to 'subworkflow' if we detect it
        parent: parentId,
        children: [],
        source,
        alias: call.alias,
        scatter: call.scatter_index ? true : false,
        condition: call.condition_expr,
        dependencies: Array.from(new Set([
          ...(call.after ?? []),
          ...(call.dependencies ?? [])
        ])),
      };
      
      nodes.push(node);
      
      // Add to parent's children
      const parent = nodes.find(n => n.id === parentId);
      if (parent) {
        parent.children.push(nodeId);
      }
    }
  }
  
  /**
   * Process scatter statements and add nodes
   */
  // canonicalPrefix is the workflow-level ID used to build task node IDs that
  // match Cromwell's metadata keys (e.g. "preprocessing.PreprocessingReads.GenerateBarcodes").
  // It stays constant as we recurse into nested scatter/conditional containers;
  // only parentId changes to track the visual containment hierarchy.
  private static processScatters(
    scatters: any[],
    parentId: string,
    nodes: WdlGraphNode[],
    source: string,
    canonicalPrefix?: string
  ): void {
    const prefix = canonicalPrefix ?? parentId;

    for (const scatter of scatters) {
      const scatterId = `${parentId}.scatter_${scatter.variable}`;

      const scatterNode: WdlGraphNode = {
        id: scatterId,
        name: `scatter_${scatter.variable}`,
        type: 'subworkflow',
        parent: parentId,
        children: [],
        source,
        scatter: true,
      };

      nodes.push(scatterNode);

      const parent = nodes.find(n => n.id === parentId);
      if (parent) parent.children.push(scatterId);

      if (scatter.calls) {
        for (const call of scatter.calls) {
          // Use the workflow-level canonical ID so it matches Cromwell metadata keys.
          const nodeId = `${prefix}.${call.name}`;
          if (!nodes.some(n => n.id === nodeId)) {
            nodes.push({
              id: nodeId,
              name: call.name,
              type: 'task',
              parent: scatterId,
              children: [],
              source,
              scatter: true,
              alias: call.alias,
            });
          } else {
            const existing = nodes.find(n => n.id === nodeId)!;
            existing.parent = scatterId;
            existing.scatter = true;
          }
          if (!scatterNode.children.includes(nodeId)) scatterNode.children.push(nodeId);
        }
      }

      if (scatter.nested_scatters) {
        this.processScatters(scatter.nested_scatters, scatterId, nodes, source, prefix);
      }
      if (scatter.nested_conditionals) {
        this.processConditionals(scatter.nested_conditionals, scatterId, nodes, source, prefix);
      }
    }
  }

  /**
   * Process conditional (if) statements and add nodes
   */
  private static processConditionals(
    conditionals: any[],
    parentId: string,
    nodes: WdlGraphNode[],
    source: string,
    canonicalPrefix?: string
  ): void {
    const prefix = canonicalPrefix ?? parentId;

    for (const conditional of conditionals) {
      const conditionHash = this.hashString(conditional.expression);
      const condId = `${parentId}.if_${conditionHash}`;

      const condNode: WdlGraphNode = {
        id: condId,
        name: 'if',
        type: 'subworkflow',
        parent: parentId,
        children: [],
        source,
        condition: conditional.expression,
      };

      nodes.push(condNode);

      const parent = nodes.find(n => n.id === parentId);
      if (parent) parent.children.push(condId);

      if (conditional.calls) {
        for (const call of conditional.calls) {
          const nodeId = `${prefix}.${call.name}`;
          if (!nodes.some(n => n.id === nodeId)) {
            nodes.push({
              id: nodeId,
              name: call.name,
              type: 'task',
              parent: condId,
              children: [],
              source,
              condition: 'conditional',
              alias: call.alias,
            });
          } else {
            const existing = nodes.find(n => n.id === nodeId)!;
            existing.parent = condId;
          }
          if (!condNode.children.includes(nodeId)) condNode.children.push(nodeId);
        }
      }

      if (conditional.nested_scatters) {
        this.processScatters(conditional.nested_scatters, condId, nodes, source, prefix);
      }
      if (conditional.nested_conditionals) {
        this.processConditionals(conditional.nested_conditionals, condId, nodes, source, prefix);
      }
    }
  }
  
  /**
   * Process imported workflow and add nodes
   */
  private static processImportedWorkflow(
    workflow: any,
    namespace: string,
    nodes: WdlGraphNode[],
    source: string
  ): void {
    const workflowId = `${namespace}.${workflow.name}`;
    
    const workflowNode: WdlGraphNode = {
      id: workflowId,
      name: workflow.name,
      type: 'subworkflow',
      parent: null, // Will be set when we link from caller
      children: [],
      source,
    };
    
    nodes.push(workflowNode);
    
    // Process calls within imported workflow
    if (workflow.calls) {
      this.processCalls(workflow.calls, workflowId, nodes, source);
    }
    
    // Process scatters
    if (workflow.scatter) {
      this.processScatters(workflow.scatter, workflowId, nodes, source);
    }
    
    // Process conditionals
    if (workflow.conditionals) {
      this.processConditionals(workflow.conditionals, workflowId, nodes, source);
    }
  }
  
  /**
   * Generate a stable hash from a string
   */
  private static hashString(str: string): string {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32bit integer
    }
    return Math.abs(hash).toString(16);
  }
  
  /**
   * Merge multiple call graphs (from imported WDL files)
   */
  static merge(graphs: CallGraph[]): CallGraph {
    const allNodes: WdlGraphNode[] = [];
    const allImports = new Map<string, string>();
    let rootWorkflow = '';
    
    for (const graph of graphs) {
      allNodes.push(...graph.nodes);
      
      for (const [ns, uri] of graph.imports) {
        allImports.set(ns, uri);
      }
      
      if (!rootWorkflow && graph.rootWorkflow) {
        rootWorkflow = graph.rootWorkflow;
      }
    }
    
    return {
      nodes: allNodes,
      imports: allImports,
      rootWorkflow,
    };
  }
  
  /**
   * Find node by fully qualified name
   */
  static findNode(graph: CallGraph, id: string): WdlGraphNode | undefined {
    return graph.nodes.find(n => n.id === id);
  }
  
  /**
   * Get all children of a node recursively
   */
  static getDescendants(graph: CallGraph, nodeId: string): WdlGraphNode[] {
    const node = this.findNode(graph, nodeId);
    if (!node) return [];
    
    const descendants: WdlGraphNode[] = [];
    
    for (const childId of node.children) {
      const child = this.findNode(graph, childId);
      if (child) {
        descendants.push(child);
        descendants.push(...this.getDescendants(graph, childId));
      }
    }
    
    return descendants;
  }
  
  /**
   * Get all ancestors of a node (parents up to root)
   */
  static getAncestors(graph: CallGraph, nodeId: string): WdlGraphNode[] {
    const node = this.findNode(graph, nodeId);
    if (!node || !node.parent) return [];
    
    const parent = this.findNode(graph, node.parent);
    if (!parent) return [];
    
    return [parent, ...this.getAncestors(graph, node.parent)];
  }
  
  /**
   * Calculate depth of each node in the hierarchy
   */
  static calculateDepths(graph: CallGraph): Map<string, number> {
    const depths = new Map<string, number>();
    
    const calculate = (nodeId: string, depth: number): void => {
      depths.set(nodeId, depth);
      const node = this.findNode(graph, nodeId);
      
      if (node) {
        for (const childId of node.children) {
          calculate(childId, depth + 1);
        }
      }
    };
    
    // Start from root workflow
    if (graph.rootWorkflow) {
      calculate(graph.rootWorkflow, 0);
    }
    
    return depths;
  }

  // ── Sub-workflow linking helpers ──────────────────────────────────────────

  /**
   * Link all namespace-qualified calls in a workflow (top-level, scatter, and
   * conditional) to their imported sub-workflow nodes, promoting the call node
   * to 'subworkflow' and adopting its children.
   */
  private static linkWorkflowSubcalls(
    calls: any[],
    scatters: any[],
    conditionals: any[],
    workflowId: string,
    nodes: WdlGraphNode[]
  ): void {
    for (const call of calls) {
      if (call.task?.includes('.')) {
        this.linkOneSubworkflowCall(`${workflowId}.${call.name}`, call.task, nodes);
      }
    }
    this.linkScatterSubcalls(scatters, workflowId, nodes);
    this.linkConditionalSubcalls(conditionals, workflowId, nodes);
  }

  private static linkScatterSubcalls(
    scatters: any[],
    workflowId: string,
    nodes: WdlGraphNode[]
  ): void {
    for (const scatter of scatters) {
      for (const call of (scatter.calls ?? [])) {
        if (call.task?.includes('.')) {
          this.linkOneSubworkflowCall(`${workflowId}.${call.name}`, call.task, nodes);
        }
      }
      this.linkScatterSubcalls(scatter.nested_scatters ?? [], workflowId, nodes);
      this.linkConditionalSubcalls(scatter.nested_conditionals ?? [], workflowId, nodes);
    }
  }

  private static linkConditionalSubcalls(
    conditionals: any[],
    workflowId: string,
    nodes: WdlGraphNode[]
  ): void {
    for (const cond of conditionals) {
      for (const call of (cond.calls ?? [])) {
        if (call.task?.includes('.')) {
          this.linkOneSubworkflowCall(`${workflowId}.${call.name}`, call.task, nodes);
        }
      }
      this.linkScatterSubcalls(cond.nested_scatters ?? [], workflowId, nodes);
      this.linkConditionalSubcalls(cond.nested_conditionals ?? [], workflowId, nodes);
    }
  }

  /**
   * Promote a single call node to subworkflow and adopt the imported node's
   * children. The imported root node is removed from the graph.
   */
  private static linkOneSubworkflowCall(
    callNodeId: string,
    taskId: string,
    nodes: WdlGraphNode[]
  ): void {
    const callNode = nodes.find(n => n.id === callNodeId);
    const importedIdx = nodes.findIndex(n => n.id === taskId && !n.parent);
    if (!callNode || importedIdx < 0) return;

    const importedNode = nodes[importedIdx];
    callNode.type = 'subworkflow';
    for (const childId of importedNode.children) {
      const child = nodes.find(n => n.id === childId);
      if (child) child.parent = callNodeId;
      if (!callNode.children.includes(childId)) callNode.children.push(childId);
    }
    nodes.splice(importedIdx, 1);
  }
}