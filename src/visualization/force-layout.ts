// Force-Directed Graph Layout using D3.js

import * as d3 from 'd3';
import { D3Node, D3Edge, SimulationConfig, ForceLayoutParams } from '../types/visualization';
import { RenderGraph } from '../types/graph';
import { ILayout } from './layout';

export class ForceLayout implements ILayout {
  private simulation: d3.Simulation<D3Node, D3Edge> | null = null;
  private nodes: D3Node[] = [];
  private edges: D3Edge[] = [];
  private config: SimulationConfig;
  
  constructor(config?: Partial<SimulationConfig>) {
    this.config = {
      linkDistance: config?.linkDistance ?? 100,
      chargeStrength: config?.chargeStrength ?? -300,
      centerStrength: config?.centerStrength ?? 0.1,
      collideRadius: config?.collideRadius ?? 50,
      alphaDecay: config?.alphaDecay ?? 0.02,
      velocityDecay: config?.velocityDecay ?? 0.4,
      ...config
    };
  }
  
  /**
   * Initialize the force simulation with graph data
   */
  async initialize(
    graph: RenderGraph,
    params?: Partial<ForceLayoutParams>,
    existingPositions?: Map<string, { x: number; y: number }>
  ): Promise<void> {
    // Convert graph nodes to D3 nodes, restoring positions for nodes that already exist
    this.nodes = graph.nodes.map((node: any) => {
      const pos = existingPositions?.get(node.id);
      return {
        ...node,
        index: undefined,
        x: pos?.x,
        y: pos?.y,
        vx: 0,
        vy: 0,
        fx: undefined,
        fy: undefined
      };
    });
    
    // Convert graph edges to D3 edges
    this.edges = graph.edges.map((edge: any) => ({
      source: edge.source,
      target: edge.target,
      index: undefined
    }));
    
    // Create node lookup map
    const nodeMap = new Map<string, D3Node>();
    this.nodes.forEach((node, i) => {
      node.index = i;
      nodeMap.set(node.id, node);
    });
    
    // Convert edge source/target to node references
    this.edges.forEach(edge => {
      edge.source = nodeMap.get(typeof edge.source === 'string' ? edge.source : (edge.source as D3Node).id) ?? edge.source;
      edge.target = nodeMap.get(typeof edge.target === 'string' ? edge.target : (edge.target as D3Node).id) ?? edge.target;
    });
    
    // Create simulation
    this.simulation = d3.forceSimulation<D3Node, D3Edge>(this.nodes)
      .force('link', d3.forceLink<D3Node, D3Edge>(this.edges)
        .id(d => d.id)
        .distance(d => {
          const source = d.source as D3Node;
          const target = d.target as D3Node;
          // Increase distance for deeper nodes
          const depthDiff = Math.abs((source.depth ?? 0) - (target.depth ?? 0));
          return this.config.linkDistance * (1 + depthDiff * 0.2);
        }))
      .force('charge', d3.forceManyBody<D3Node>()
        .strength(this.config.chargeStrength))
      .force('center', d3.forceCenter<D3Node>(
        params?.width ? params.width / 2 : 400,
        params?.height ? params.height / 2 : 300
      ).strength(this.config.centerStrength))
      .force('collision', d3.forceCollide<D3Node>()
        .radius(d => {
          const radius = params?.nodeRadius?.[d.type] ?? 20;
          return radius + 10;
        }))
      .alphaDecay(this.config.alphaDecay)
      .velocityDecay(this.config.velocityDecay);
  }
  
  /**
   * Start the simulation
   */
  start(): void {
    if (this.simulation) {
      this.simulation.alpha(1).restart();
    }
  }

  /**
   * Restart with a specific alpha (use low value like 0.1 to gently settle new nodes
   * without disturbing existing ones)
   */
  startWith(alpha: number): void {
    if (this.simulation) {
      this.simulation.alpha(alpha).restart();
    }
  }
  
  /**
   * Stop the simulation
   */
  stop(): void {
    if (this.simulation) {
      this.simulation.stop();
    }
  }
  
  /**
   * Tick the simulation manually
   */
  tick(): void {
    if (this.simulation) {
      this.simulation.tick();
    }
  }
  
  /**
   * Set fixed position for a node
   */
  fixNode(nodeId: string, x?: number, y?: number): void {
    const node = this.nodes.find(n => n.id === nodeId);
    if (node) {
      node.fx = x ?? node.x;
      node.fy = y ?? node.y;
    }
  }
  
  /**
   * Release fixed position for a node
   */
  releaseNode(nodeId: string): void {
    const node = this.nodes.find(n => n.id === nodeId);
    if (node) {
      node.fx = null;
      node.fy = null;
    }
  }
  
  /**
   * Get current node positions
   */
  getNodePositions(): Map<string, { x: number; y: number }> {
    const positions = new Map<string, { x: number; y: number }>();
    this.nodes.forEach(node => {
      if (node.x !== undefined && node.y !== undefined) {
        positions.set(node.id, { x: node.x, y: node.y });
      }
    });
    return positions;
  }
  
  /**
   * Get nodes array
   */
  getNodes(): D3Node[] {
    return this.nodes;
  }
  
  /**
   * Get edges array
   */
  getEdges(): D3Edge[] {
    return this.edges;
  }
  
  /**
   * Update simulation forces
   */
  updateForces(config: Partial<SimulationConfig>): void {
    this.config = { ...this.config, ...config };
    
    if (this.simulation) {
      this.simulation
        .force('link', d3.forceLink<D3Node, D3Edge>(this.edges)
          .id(d => d.id)
          .distance(this.config.linkDistance))
        .force('charge', d3.forceManyBody<D3Node>()
          .strength(this.config.chargeStrength))
        .force('collision', d3.forceCollide<D3Node>()
          .radius(this.config.collideRadius));
      
      this.simulation.alpha(0.3).restart();
    }
  }
  
  /**
   * Register tick callback
   */
  onTick(callback: () => void): void {
    if (this.simulation) {
      this.simulation.on('tick', callback);
    }
  }
  
  /**
   * Register end callback
   */
  onEnd(callback: () => void): void {
    if (this.simulation) {
      this.simulation.on('end', callback);
    }
  }
  
  /**
   * Drag behavior for nodes
   */
  createDragBehavior(): any {
    const simulation = this.simulation;
    
    const dragstarted = (event: d3.D3DragEvent<SVGGElement, D3Node, D3Node>) => {
      if (!event.active && simulation) {
        simulation.alphaTarget(0.3).restart();
      }
      event.subject.fx = event.subject.x;
      event.subject.fy = event.subject.y;
    };
    
    const dragged = (event: d3.D3DragEvent<SVGGElement, D3Node, D3Node>) => {
      event.subject.fx = event.x;
      event.subject.fy = event.y;
    };
    
    const dragended = (event: d3.D3DragEvent<SVGGElement, D3Node, D3Node>) => {
      if (!event.active && simulation) {
        simulation.alphaTarget(0);
      }
      event.subject.fx = null;
      event.subject.fy = null;
    };
    
    return d3.drag<SVGGElement, D3Node>()
      .on('start', dragstarted)
      .on('drag', dragged)
      .on('end', dragended);
  }
}