// Main Visualization Component

import * as d3 from 'd3';
import { GraphNode, RenderGraph } from '../types/graph';
import { D3Node, VisualizationOptions as VisOpts } from '../types/visualization';
import { ILayout } from './layout';
import { ForceLayout } from './force-layout';
import { ELKLayout } from './elk-layout';
import { NodeRenderer } from './node-renderer';
import { EdgeRenderer } from './edge-renderer';

interface InternalOptions {
  container: HTMLElement;
  cromwellUrl: string;
  workflowId: string;
  wdlFile?: string;
  wdlBaseUrl?: string;
  showUnexecuted: boolean;
  collapsedScatter: boolean;
  pollInterval: number;
  autoPoll: boolean;
  layout: 'force' | 'elk';
  nodeStateStyles: VisOpts['nodeStateStyles'];
  onNodeClick?: (node: GraphNode) => void;
  onNodeHover?: (node: GraphNode | null) => void;
  onStateChange?: (state: Record<string, unknown>) => void;
  onError?: (error: Error) => void;
}

export class Visualization {
  private container: HTMLElement;
  private svg: d3.Selection<SVGSVGElement, unknown, null, undefined>;
  private mainGroup: d3.Selection<SVGGElement, unknown, null, undefined>;
  private edgesGroup: d3.Selection<SVGGElement, unknown, null, undefined>;
  private nodesGroup: d3.Selection<SVGGElement, unknown, null, undefined>;
  
  private layout: ILayout;
  private nodeRenderer: NodeRenderer;
  private edgeRenderer: EdgeRenderer;
  
  private zoom: d3.ZoomBehavior<SVGSVGElement, unknown>;
  private options: InternalOptions;
  
  private currentGraph: RenderGraph | null = null;
  
