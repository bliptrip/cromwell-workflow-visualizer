#!/usr/bin/env python3
"""
WDL Parser - Extracts call graph from WDL files using miniwdl library.
Outputs JSON AST to stdout.
"""

import json
import re
import sys
import os
from pathlib import Path

# Add miniwdl to path
sys.path.insert(0, '/home/maule2/.local/lib/python3.10/site-packages')

import WDL

def parse_wdl_file(wdl_path: str, base_dir: str = None):
    """
    Parse a WDL file and extract call graph structure.
    
    Args:
        wdl_path: Path to WDL file (absolute or relative)
        base_dir: Base directory for resolving imports (defaults to WDL file parent)
        
    Returns:
        Dict with call graph structure
    """
    try:
        # Resolve to absolute path
        wdl_path_obj = Path(wdl_path).resolve()
        wdl_path_str = str(wdl_path_obj)
        
        # Determine base directory for imports
        if base_dir:
            base_dir = str(Path(base_dir).resolve())
        else:
            # For Cromwell-style WDL, imports are relative to the WDL file's parent
            base_dir = str(wdl_path_obj.parent)
        
        # Parse with miniwdl
        # miniwdl.load accepts a path parameter for import resolution
        doc = WDL.load(wdl_path_str, path=[base_dir])
        
        # Extract structure
        result = {
            'file': wdl_path_str,
            'base_dir': base_dir,
            'version': doc.wdl_version if hasattr(doc, 'wdl_version') else 'unknown',
            'imports': extract_imports(doc),
            'workflows': extract_workflows(doc),
            'tasks': extract_tasks(doc)
        }
        
        return result
        
    except Exception as e:
        import traceback
        return {
            'error': str(e),
            'traceback': traceback.format_exc(),
            'file': str(wdl_path)
        }

def extract_imports(doc):
    """Extract import statements."""
    imports = []
    if hasattr(doc, 'imports') and doc.imports:
        for imp in doc.imports:
            import_data = {
                'uri': imp.uri,
                'namespace': imp.namespace if hasattr(imp, 'namespace') else imp.uri.split('/')[-1].replace('.wdl', ''),
                'pos': f"{imp.pos.abspath}:{imp.pos.line}:{imp.pos.column}" if hasattr(imp, 'pos') else None
            }
            imports.append(import_data)
    return imports

def extract_workflows(doc):
    """Extract workflow declarations."""
    workflows = []
    
    if not doc.workflow:
        return workflows
    
    wf = doc.workflow
    
    workflow_data = {
        'name': wf.name,
        'calls': extract_calls(wf.body),
        'inputs': extract_inputs(wf.inputs) if hasattr(wf, 'inputs') and wf.inputs else [],
        'outputs': extract_outputs(wf.outputs) if hasattr(wf, 'outputs') and wf.outputs else [],
        'scatter': extract_scatters(wf.body),
        'conditionals': extract_conditionals(wf.body)
    }
    
    workflows.append(workflow_data)
    return workflows

def build_var_to_calls_map(body, sibling_names: set) -> dict:
    """
    Scan workflow-level Decl nodes to build a map of variable_name → {call_names}.
    This resolves the case where a call's output is stored in a workflow-level
    variable and then passed to another call, creating an indirect dependency:
      File idx = GenomeIndex.bwa_index   # Decl references GenomeIndex
      call EmpiricalReads { input: idx = idx }  # uses var, not GenomeIndex directly
    """
    var_to_calls = {}
    for element in (body or []):
        if isinstance(element, WDL.Tree.Decl):
            refs = set()
            expr_str = str(element.expr) if hasattr(element, 'expr') and element.expr else ''
            for m in re.finditer(r'\b(\w+)\.\w+', expr_str):
                ref = m.group(1)
                if ref in sibling_names:
                    refs.add(ref)
            if refs:
                var_to_calls[element.name] = refs
    return var_to_calls


