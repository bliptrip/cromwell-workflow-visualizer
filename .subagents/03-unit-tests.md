# Subagent Task: Implement Unit Tests

## Overview
Implement unit tests for the core components of the workflow visualizer: WDL parser integration and graph builder.

## Target Files
Create the following test files:
- `test/parser/wdl-parser.test.ts` - Tests for WDL parser
- `test/parser/call-graph-builder.test.ts` - Tests for graph builder
- `test/fixtures/sample-workflow.wdl` - Simple test WDL file
- `test/fixtures/complex-workflow.wdl` - Complex workflow with scatters/conditionals

## Context
This is a test suite for a Cromwell workflow visualizer. Tests should verify that:
1. WDL parsing produces correct AST
2. Call graph builder creates correct hierarchy
3. Scatters and conditionals are handled properly
4. Imports are resolved correctly

## Test Framework
Use Jest with ts-jest. Configuration is already in `jest.config.js`.

## Test Fixtures

### Simple Workflow (`test/fixtures/sample-workflow.wdl`)

```wdl
version 1.0

workflow SimpleWorkflow {
  input {
    String name
    Int count
  }
  
  call TaskA { input: in_name = name }
  call TaskB { input: in_count = count }
  call TaskC { input: a_out = TaskA.out, b_out = TaskB.out }
  
  output {
    Array[String] results = TaskC.results
  }
}

task TaskA {
  input {
    String in_name
  }
  
  command {
    echo "TaskA: ${in_name}"
  }
  
  output {
    String out = "A_output"
  }
}

task TaskB {
  input {
    Int in_count
  }
  
  command {
    echo "TaskB: ${in_count}"
  }
  
  output {
    String out = "B_output"
  }
}

task TaskC {
  input {
    String a_out
    String b_out
  }
  
  command {
    echo "TaskC: ${a_out} ${b_out}"
  }
  
  output {
    Array[String] results = ["result1", "result2"]
  }
}
```

### Complex Workflow (`test/fixtures/complex-workflow.wdl`)

```wdl
version 1.0

workflow ComplexWorkflow {
  input {
    Array[String] samples
    Boolean run_qc = true
    Boolean run_variant_caller = true
  }
  
  scatter (sample in samples) {
    call ProcessSample { input: sample = sample }
    
    if (run_qc) {
      call QualityCheck { input: data = ProcessSample.output }
    }
  }
  
  if (run_variant_caller) {
    call VariantCaller { input: samples = ProcessSample.output }
  }
  
  output {
    Array[String] processed = ProcessSample.output
  }
}

task ProcessSample {
  input {
    String sample
  }
  
  command {
    echo "Processing ${sample}"
  }
  
  output {
    String output = "processed_${sample}"
  }
}

task QualityCheck {
  input {
    String data
  }
  
  command {
    echo "QC for ${data}"
  }
  
  output {
    String qc_result = "qc_passed"
  }
}

task VariantCaller {
  input {
    Array[String] samples
  }
  
  command {
    echo "Calling variants"
  }
  
  output {
    String vcf = "variants.vcf"
  }
}
```

## Test: WDL Parser (`test/parser/wdl-parser.test.ts`)

