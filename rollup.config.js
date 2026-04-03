import resolve from '@rollup/plugin-node-resolve';
import commonjs from '@rollup/plugin-commonjs';
import typescript from '@rollup/plugin-typescript';

export default [
  {
    input: 'src/index.ts',
    output: [
      {
        file: 'dist/cromwell-visualizer.umd.js',
        format: 'umd',
        name: 'CromwellWorkflowVisualizer',
        sourcemap: true,
        globals: {
          'd3': 'd3',
          'child_process': 'child_process',
          'util': 'util',
          'path': 'path'
        }
      },
      {
        file: 'dist/cromwell-visualizer.esm.js',
        format: 'esm',
        sourcemap: true
      }
    ],
    plugins: [
      resolve(),
      commonjs(),
      typescript({
        tsconfig: './tsconfig.json'
      })
    ],
    external: ['d3', 'child_process', 'util', 'path'],
    onwarn(warning, warn) {
      // WdlParser intentionally uses Node.js built-ins (child_process, etc.) for server-side
      // Python invocation; they are marked external and won't be bundled.
      if (warning.code === 'MISSING_NODE_BUILTINS') return;
      warn(warning);
    }
  }
];