def extract_calls(body, sibling_names=None) -> list:
    """Extract call statements from workflow body."""
    calls = []

    if not body:
        return calls

    # Collect sibling call names in this scope for implicit dependency detection
    if sibling_names is None:
        sibling_names = {el.name for el in body if isinstance(el, WDL.Tree.Call)}

    # Build a map of workflow-level variable → calls it references so we can
    # resolve indirect dependencies (call output stored in a var, var used later).
    var_to_calls = build_var_to_calls_map(body, sibling_names)

    for element in body:
        if isinstance(element, WDL.Tree.Call):
            call_data = {
                'name': element.name,
                'task': '.'.join(element.callee_id) if hasattr(element, 'callee_id') and element.callee_id else (element.callee.name if hasattr(element, 'callee') and element.callee else element.name),
                'alias': element.name,
                'inputs': {},
                'after': [],
                'dependencies': [],
                'scatter_index': None,
                'conditional': None
            }

            # Extract inputs and scan for implicit sibling dependencies.
            # Also resolve references through workflow-level intermediate variables.
            if element.inputs:
                dep_set = set()
                for k, v in element.inputs.items():
                    v_str = str(v)
                    call_data['inputs'][k] = v_str
                    # Direct reference: CallName.output_field
                    for m in re.finditer(r'\b(\w+)\.\w+', v_str):
                        ref = m.group(1)
                        if ref in sibling_names and ref != element.name:
                            dep_set.add(ref)
                    # Indirect reference: bare variable that maps to a call output
                    for m in re.finditer(r'\b(\w+)\b', v_str):
                        ref = m.group(1)
                        if ref in var_to_calls:
                            dep_set.update(var_to_calls[ref] - {element.name})
                call_data['dependencies'] = sorted(dep_set)

            # Extract after dependencies
            if hasattr(element, 'after') and element.after:
                call_data['after'] = [str(a) for a in element.after]

            calls.append(call_data)

        # Also check within scatter blocks
        elif isinstance(element, WDL.Tree.Scatter):
            sc_siblings = {el.name for el in element.body if isinstance(el, WDL.Tree.Call)}
            scatter_calls = extract_calls(element.body, sc_siblings)
            for call in scatter_calls:
                call['scatter_index'] = element.variable
                call['scatter_expr'] = str(element.expr)
            calls.extend(scatter_calls)

        # Check within conditional blocks
        elif isinstance(element, WDL.Tree.Conditional):
            cond_siblings = {el.name for el in element.body if isinstance(el, WDL.Tree.Call)}
            cond_calls = extract_calls(element.body, cond_siblings)
            for call in cond_calls:
                call['conditional'] = 'conditional'
                call['condition_expr'] = str(element.expr)
            calls.extend(cond_calls)

    return calls

def extract_scatters(body) -> list:
    """Extract scatter statements."""
    scatters = []
    
    if not body:
        return scatters
    
    for element in body:
        if isinstance(element, WDL.Tree.Scatter):
            scatter_data = {
                'variable': element.variable,
                'collection': str(element.expr),
                'calls': extract_calls(element.body),
                'nested_scatters': extract_scatters(element.body),
                'nested_conditionals': extract_conditionals(element.body)
            }
            scatters.append(scatter_data)
    
    return scatters

def extract_conditionals(body) -> list:
    """Extract if statements."""
    conditionals = []
    
    if not body:
        return conditionals
    
    for element in body:
        if isinstance(element, WDL.Tree.Conditional):
            conditional_data = {
                'expression': str(element.expr),
                'calls': extract_calls(element.body),
                'nested_scatters': extract_scatters(element.body),
                'nested_conditionals': extract_conditionals(element.body)
            }
            conditionals.append(conditional_data)
    
    return conditionals

def extract_inputs(inputs) -> list:
    """Extract input declarations."""
    input_list = []
    
    if not inputs:
        return input_list
    
    for inp in inputs:
        input_data = {
            'name': inp.name,
            'type': str(inp.type),
            'optional': '?' in str(inp.type),
            'default': str(inp.expr) if hasattr(inp, 'expr') and inp.expr else None
        }
        input_list.append(input_data)
    
    return input_list

