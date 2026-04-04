// D3 Visualization Types

import { GraphNode } from './graph';

// D3 node wrapper
export interface D3Node extends GraphNode {
  index?: number;
  x?: number;
  y?: number;
  vx?: number;
  vy?: number;
  fx?: number | null;
  fy?: number | null;
}

// D3 edge wrapper
export interface D3Edge {
  source: string | D3Node;
  target: string | D3Node;
  index?: number;
}

// SVG Dimensions
export interface SvgDimensions {
  width: number;
  height: number;
  margin: {
    top: number;
    right: number;
    bottom: number;
    left: number;
  };
}

// Zoom State
export interface ZoomState {
  scale: number;
  x: number;
  y: number;
}

// Node Style Configuration
export interface StyleConfig {
  color: string;
  scale?: number;
  depth?: number;
  opacity?: number;
  pulse?: boolean;
  glow?: string;
  outline?: boolean;
  dashArray?: string;
}

// State Style Map
export interface StateStyleMap {
  [state: string]: StyleConfig;
}

// Tooltip Data
export interface TooltipData {
  id: string;
  name: string;
  type: string;
  state: string;
  start?: string;
  end?: string;
  duration?: string;
  returnCode?: number;
  failures?: string[];
}

// Legend Item
export interface LegendItem {
  state: string;
  color: string;
  label: string;
  description: string;
}

// Filter State
export interface FilterState {
  states: string[];
  searchTerm: string;
  showUnexecuted: boolean;
}

// Visualization Options
export interface VisualizationOptions {
  container: HTMLElement;
  cromwellUrl: string;
  workflowId: string;
  wdlFile?: string;
  wdlBaseUrl?: string;
  showUnexecuted?: boolean;
  collapsedScatter?: boolean;
  pollInterval?: number;
  autoPoll?: boolean;
  nodeStateStyles?: StateStyleMap;
  layout?: 'force' | 'elk';
  onNodeClick?: (node: GraphNode) => void;
  onNodeHover?: (node: GraphNode | null) => void;
  onStateChange?: (state: Record<string, unknown>) => void;
  onError?: (error: Error) => void;
}

// D3 Simulation Configuration
export interface SimulationConfig {
  linkDistance: number;
  chargeStrength: number;
  centerStrength: number;
  collideRadius: number;
  alphaDecay: number;
  velocityDecay: number;
}

// Force Layout Parameters
export interface ForceLayoutParams {
  width: number;
  height: number;
  simulation: SimulationConfig;
  nodeRadius: {
    workflow: number;
    subworkflow: number;
    task: number;
    'scatter-group': number;
  };
}