```typescript
import { WdlParser } from '../../src/parser/wdl-parser';
import { resolve } from 'path';

const fixturesDir = resolve(__dirname, '../fixtures');

describe('WdlParser', () => {
  describe('parseFile', () => {
    it('should parse simple workflow', async () => {
      const wdlPath = resolve(fixturesDir, 'sample-workflow.wdl');
      const result = await WdlParser.parseFile(wdlPath);
      
      expect(result.error).toBeUndefined();
      expect(result.version).toBe('1.0');
      expect(result.workflows).toHaveLength(1);
      expect(result.workflows[0].name).toBe('SimpleWorkflow');
    });
    
    it('should extract workflow calls', async () => {
      const wdlPath = resolve(fixturesDir, 'sample-workflow.wdl');
      const result = await WdlParser.parseFile(wdlPath);
      
      const workflow = result.workflows[0];
      expect(workflow.calls).toHaveLength(3);
      
      const callNames = workflow.calls.map(c => c.name);
      expect(callNames).toContain('TaskA');
      expect(callNames).toContain('TaskB');
      expect(callNames).toContain('TaskC');
    });
    
    it('should extract task definitions', async () => {
      const wdlPath = resolve(fixturesDir, 'sample-workflow.wdl');
      const result = await WdlParser.parseFile(wdlPath);
      
      expect(result.tasks).toHaveLength(3);
      expect(result.tasks.map(t => t.name)).toEqual(
        expect.arrayContaining(['TaskA', 'TaskB', 'TaskC'])
      );
    });
    
    it('should parse scatter blocks', async () => {
      const wdlPath = resolve(fixturesDir, 'complex-workflow.wdl');
      const result = await WdlParser.parseFile(wdlPath);
      
      const workflow = result.workflows[0];
      expect(workflow.scatter).toBeDefined();
      expect(workflow.scatter).toHaveLength(1);
      expect(workflow.scatter[0].variable).toBe('sample');
    });
    
    it('should parse conditional blocks', async () => {
      const wdlPath = resolve(fixturesDir, 'complex-workflow.wdl');
      const result = await WdlParser.parseFile(wdlPath);
      
      const workflow = result.workflows[0];
      expect(workflow.conditionals).toBeDefined();
      expect(workflow.conditionals.length).toBeGreaterThan(0);
    });
    
    it('should handle non-existent file', async () => {
      const wdlPath = resolve(fixturesDir, 'non-existent.wdl');
      
      await expect(WdlParser.parseFile(wdlPath)).rejects.toThrow();
    });
  });
  
  describe('parseString', () => {
    it('should parse WDL from string', async () => {
      const wdlContent = `
        version 1.0
        workflow Test {
          call TaskA
        }
        task TaskA {
          command { echo "hello" }
        }
      `;
      
      const result = await WdlParser.parseString(wdlContent);
      expect(result.error).toBeUndefined();
      expect(result.workflows).toHaveLength(1);
    });
  });
});
```

## Test: Call Graph Builder (`test/parser/call-graph-builder.test.ts`)

```typescript
import { CallGraphBuilder } from '../../src/parser/call-graph-builder';
import { WdlParser } from '../../src/parser/wdl-parser';
import { resolve } from 'path';

const fixturesDir = resolve(__dirname, '../fixtures');

describe('CallGraphBuilder', () => {
  describe('build', () => {
    it('should build call graph from simple workflow', async () => {
      const wdlPath = resolve(fixturesDir, 'sample-workflow.wdl');
      const parseResult = await WdlParser.parseFile(wdlPath);
      const graph = CallGraphBuilder.build(parseResult);
      
      expect(graph.nodes.length).toBeGreaterThan(0);
      expect(graph.rootWorkflow).toBe('SimpleWorkflow');
    });
    
    it('should create workflow node', async () => {
      const wdlPath = resolve(fixturesDir, 'sample-workflow.wdl');
      const parseResult = await WdlParser.parseFile(wdlPath);
      const graph = CallGraphBuilder.build(parseResult);
      
      const workflowNode = graph.nodes.find(n => n.type === 'workflow');
      expect(workflowNode).toBeDefined();
      expect(workflowNode?.name).toBe('SimpleWorkflow');
      expect(workflowNode?.parent).toBeNull();
    });
    
    it('should create task nodes with correct parent', async () => {
      const wdlPath = resolve(fixturesDir, 'sample-workflow.wdl');
      const parseResult = await WdlParser.parseFile(wdlPath);
      const graph = CallGraphBuilder.build(parseResult);
      
      const taskANode = graph.nodes.find(n => n.name === 'TaskA');
      expect(taskANode).toBeDefined();
      expect(taskANode?.type).toBe('task');
      expect(taskANode?.parent).toBe('SimpleWorkflow');
    });
    
    it('should link children correctly', async () => {
      const wdlPath = resolve(fixturesDir, 'sample-workflow.wdl');
      const parseResult = await WdlParser.parseFile(wdlPath);
      const graph = CallGraphBuilder.build(parseResult);
      
      const workflowNode = graph.nodes.find(n => n.type === 'workflow');
      expect(workflowNode?.children.length).toBe(3);
      
      const childIds = workflowNode?.children || [];
      expect(childIds).toContain('SimpleWorkflow.TaskA');
      expect(childIds).toContain('SimpleWorkflow.TaskB');
      expect(childIds).toContain('SimpleWorkflow.TaskC');
    });
    
    it('should handle scatter blocks', async () => {
      const wdlPath = resolve(fixturesDir, 'complex-workflow.wdl');
      const parseResult = await WdlParser.parseFile(wdlPath);
      const graph = CallGraphBuilder.build(parseResult);
      
      const scatterNodes = graph.nodes.filter(n => n.scatter === true);
      expect(scatterNodes.length).toBeGreaterThan(0);
    });
    
    it('should handle conditional blocks', async () => {
      const wdlPath = resolve(fixturesDir, 'complex-workflow.wdl');
      const parseResult = await WdlParser.parseFile(wdlPath);
      const graph = CallGraphBuilder.build(parseResult);
      
      const conditionalNodes = graph.nodes.filter(n => n.condition !== undefined);
      expect(conditionalNodes.length).toBeGreaterThan(0);
    });
  });
  
  describe('findNode', () => {
    it('should find node by ID', async () => {
      const wdlPath = resolve(fixturesDir, 'sample-workflow.wdl');
      const parseResult = await WdlParser.parseFile(wdlPath);
      const graph = CallGraphBuilder.build(parseResult);
      
      const node = CallGraphBuilder.findNode(graph, 'SimpleWorkflow.TaskA');
      expect(node).toBeDefined();
      expect(node?.name).toBe('TaskA');
    });
    
    it('should return undefined for non-existent ID', async () => {
      const wdlPath = resolve(fixturesDir, 'sample-workflow.wdl');
      const parseResult = await WdlParser.parseFile(wdlPath);
      const graph = CallGraphBuilder.build(parseResult);
      
      const node = CallGraphBuilder.findNode(graph, 'NonExistent');
      expect(node).toBeUndefined();
    });
  });
  
  describe('getDescendants', () => {
    it('should get all descendants', async () => {
      const wdlPath = resolve(fixturesDir, 'sample-workflow.wdl');
      const parseResult = await WdlParser.parseFile(wdlPath);
      const graph = CallGraphBuilder.build(parseResult);
      
      const descendants = CallGraphBuilder.getDescendants(graph, 'SimpleWorkflow');
      expect(descendants.length).toBe(3);
    });
  });
  
  describe('calculateDepths', () => {
    it('should calculate correct depths', async () => {
      const wdlPath = resolve(fixturesDir, 'sample-workflow.wdl');
      const parseResult = await WdlParser.parseFile(wdlPath);
      const graph = CallGraphBuilder.build(parseResult);
      
      const depths = CallGraphBuilder.calculateDepths(graph);
      
      expect(depths.get('SimpleWorkflow')).toBe(0);
      expect(depths.get('SimpleWorkflow.TaskA')).toBe(1);
    });
  });
});
```