def extract_outputs(outputs) -> list:
    """Extract output declarations."""
    output_list = []
    
    if not outputs:
        return output_list
    
    for out in outputs:
        output_data = {
            'name': out.name,
            'type': str(out.type),
            'expression': str(out.expr) if hasattr(out, 'expr') else None
        }
        output_list.append(output_data)
    
    return output_list

def extract_tasks(doc) -> list:
    """Extract task declarations."""
    tasks = []
    
    if not doc.tasks:
        return tasks
    
    for task in doc.tasks:
        task_data = {
            'name': task.name,
            'inputs': extract_inputs(task.inputs) if hasattr(task, 'inputs') and task.inputs else [],
            'outputs': extract_outputs(task.outputs) if hasattr(task, 'outputs') and task.outputs else [],
            'runtime': extract_runtime(task.runtime) if hasattr(task, 'runtime') and task.runtime else {}
        }
        tasks.append(task_data)
    
    return tasks

def extract_runtime(runtime) -> dict:
    """Extract runtime attributes."""
    runtime_dict = {}
    
    if not runtime:
        return runtime_dict
    
    for key, value in runtime.items():
        runtime_dict[key] = str(value)
    
    return runtime_dict

def resolve_imports_recursively(wdl_path: str, base_dir: str = None, visited: set = None, max_depth: int = 20):
    """
    Recursively resolve imports and build complete call graph.
    
    Args:
        wdl_path: Path to WDL file
        base_dir: Base directory for resolving imports
        visited: Set of visited files to avoid circular imports
        max_depth: Maximum recursion depth to prevent infinite loops
        
    Returns:
        Dict with complete call graph including imports
    """
    if visited is None:
        visited = set()
    
    if max_depth <= 0:
        return {'error': 'Maximum recursion depth reached', 'file': wdl_path}
    
    wdl_path_str = str(Path(wdl_path).resolve())
    
    if wdl_path_str in visited:
        return {'imports': [], 'workflows': [], 'tasks': [], 'skipped': True, 'reason': 'circular import'}
    
    visited = visited.copy()
    visited.add(wdl_path_str)
    
    # Parse main file
    result = parse_wdl_file(wdl_path, base_dir)
    
    if 'error' in result:
        return result
    
    # Recursively resolve imports
    resolved_imports = []
    for imp in result.get('imports', []):
        import_uri = imp['uri']
        
        # Determine where to look for imports
        # Imports are relative to the base_dir (original WDL file location or specified base)
        search_dirs = [result['base_dir']]
        
        resolved_path = None
        for search_dir in search_dirs:
            candidate = Path(search_dir) / import_uri
            if candidate.exists():
                resolved_path = str(candidate.resolve())
                break
        
        if resolved_path and resolved_path not in visited:
            imported_result = resolve_imports_recursively(
                resolved_path,
                str(Path(resolved_path).parent),
                visited.copy(),
                max_depth - 1
            )
            
            if 'error' not in imported_result:
                resolved_imports.append({
                    'namespace': imp['namespace'],
                    'uri': import_uri,
                    'resolved_file': resolved_path,
                    'workflows': imported_result.get('workflows', []),
                    'tasks': imported_result.get('tasks', [])
                })
    
    result['resolved_imports'] = resolved_imports
    
    return result

def main():
    """Main entry point."""
    if len(sys.argv) < 2:
        error_msg = {
            'error': 'Usage: python wdl_parser.py <wdl_file> [base_directory]',
            'usage': 'python wdl_parser.py <wdl_file> [base_directory]',
            'examples': [
                'python wdl_parser.py workflow.wdl',
                'python wdl_parser.py pipelines/Main.wdl /path/to/project/root'
            ]
        }
        print(json.dumps(error_msg))
        sys.exit(1)
    
    wdl_file = sys.argv[1]
    base_dir = sys.argv[2] if len(sys.argv) > 2 else None
    
    # Parse with recursive import resolution
    result = resolve_imports_recursively(wdl_file, base_dir)
    
    # Output as JSON
    print(json.dumps(result, indent=2))

if __name__ == '__main__':
    main()