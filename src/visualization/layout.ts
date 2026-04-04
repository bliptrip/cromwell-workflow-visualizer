// ILayout — contract for all graph layout engines

import { RenderGraph } from '../types/graph';
import { D3Node, D3Edge } from '../types/visualization';

export interface ILayout {
  /**
   * Initialize the layout with graph data.
   * May be async (ELK computes positions asynchronously).
   */
  initialize(
    graph: RenderGraph,
    params?: Record<string, unknown>,
    existingPositions?: Map<string, { x: number; y: number }>
  ): Promise<void>;

  /**
   * Register a callback invoked when node/edge positions change.
   * ForceLayout calls this on every simulation tick.
   * ELKLayout calls this once after initialize() resolves.
   */
  onTick(callback: () => void): void;

  /** Return the current positioned node array. */
  getNodes(): D3Node[];

  /** Return the current positioned edge array. */
  getEdges(): D3Edge[];

  /** Return current node positions for preservation across re-renders. */
  getNodePositions(): Map<string, { x: number; y: number }>;

  /** Stop any ongoing simulation. No-op for static layouts. */
  stop(): void;

  /**
   * Create a D3 drag behavior for interactive node movement.
   * Returns null for layouts that don't support drag.
   */
  createDragBehavior(): any | null;
}
