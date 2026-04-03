# Subagent Delegation Instructions

This directory contains task instructions for delegating implementation work to subagents.

## Overview

These markdown files define self-contained tasks that can be delegated to subagents (e.g., ollama/glm-4.7-flash). Each file includes:

- **Overview**: What needs to be implemented
- **Target Files**: Files to create/modify
- **Context**: How the component fits into the larger project
- **Requirements**: Detailed specification
- **Deliverables**: What to return when complete

## Delegation Workflow

### For Human Operator:

1. **Choose a task** from the list below
2. **Spawn a subagent** with the task file content as the prompt
3. **Review output** - verify files were created correctly
4. **Run tests** - ensure no TypeScript errors
5. **Integrate** - merge into main development branch

### Command Pattern:

```bash
# Start a subagent for task 01
task-agent --task-file .subagents/01-cromwell-api-client.md

# Or manually paste the markdown content as a prompt
```

## Task Instructions

| Task | File | Complexity | Status |
|------|------|------------|--------|
| **01** API Client | `01-cromwell-api-client.md` | Low | Available |
| **02** Dev Server | `02-development-server.md` | Low | Available |
| **03** Unit Tests | `03-unit-tests.md` | Medium | Available |

## Task Details

### Task 01: Cromwell API Client
**Complexity:** Low
**Estimated Time:** 1-2 hours
**Dependencies:** None
**Files:**
- `src/api/cromwell-client.ts`
- `src/api/poll-manager.ts`
- `src/api/errors.ts`
- `src/api/index.ts`

**What it does:**
Creates an HTTP client that talks to Cromwell's REST API. Fetches workflow status and metadata. Implements polling with exponential backoff.

**Key interfaces:**
- `CromwellClient.getStatus(workflowId)`
- `CromwellClient.getMetadata(workflowId, options)`
- `PollManager.start(workflowId, options, callback)`

---

### Task 02: Development Server
**Complexity:** Low
**Estimated Time:** 1 hour
**Dependencies:** Task 01 (for testing proxy)
**Files:**
- `src/server/dev-server.ts`
- `src/server/proxy.ts`
- `src/server/wdl-server.ts`
- `src/server/index.ts`
- `static/index.html`
- `static/styles.css`

**What it does:**
Creates an Express.js server for local development. Serves static files and proxies API requests to Cromwell (avoiding CORS issues).

**Key features:**
- Serve static files from `./static`
- Proxy `/api/*` to Cromwell
- Serve WDL files from user-specified directory
- Health check endpoint

---

### Task 03: Unit Tests
**Complexity:** Medium
**Estimated Time:** 2-3 hours
**Dependencies:** Core parser (already implemented)
**Files:**
- `test/parser/wdl-parser.test.ts`
- `test/parser/call-graph-builder.test.ts`
- `test/fixtures/sample-workflow.wdl`
- `test/fixtures/complex-workflow.wdl`

**What it does:**
Creates Jest tests for the WDL parser and call graph builder. Uses test fixtures for simple and complex workflows.

**Key test suites:**
- WDL parser file/string parsing
- Call graph hierarchy construction
- Scatter/conditional handling
- Error cases

---

## Post-Delegation Checklist

After a subagent completes a task, verify:

- [ ] All specified files exist
- [ ] No TypeScript errors (`npm run typecheck`)
- [ ] Imports are correct
- [ ] Exports are properly defined
- [ ] Tests pass (`npm test`)
- [ ] Code style matches existing patterns

## Integration Testing

After all delegated tasks are complete:

1. **Run full test suite:**
   ```bash
   npm test
   npm run typecheck
   ```

2. **Start dev server:**
   ```bash
   npm run dev
   ```

3. **Verify API proxy works:**
   ```bash
   curl http://localhost:3000/health
   ```

4. **Test WDL file serving:**
   ```bash
   curl http://localhost:3000/wdl/test-workflow.wdl
   ```

## Notes for Subagents

When implementing, subagents should:

1. **Read existing code** - Check `src/types/*.ts` for type definitions
2. **Follow patterns** - Match coding style of existing files
3. **No external dependencies** - Use only packages already in `package.json`
4. **Type safety** - All functions must have TypeScript types
5. **Error handling** - Always handle errors gracefully
6. **Comments** - Add JSDoc comments for public APIs

## Current Project State

What's already implemented:
- Project structure (package.json, tsconfig.json, rollup.config.js)
- Type definitions (`src/types/*.ts`)
- WDL parser Python script (`scripts/wdl_parser.py`)
- WDL parser TypeScript wrapper (`src/parser/wdl-parser.ts`)
- Call graph builder (`src/parser/call-graph-builder.ts`)

What needs implementation (delegated):
- Cromwell API client (Task 01)
- Development server (Task 02)
- Unit tests (Task 03)

What needs implementation (main agent):
- Graph merger + state propagation
- D3.js visualization
- UI components
- Integration and final testing