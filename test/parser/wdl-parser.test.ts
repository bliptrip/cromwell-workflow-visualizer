import { WdlParser } from '../../src/parser/wdl-parser';
import * as path from 'path';

const FIXTURES_DIR = path.join(__dirname, '../fixtures');

describe('WdlParser', () => {
  describe('parseFile', () => {
    const sampleWorkflowPath = path.join(FIXTURES_DIR, 'sample-workflow.wdl');
    const complexWorkflowPath = path.join(FIXTURES_DIR, 'complex-workflow.wdl');

    it('should parse simple workflow', async () => {
      const result = await WdlParser.parseFile(sampleWorkflowPath);
      
      expect(result).toBeDefined();
      expect(result.error).toBeUndefined();
      expect(result.version).toBe('1.0');
      expect(result.file).toBe(sampleWorkflowPath);
    });

    it('should extract workflow calls', async () => {
      const result = await WdlParser.parseFile(sampleWorkflowPath);
      
      expect(result.workflows).toBeDefined();
      expect(result.workflows.length).toBeGreaterThan(0);
      
      const workflow = result.workflows[0];
      expect(workflow.name).toBe('SampleWorkflow');
      expect(workflow.calls).toBeDefined();
      expect(workflow.calls.length).toBe(3);
      
      const callNames = workflow.calls.map(c => c.name);
      expect(callNames).toContain('TaskA');
      expect(callNames).toContain('TaskB');
      expect(callNames).toContain('TaskC');
    });

    it('should extract task definitions', async () => {
      const result = await WdlParser.parseFile(sampleWorkflowPath);
      
      expect(result.tasks).toBeDefined();
      expect(result.tasks.length).toBe(3);
      
      const taskNames = result.tasks.map(t => t.name);
      expect(taskNames).toContain('TaskA');
      expect(taskNames).toContain('TaskB');
      expect(taskNames).toContain('TaskC');
    });

    it('should parse scatter blocks', async () => {
      const result = await WdlParser.parseFile(complexWorkflowPath);
      
      expect(result.workflows).toBeDefined();
      const workflow = result.workflows[0];
      
      expect(workflow.scatter).toBeDefined();
      expect(workflow.scatter.length).toBeGreaterThan(0);
      
      const scatter = workflow.scatter[0];
      expect(scatter.variable).toBe('input_file');
      expect(scatter.calls).toBeDefined();
      expect(scatter.calls.length).toBeGreaterThan(0);
    });

    it('should parse conditional blocks', async () => {
      const result = await WdlParser.parseFile(complexWorkflowPath);
      
      expect(result.workflows).toBeDefined();
      const workflow = result.workflows[0];
      
      expect(workflow.scatter).toBeDefined();
      expect(workflow.scatter.length).toBeGreaterThan(0);
      
      const scatter = workflow.scatter[0];
      expect(scatter.nested_conditionals).toBeDefined();
      expect(scatter.nested_conditionals.length).toBeGreaterThan(0);
    });

    it('should handle non-existent file', async () => {
      const nonExistentPath = path.join(FIXTURES_DIR, 'non-existent.wdl');
      
      await expect(WdlParser.parseFile(nonExistentPath)).rejects.toThrow();
    });

    it('should extract workflow inputs and outputs', async () => {
      const result = await WdlParser.parseFile(sampleWorkflowPath);
      
      const workflow = result.workflows[0];
      
      expect(workflow.inputs).toBeDefined();
      expect(workflow.inputs.length).toBe(3);
      
      expect(workflow.outputs).toBeDefined();
      expect(workflow.outputs.length).toBe(2);
    });

    it('should parse task runtime attributes', async () => {
      const result = await WdlParser.parseFile(sampleWorkflowPath);
      
      const taskA = result.tasks.find(t => t.name === 'TaskA');
      expect(taskA).toBeDefined();
      expect(taskA!.runtime).toBeDefined();
      expect(taskA!.runtime.docker).toContain('ubuntu');
      expect(taskA!.runtime.memory).toContain('4');
    });
  });

  describe('parseString', () => {
    it('should parse WDL from string', async () => {
      const wdlContent = `
version 1.0

workflow TestWorkflow {
  call Hello
}

task Hello {
  command {
    echo "Hello World"
  }
}
`;
      
      const result = await WdlParser.parseString(wdlContent);
      
      expect(result).toBeDefined();
      expect(result.error).toBeUndefined();
      expect(result.version).toBe('1.0');
      expect(result.workflows[0].name).toBe('TestWorkflow');
      expect(result.workflows[0].calls.length).toBe(1);
      expect(result.workflows[0].calls[0].name).toBe('Hello');
    });

    it('should parse workflow with inputs', async () => {
      const wdlContent = `
version 1.0

workflow InputWorkflow {
  input {
    String name
    Int count = 10
  }
  
  call Process { input: name = name, count = count }
}

task Process {
  input {
    String name
    Int count
  }
  
  command {
    echo "~{name}" ~{count} times
  }
}
`;
      
      const result = await WdlParser.parseString(wdlContent);
      
      expect(result.error).toBeUndefined();
      expect(result.workflows[0].inputs.length).toBe(2);
      expect(result.workflows[0].inputs[0].name).toBe('name');
      expect(result.workflows[0].inputs[1].default).toBe('10');
    });

    it('should handle invalid WDL syntax', async () => {
      const invalidWdl = `
version 1.0

workflow BrokenWorkflow {
  call NonExistentTask
  # Missing closing brace
`;
      
      await expect(WdlParser.parseString(invalidWdl)).rejects.toThrow();
    });
  });

  describe('parseFileSync', () => {
    it('should parse WDL file synchronously', () => {
      const sampleWorkflowPath = path.join(FIXTURES_DIR, 'sample-workflow.wdl');
      
      const result = WdlParser.parseFileSync(sampleWorkflowPath);
      
      expect(result).toBeDefined();
      expect(result.version).toBe('1.0');
      expect(result.workflows[0].name).toBe('SampleWorkflow');
    });
  });
});