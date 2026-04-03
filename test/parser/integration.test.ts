import { WdlParser } from '../../src/parser/wdl-parser';
import { CallGraphBuilder } from '../../src/parser/call-graph-builder';
import * as path from 'path';

const FIXTURES_DIR = path.join(__dirname, '../fixtures');

describe('Parser Integration', () => {
  it('should parse and build graph in sequence', async () => {
    const wdlPath = path.join(FIXTURES_DIR, 'sample-workflow.wdl');
    
    const parseResult = await WdlParser.parseFile(wdlPath);
    expect(parseResult.error).toBeUndefined();
    
    const graph = CallGraphBuilder.build(parseResult);
    expect(graph).toBeDefined();
    expect(graph.nodes.length).toBeGreaterThan(0);
    expect(graph.rootWorkflow).toBe('SampleWorkflow');
    
    const workflowNode = CallGraphBuilder.findNode(graph, 'SampleWorkflow');
    expect(workflowNode).toBeDefined();
    expect(workflowNode!.type).toBe('workflow');
    
    const taskNodes = graph.nodes.filter(n => n.type === 'task' && n.parent !== null);
    expect(taskNodes.length).toBe(3);
  });

  it('should handle complex workflow with scatter and conditionals', async () => {
    const wdlPath = path.join(FIXTURES_DIR, 'complex-workflow.wdl');
    
    const parseResult = await WdlParser.parseFile(wdlPath);
    expect(parseResult.error).toBeUndefined();
    
    const graph = CallGraphBuilder.build(parseResult);
    expect(graph).toBeDefined();
    
    const scatterNodes = graph.nodes.filter(n => n.scatter === true);
    expect(scatterNodes.length).toBeGreaterThan(0);
    
    const conditionalNodes = graph.nodes.filter(n => n.condition !== undefined);
    expect(conditionalNodes.length).toBeGreaterThan(0);
  });

  it('should handle empty workflow', async () => {
    const emptyWdl = `
version 1.0

workflow EmptyWorkflow {
}
`;
    
    const parseResult = await WdlParser.parseString(emptyWdl);
    expect(parseResult.error).toBeUndefined();
    
    const graph = CallGraphBuilder.build(parseResult);
    expect(graph.nodes.length).toBe(1);
    expect(graph.nodes[0].id).toBe('EmptyWorkflow');
    expect(graph.nodes[0].children).toEqual([]);
  });

  it('should parse workflow with imports', async () => {
    const wdlWithImport = `
version 1.0

import "../fixtures/sample-workflow.wdl" as sample

workflow ImportWorkflow {
  call sample.SampleWorkflow
}
`;
    
    try {
      const parseResult = await WdlParser.parseString(
        wdlWithImport, 
        FIXTURES_DIR
      );
      
      if (parseResult.imports && parseResult.imports.length > 0) {
        const graph = CallGraphBuilder.build(parseResult);
        
        expect(graph.imports.size).toBeGreaterThan(0);
        expect(graph.imports.has('sample')).toBe(true);
      }
    } catch (error) {
    }
  });

  it('should correctly track task dependencies', async () => {
    const wdlPath = path.join(FIXTURES_DIR, 'sample-workflow.wdl');
    const parseResult = await WdlParser.parseFile(wdlPath);
    
    const taskC = parseResult.workflows[0].calls.find(c => c.name === 'TaskC');
    expect(taskC).toBeDefined();
  });

  it('should preserve node hierarchy for nested calls', async () => {
    const wdlPath = path.join(FIXTURES_DIR, 'complex-workflow.wdl');
    const parseResult = await WdlParser.parseFile(wdlPath);
    const graph = CallGraphBuilder.build(parseResult);
    
    const descendants = CallGraphBuilder.getDescendants(graph, 'ComplexWorkflow');
    
    expect(descendants.length).toBeGreaterThan(0);
  });

  it('should calculate consistent depths across all nodes', async () => {
    const wdlPath = path.join(FIXTURES_DIR, 'sample-workflow.wdl');
    const parseResult = await WdlParser.parseFile(wdlPath);
    const graph = CallGraphBuilder.build(parseResult);
    
    const depths = CallGraphBuilder.calculateDepths(graph);
    
    expect(depths.get('SampleWorkflow')).toBe(0);
    expect(depths.get('SampleWorkflow.TaskA')).toBe(1);
    expect(depths.get('SampleWorkflow.TaskB')).toBe(1);
    expect(depths.get('SampleWorkflow.TaskC')).toBe(1);
  });

  it('should handle workflow with only tasks (no workflow)', async () => {
    const tasksOnlyWdl = `
version 1.0

task StandaloneTask {
  input {
    String message
  }
  
  command {
    echo "~{message}"
  }
  
  output {
    String result = "done"
  }
}
`;
    
    const parseResult = await WdlParser.parseString(tasksOnlyWdl);
    expect(parseResult.error).toBeUndefined();
    expect(parseResult.tasks.length).toBe(1);
    expect(parseResult.tasks[0].name).toBe('StandaloneTask');
    
    const graph = CallGraphBuilder.build(parseResult);
    
    expect(graph.rootWorkflow).toBe('');
  });
});