  constructor(options: VisOpts) {
    this.container = options.container;
    
    // Merge options with defaults
    this.options = {
      container: options.container,
      cromwellUrl: options.cromwellUrl ?? 'http://localhost:8000',
      workflowId: options.workflowId ?? '',
      wdlFile: options.wdlFile,
      wdlBaseUrl: options.wdlBaseUrl,
      showUnexecuted: options.showUnexecuted ?? false,
      collapsedScatter: options.collapsedScatter ?? true,
      pollInterval: options.pollInterval ?? 5000,
      autoPoll: options.autoPoll ?? true,
      layout: options.layout ?? 'force',
      nodeStateStyles: options.nodeStateStyles,
      onNodeClick: options.onNodeClick,
      onNodeHover: options.onNodeHover,
      onStateChange: options.onStateChange,
      onError: options.onError
    };
    
    // Initialize SVG
    this.svg = d3.select(this.container)
      .append('svg')
      .attr('width', '100%')
      .attr('height', '100%')
      .style('background', '#f8f9fa');
    
    // Create defs for markers
    const defs = this.svg.append('defs');
    EdgeRenderer.createArrowMarker(defs);
    
    // Create main group for zoom/pan
    this.mainGroup = this.svg.append('g')
      .attr('class', 'main-group');
    
    // Create layer groups (edges below nodes)
    this.edgesGroup = this.mainGroup.append('g')
      .attr('class', 'edges-layer');
    this.nodesGroup = this.mainGroup.append('g')
      .attr('class', 'nodes-layer');
    
    // Initialize layout engine based on option
    this.layout = this.options.layout === 'elk' ? new ELKLayout() : new ForceLayout();
    
    // Initialize renderers
    this.nodeRenderer = new NodeRenderer(
      this.nodesGroup.node()!,
      this.options.nodeStateStyles
    );
    this.edgeRenderer = new EdgeRenderer(this.edgesGroup.node()!);
    
    // Set up event handlers
    if (this.options.onNodeClick) {
      this.nodeRenderer.onClick(this.options.onNodeClick);
    }
    if (this.options.onNodeHover) {
      this.nodeRenderer.onHover(this.options.onNodeHover);
    }
    
    // Set up zoom behavior
    this.zoom = d3.zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.1, 4])
      .on('zoom', (event) => {
        this.mainGroup.attr('transform', event.transform);
      });
    
    this.svg.call(this.zoom);
    
    // Prevent zoom on double-click
    this.svg.on('dblclick.zoom', null);
  }
  
  /**
   * Render a graph
   */
  async render(graph: RenderGraph, existingPositions?: Map<string, { x: number; y: number }>): Promise<void> {
    this.currentGraph = graph;

    // Filter nodes if needed
    let nodes = [...graph.nodes];
    if (!this.options.showUnexecuted) {
      nodes = nodes.filter(n => n.state !== 'Unknown');
    }

    // Drop edges whose endpoints were filtered out
    const nodeIds = new Set(nodes.map(n => n.id));
    const edges = graph.edges.filter(e => {
      const src = typeof e.source === 'string' ? e.source : (e.source as any).id;
      const tgt = typeof e.target === 'string' ? e.target : (e.target as any).id;
      return nodeIds.has(src) && nodeIds.has(tgt);
    });

    const params: Record<string, unknown> = {
      width: this.container.clientWidth,
      height: this.container.clientHeight,
      nodeRadius: {
        workflow: 30,
        subworkflow: 25,
        task: 20,
        'scatter-group': 25
      }
    };

    // Await layout computation (ELK is async; ForceLayout resolves immediately)
    await this.layout.initialize(
      { ...graph, nodes: nodes as D3Node[], edges: edges as any },
      params,
      existingPositions
    );

    // Set up tick callback (called on every force tick, or once for ELK)
    this.layout.onTick(() => {
      const d3Nodes = this.layout.getNodes();
      const d3Edges = this.layout.getEdges();
      this.edgeRenderer.updatePositions(d3Edges);
      this.nodeRenderer.updatePositions(d3Nodes);
    });

    // Initial render
    const dragBehavior = this.layout.createDragBehavior();
    this.nodeRenderer.render(this.layout.getNodes(), dragBehavior ?? undefined);
    this.edgeRenderer.render(this.layout.getEdges());

    // ForceLayout needs an explicit start; ELKLayout fires onTick during initialize()
    if (this.layout instanceof ForceLayout) {
      if (existingPositions && existingPositions.size > 0) {
        this.layout.startWith(0.1);
      } else {
        this.layout.start();
      }
    }
  }

  /**
   * Update graph with new data, preserving current node positions
   */
  async update(graph: RenderGraph): Promise<void> {
    this.currentGraph = graph;
    const positions = this.layout.getNodePositions();
    this.layout.stop();
    await this.render(graph, positions);
  }
  
  /**
   * Filter nodes by state
   */
  filterByStates(states: string[]): void {
    if (!this.currentGraph) return;

    const filteredNodes = this.currentGraph.nodes.filter(n =>
      states.includes(n.state) || (n.scatter && states.includes('Running'))
    );

    // Re-render with filtered nodes
    this.render({
      ...this.currentGraph,
      nodes: filteredNodes as D3Node[],
      edges: this.currentGraph.edges.filter(e => {
        const sourceId = typeof e.source === 'string' ? e.source : (e.source as any).id;
        const targetId = typeof e.target === 'string' ? e.target : (e.target as any).id;
        return filteredNodes.some(n => n.id === sourceId || n.id === targetId);
      }) as any
    }).catch(console.error);
  }
  
  /**
   * Clear filters and show all nodes
   */
  clearFilters(): void {
    if (this.currentGraph) {
      this.render(this.currentGraph).catch(console.error);
    }
  }
  
  /**
   * Focus on a specific node
   */
  focusNode(nodeId: string): void {
    const nodes = this.layout.getNodes();
    const node = nodes.find(n => n.id === nodeId);
    
    if (node && node.x !== undefined && node.y !== undefined) {
      const width = this.container.clientWidth;
      const height = this.container.clientHeight;
      const scale = 1.5;
      
      this.svg.transition()
        .duration(750)
        .call(
          this.zoom.transform as any,
          d3.zoomIdentity
            .translate(width / 2, height / 2)
            .scale(scale)
            .translate(-node.x, -node.y)
        );
    }
  }
  
  /**
   * Reset zoom to fit all nodes
   */
  resetZoom(): void {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    
    this.svg.transition()
      .duration(750)
      .call(
        this.zoom.transform as any,
        d3.zoomIdentity
          .translate(width / 2, height / 2)
          .scale(1)
      );
    
    if (this.layout instanceof ForceLayout) {
      this.layout.start();
    }
  }

  /**
   * Expand a scatter group
   */
  expandScatter(nodeId: string): void {
    const nodes = this.layout.getNodes();
    const node = nodes.find(n => n.id === nodeId);

    if (node && node.scatter) {
      node.scatter.expanded = true;
      this.nodeRenderer.render(nodes, this.layout.createDragBehavior() ?? undefined);
    }
  }

  /**
   * Collapse a scatter group
   */
  collapseScatter(nodeId: string): void {
    const nodes = this.layout.getNodes();
    const node = nodes.find(n => n.id === nodeId);

    if (node && node.scatter) {
      node.scatter.expanded = false;
      this.nodeRenderer.render(nodes, this.layout.createDragBehavior() ?? undefined);
    }
  }
  
  /**
   * Get node by ID
   */
  getNode(nodeId: string): GraphNode | undefined {
    if (!this.currentGraph) return undefined;
    return this.currentGraph.nodes.find(n => n.id === nodeId);
  }
  
  /**
   * Get all nodes
   */
  getNodes(): GraphNode[] {
    return this.currentGraph?.nodes ?? [];
  }
  
  /**
   * Export as PNG
   */
  exportPng(): Promise<Blob> {
    return new Promise((resolve, reject) => {
      const svgNode = this.svg.node();
      if (!svgNode) {
        reject(new Error('SVG not initialized'));
        return;
      }
      
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Could not get canvas context'));
        return;
      }
      
      const svgData = new XMLSerializer().serializeToString(svgNode);
      const img = new Image();
      
      img.onload = () => {
        canvas.width = img.width;
        canvas.height = img.height;
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Failed to create blob'));
        }, 'image/png');
      };
      
      img.onerror = () => reject(new Error('Failed to load image'));
      img.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svgData)));
    });
  }
  
  /**
   * Resize visualization
   */
  resize(): void {
    if (this.currentGraph) {
      this.layout.stop();
      this.render(this.currentGraph).catch(console.error);
    }
  }

  /**
   * Destroy visualization
   */
  destroy(): void {
    this.layout.stop();
    this.svg.remove();
  }
}