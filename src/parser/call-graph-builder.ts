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
    
    // Link imported sub-workflow nodes to their call sites.
    // After processCalls, a call like `call preprocessing.PreprocessingReads` produces a
    // leaf node `EmpiricalFullPipeline.PreprocessingReads` (type task, no children).
    // processImportedWorkflow produces a separate root node `preprocessing.PreprocessingReads`
    // (parent null) with the actual task children.
    // Here we merge: the call node adopts the imported node's children and is promoted to
    // subworkflow, and the redundant imported root node is removed.
    if (parseResult.workflows && parseResult.workflows.length > 0) {
      const workflow = parseResult.workflows[0];
      for (const call of workflow.calls) {
        if (!call.task || !call.task.includes('.')) continue; // local task, not a sub-workflow import
        const callNodeId = `${workflow.name}.${call.name}`;
        const callNode = nodes.find(n => n.id === callNodeId);
        const importedIdx = nodes.findIndex(n => n.id === call.task && !n.parent);
        if (callNode && importedIdx >= 0) {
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
  private static processScatters(
    scatters: any[],
    parentId: string,
    nodes: WdlGraphNode[],
    source: string
  ): void {
    for (const scatter of scatters) {
      const scatterId = `${parentId}.scatter_${scatter.variable}`;
      
      const scatterNode: WdlGraphNode = {
        id: scatterId,
        name: `scatter_${scatter.variable}`,
        type: 'subworkflow', // Scatter blocks are like subworkflows
        parent: parentId,
        children: [],
        source,
        scatter: true,
      };
      
      nodes.push(scatterNode);
      
      // Add to parent's children
      const parent = nodes.find(n => n.id === parentId);
      if (parent) {
        parent.children.push(scatterId);
      }
      
      // Process calls within scatter
      if (scatter.calls) {
        for (const call of scatter.calls) {
          const nodeId = `${scatterId}.${call.name}`;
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
          scatterNode.children.push(nodeId);
        }
      }
      
      // Process nested scatters
      if (scatter.nested_scatters) {
        this.processScatters(scatter.nested_scatters, scatterId, nodes, source);
      }
      
      // Process nested conditionals
      if (scatter.nested_conditionals) {
        this.processConditionals(scatter.nested_conditionals, scatterId, nodes, source);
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
    source: string
  ): void {
    for (const conditional of conditionals) {
      // Create a hash from the condition expression for a stable ID
      const conditionHash = this.hashString(conditional.expression);
      const condId = `${parentId}.if_${conditionHash}`;
      
      const condNode: WdlGraphNode = {
        id: condId,
        name: 'if',
        type: 'subworkflow', // Conditionals are like subworkflows
        parent: parentId,
        children: [],
        source,
        condition: conditional.expression,
      };
      
      nodes.push(condNode);
      
      // Add to parent's children
      const parent = nodes.find(n => n.id === parentId);
      if (parent) {
        parent.children.push(condId);
      }
      
      // Process calls within conditional
      if (conditional.calls) {
        for (const call of conditional.calls) {
          const nodeId = `${condId}.${call.name}`;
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
          condNode.children.push(nodeId);
        }
      }
      
      // Process nested scatters
      if (conditional.nested_scatters) {
        this.processScatters(conditional.nested_scatters, condId, nodes, source);
      }
      
      // Process nested conditionals
      if (conditional.nested_conditionals) {
        this.processConditionals(conditional.nested_conditionals, condId, nodes, source);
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
}