## Test: Integration (`test/parser/integration.test.ts`)

```typescript
import { WdlParser } from '../../src/parser/wdl-parser';
import { CallGraphBuilder } from '../../src/parser/call-graph-builder';
import { resolve } from 'path';

const fixturesDir = resolve(__dirname, '../fixtures');

describe('Parser Integration', () => {
  it('should parse and build graph in sequence', async () => {
    const wdlPath = resolve(fixturesDir, 'sample-workflow.wdl');
    
    // Parse WDL
    const parseResult = await WdlParser.parseFile(wdlPath);
    expect(parseResult.error).toBeUndefined();
    
    // Build graph
    const graph = CallGraphBuilder.build(parseResult);
    expect(graph.nodes.length).toBeGreaterThan(0);
  });
  
  it('should handle empty workflow', async () => {
    const wdlContent = `
      version 1.0
      workflow Empty {
      }
    `;
    
    const parseResult = await WdlParser.parseString(wdlContent);
    const graph = CallGraphBuilder.build(parseResult);
    
    expect(graph.nodes).toHaveLength(1); // Just the workflow node
  });
});
```

## Running Tests

Add to `package.json`:
```json
{
  "scripts": {
    "test": "jest",
    "test:watch": "jest --watch",
    "test:coverage": "jest --coverage"
  }
}
```

Run tests:
```bash
npm test
npm run test:watch
npm run test:coverage
```

## Test Coverage Goals

- **Parser:** 80%+ coverage
- **Graph Builder:** 90%+ coverage
- **Error handling:** All error paths covered

## Mocking External Dependencies

For tests that don't need actual WDL files:
```typescript
jest.mock('../src/parser/wdl-parser', () => ({
  WdlParser: {
    parseFile: jest.fn()
  }
}));
```

## Deliverables
1. All test files created
2. Test fixtures (simple and complex WDL files)
3. All tests passing
4. 80%+ code coverage for parser module