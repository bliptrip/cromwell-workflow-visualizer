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
          'd3': 'd3'
        }
      },
      {
        file: 'dist/cromwell-visualizer.esm.js',
        format: 'esm',
        sourcemap: true
      }
    ],
    plugins: [
      resolve({
        browser: true
      }),
      commonjs(),
      typescript({
        tsconfig: './tsconfig.json'
      })
    ],
    external: ['d3']
  }
];