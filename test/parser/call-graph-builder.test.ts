import { CallGraphBuilder } from '../../src/parser/call-graph-builder';
import { WdlParser, ParseResult } from '../../src/parser/wdl-parser';
import * as path from 'path';

const FIXTURES_DIR = path.join(__dirname, '../fixtures');

describe('CallGraphBuilder', () => {
  let simpleResult: ParseResult;
  let complexResult: ParseResult;

  beforeAll(async () => {
    simpleResult = await WdlParser.parseFile(path.join(FIXTURES_DIR, 'sample-workflow.wdl'));
    complexResult = await WdlParser.parseFile(path.join(FIXTURES_DIR, 'complex-workflow.wdl'));
  });

  describe('build', () => {
    it('should build call graph from simple workflow', () => {
      const graph = CallGraphBuilder.build(simpleResult);
      
      expect(graph).toBeDefined();
      expect(graph.nodes).toBeDefined();
      expect(graph.nodes.length).toBeGreaterThan(0);
      expect(graph.rootWorkflow).toBe('SampleWorkflow');
    });

    it('should create workflow node', () => {
      const graph = CallGraphBuilder.build(simpleResult);
      
      const workflowNode = graph.nodes.find(n => n.id === 'SampleWorkflow');
      
      expect(workflowNode).toBeDefined();
      expect(workflowNode!.type).toBe('workflow');
      expect(workflowNode!.parent).toBeNull();
      expect(workflowNode!.children).toBeDefined();
      expect(workflowNode!.children.length).toBe(3);
    });

    it('should create task nodes with correct parent', () => {
      const graph = CallGraphBuilder.build(simpleResult);
      
      const taskANode = graph.nodes.find(n => n.id === 'SampleWorkflow.TaskA');
      const taskBNode = graph.nodes.find(n => n.id === 'SampleWorkflow.TaskB');
      const taskCNode = graph.nodes.find(n => n.id === 'SampleWorkflow.TaskC');
      
      expect(taskANode).toBeDefined();
      expect(taskANode!.parent).toBe('SampleWorkflow');
      expect(taskANode!.type).toBe('task');
      expect(taskANode!.name).toBe('TaskA');
      
      expect(taskBNode).toBeDefined();
      expect(taskBNode!.parent).toBe('SampleWorkflow');
      
      expect(taskCNode).toBeDefined();
      expect(taskCNode!.parent).toBe('SampleWorkflow');
    });

    it('should link children correctly', () => {
      const graph = CallGraphBuilder.build(simpleResult);
      
      const workflowNode = graph.nodes.find(n => n.id === 'SampleWorkflow');
      
      expect(workflowNode!.children).toContain('SampleWorkflow.TaskA');
      expect(workflowNode!.children).toContain('SampleWorkflow.TaskB');
      expect(workflowNode!.children).toContain('SampleWorkflow.TaskC');
    });

    it('should handle scatter blocks', () => {
      const graph = CallGraphBuilder.build(complexResult);
      
      const scatterNodes = graph.nodes.filter(n => n.scatter === true);
      expect(scatterNodes.length).toBeGreaterThan(0);
      
      const scatterNode = graph.nodes.find(n => n.id.includes('scatter'));
      expect(scatterNode).toBeDefined();
      expect(scatterNode!.type).toBe('subworkflow');
    });

    it('should handle conditional blocks', () => {
      const graph = CallGraphBuilder.build(complexResult);
      
      const conditionalNodes = graph.nodes.filter(n => n.id.includes('if_'));
      expect(conditionalNodes.length).toBeGreaterThan(0);
      
      const conditionalNode = conditionalNodes[0];
      expect(conditionalNode!.type).toBe('subworkflow');
      expect(conditionalNode!.condition).toBeDefined();
    });

    it('should process conditionals within scatters', () => {
      const graph = CallGraphBuilder.build(complexResult);
      
      const conditionalNodes = graph.nodes.filter(n => n.id.includes('if_'));
      expect(conditionalNodes.length).toBeGreaterThan(0);
      
      const scatterNodes = graph.nodes.filter(n => n.scatter === true);
      expect(scatterNodes.length).toBeGreaterThan(0);
    });

    it('should set correct source file', () => {
      const graph = CallGraphBuilder.build(simpleResult);
      
      for (const node of graph.nodes) {
        expect(node.source).toBeDefined();
        expect(node.source).toContain('sample-workflow.wdl');
      }
    });
  });

  describe('findNode', () => {
    it('should find node by ID', () => {
      const graph = CallGraphBuilder.build(simpleResult);
      
      const node = CallGraphBuilder.findNode(graph, 'SampleWorkflow.TaskA');
      
      expect(node).toBeDefined();
      expect(node!.name).toBe('TaskA');
    });

    it('should return undefined for non-existent ID', () => {
      const graph = CallGraphBuilder.build(simpleResult);
      
      const node = CallGraphBuilder.findNode(graph, 'NonExistentNode');
      
      expect(node).toBeUndefined();
    });

    it('should find workflow node', () => {
      const graph = CallGraphBuilder.build(simpleResult);
      
      const node = CallGraphBuilder.findNode(graph, 'SampleWorkflow');
      
      expect(node).toBeDefined();
      expect(node!.type).toBe('workflow');
    });
  });

  describe('getDescendants', () => {
    it('should get all descendants', () => {
      const graph = CallGraphBuilder.build(simpleResult);
      
      const descendants = CallGraphBuilder.getDescendants(graph, 'SampleWorkflow');
      
      expect(descendants.length).toBe(3);
      
      const descendantNames = descendants.map(n => n.name);
      expect(descendantNames).toContain('TaskA');
      expect(descendantNames).toContain('TaskB');
      expect(descendantNames).toContain('TaskC');
    });

    it('should return empty array for leaf nodes', () => {
      const graph = CallGraphBuilder.build(simpleResult);
      
      const descendants = CallGraphBuilder.getDescendants(graph, 'SampleWorkflow.TaskA');
      
      expect(descendants).toEqual([]);
    });

    it('should return empty array for non-existent node', () => {
      const graph = CallGraphBuilder.build(simpleResult);
      
      const descendants = CallGraphBuilder.getDescendants(graph, 'NonExistent');
      
      expect(descendants).toEqual([]);
    });
  });

  describe('calculateDepths', () => {
    it('should calculate correct depths', () => {
      const graph = CallGraphBuilder.build(simpleResult);
      
      const depths = CallGraphBuilder.calculateDepths(graph);
      
      expect(depths.get('SampleWorkflow')).toBe(0);
      expect(depths.get('SampleWorkflow.TaskA')).toBe(1);
      expect(depths.get('SampleWorkflow.TaskB')).toBe(1);
      expect(depths.get('SampleWorkflow.TaskC')).toBe(1);
    });

    it('should handle nested structures', () => {
      const graph = CallGraphBuilder.build(complexResult);
      
      const depths = CallGraphBuilder.calculateDepths(graph);
      
      expect(depths.get('ComplexWorkflow')).toBe(0);
      
      const scatterDepths = Array.from(depths.entries())
        .filter(([id]) => id.includes('scatter'))
        .map(([, depth]) => depth);
      
      scatterDepths.forEach(depth => {
        expect(depth).toBeGreaterThanOrEqual(1);
      });
    });
  });

  describe('getAncestors', () => {
    it('should get ancestors for task nodes', () => {
      const graph = CallGraphBuilder.build(simpleResult);
      
      const ancestors = CallGraphBuilder.getAncestors(graph, 'SampleWorkflow.TaskA');
      
      expect(ancestors.length).toBe(1);
      expect(ancestors[0].id).toBe('SampleWorkflow');
    });

    it('should return empty array for root node', () => {
      const graph = CallGraphBuilder.build(simpleResult);
      
      const ancestors = CallGraphBuilder.getAncestors(graph, 'SampleWorkflow');
      
      expect(ancestors).toEqual([]);
    });

    it('should return empty array for non-existent node', () => {
      const graph = CallGraphBuilder.build(simpleResult);
      
      const ancestors = CallGraphBuilder.getAncestors(graph, 'NonExistent');
      
      expect(ancestors).toEqual([]);
    });
  });

  describe('merge', () => {
    it('should merge multiple call graphs', async () => {
      const graph1 = CallGraphBuilder.build(simpleResult);
      const graph2 = CallGraphBuilder.build(complexResult);
      
      const merged = CallGraphBuilder.merge([graph1, graph2]);
      
      expect(merged.nodes.length).toBe(graph1.nodes.length + graph2.nodes.length);
      expect(merged.imports.size).toBe(graph1.imports.size + graph2.imports.size);
    });

    it('should preserve root workflow from first graph', () => {
      const graph1 = CallGraphBuilder.build(simpleResult);
      const graph2 = CallGraphBuilder.build(complexResult);
      
      const merged = CallGraphBuilder.merge([graph1, graph2]);
      
      expect(merged.rootWorkflow).toBe(graph1.rootWorkflow);
    });
  });

  describe('hashString', () => {
    it('should generate consistent hash for same input', () => {
      const hash1 = (CallGraphBuilder as any).hashString('test_condition');
      const hash2 = (CallGraphBuilder as any).hashString('test_condition');
      
      expect(hash1).toBe(hash2);
    });

    it('should generate different hash for different input', () => {
      const hash1 = (CallGraphBuilder as any).hashString('condition_one');
      const hash2 = (CallGraphBuilder as any).hashString('condition_two');
      
      expect(hash1).not.toBe(hash2);
    });
  });
});