---
description: Implement unit tests for parser and graph builder
mode: subagent
model: ollama/glm-4.7-flash
temperature: 0.1
permission:  
  write: allow
  edit: allow
  bash: ask
  webfetch: deny
---

# Task: Implement Unit Tests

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

Create a WDL file with:
- Version declaration
- Simple workflow with 3 calls (TaskA, TaskB, TaskC)
- Task dependencies (TaskC depends on TaskA and TaskB)
- Input/output declarations
- 3 task definitions

### Complex Workflow (`test/fixtures/complex-workflow.wdl`)

Create a WDL file with:
- Scatter block over array
- Conditional (if) block
- Nested scatter within conditional
- Multiple task calls within scatter

## Test: WDL Parser (`test/parser/wdl-parser.test.ts`)

### Test Suites:

**describe('WdlParser')**
- `describe('parseFile')`
  - `it('should parse simple workflow')` - Parse sample-workflow.wdl, verify no errors, check version
  - `it('should extract workflow calls')` - Verify 3 calls extracted with correct names
  - `it('should extract task definitions')` - Verify 3 tasks with correct names
  - `it('should parse scatter blocks')` - Use complex-workflow.wdl
  - `it('should parse conditional blocks')` - Use complex-workflow.wdl
  - `it('should handle non-existent file')` - Expect rejection

- `describe('parseString')`
  - `it('should parse WDL from string')` - Inline WDL string test

## Test: Call Graph Builder (`test/parser/call-graph-builder.test.ts`)

### Test Suites:

**describe('CallGraphBuilder')**
- `describe('build')`
  - `it('should build call graph from simple workflow')`
  - `it('should create workflow node')` - Root node with correct properties
  - `it('should create task nodes with correct parent')`
  - `it('should link children correctly')` - Verify workflow.children contains task IDs
  - `it('should handle scatter blocks')` - Scatter nodes with flag set
  - `it('should handle conditional blocks')` - Conditional nodes with condition

- `describe('findNode')`
  - `it('should find node by ID')`
  - `it('should return undefined for non-existent ID')`

- `describe('getDescendants')`
  - `it('should get all descendants')` - Workflow node should have 3 descendants

- `describe('calculateDepths')`
  - `it('should calculate correct depths')` - Workflow at depth 0, tasks at depth 1

## Test: Integration (`test/parser/integration.test.ts`)

### Test Suites:

**describe('Parser Integration')**
- `it('should parse and build graph in sequence')` - End-to-end test
- `it('should handle empty workflow')` - Empty workflow WDL string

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

## Test Coverage Goals

- **Parser:** 80%+ coverage
- **Graph Builder:** 90%+ coverage
- **Error handling:** All error paths covered

## Deliverables
1. All test files created
2. Test fixtures (simple and complex WDL files)
3. All tests passing (after core components are implemented)
4. 80%+ code coverage for parser module