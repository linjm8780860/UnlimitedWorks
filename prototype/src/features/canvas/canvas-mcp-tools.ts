export type CanvasMcpToolDefinition = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

export type CanvasMcpCommand = {
  id: string;
  toolName: string;
  arguments: Record<string, unknown>;
};

export const CANVAS_MCP_TOOL_DEFINITIONS: CanvasMcpToolDefinition[] = [
  {
    name: 'canvas_summary',
    description:
      'Return the active canvas document, selected node IDs, connections, and node metadata.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'canvas_create_text_node',
    description:
      'Create a text node on the active canvas and optionally connect it to the selected node.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        content: { type: 'string' },
        prompt: { type: 'string' },
        x: { type: 'number' },
        y: { type: 'number' },
      },
      required: ['content'],
      additionalProperties: false,
    },
  },
  {
    name: 'canvas_update_node',
    description:
      'Update a canvas node title, prompt, content, model, position, or dimensions.',
    inputSchema: {
      type: 'object',
      properties: {
        nodeId: { type: 'string' },
        title: { type: 'string' },
        prompt: { type: 'string' },
        content: { type: 'string' },
        model: { type: 'string' },
        x: { type: 'number' },
        y: { type: 'number' },
        width: { type: 'number' },
        height: { type: 'number' },
      },
      required: ['nodeId'],
      additionalProperties: false,
    },
  },
  {
    name: 'canvas_connect_nodes',
    description: 'Create a directed connection between two canvas nodes.',
    inputSchema: {
      type: 'object',
      properties: {
        fromNodeId: { type: 'string' },
        toNodeId: { type: 'string' },
      },
      required: ['fromNodeId', 'toNodeId'],
      additionalProperties: false,
    },
  },
  {
    name: 'canvas_delete_nodes',
    description: 'Delete canvas nodes and all attached connections.',
    inputSchema: {
      type: 'object',
      properties: {
        nodeIds: { type: 'array', items: { type: 'string' } },
      },
      required: ['nodeIds'],
      additionalProperties: false,
    },
  },
  {
    name: 'canvas_select_nodes',
    description: 'Select one or more canvas nodes.',
    inputSchema: {
      type: 'object',
      properties: {
        nodeIds: { type: 'array', items: { type: 'string' } },
      },
      required: ['nodeIds'],
      additionalProperties: false,
    },
  },
  {
    name: 'canvas_run_node',
    description: 'Run a canvas node using its configured model and prompt.',
    inputSchema: {
      type: 'object',
      properties: {
        nodeId: { type: 'string' },
      },
      required: ['nodeId'],
      additionalProperties: false,
    },
  },
];

export const CANVAS_MCP_TO_AGENT_TOOL: Record<string, string> = {
  canvas_create_text_node: 'create_text_node',
  canvas_update_node: 'update_node',
  canvas_connect_nodes: 'connect_nodes',
  canvas_delete_nodes: 'delete_nodes',
  canvas_select_nodes: 'select_nodes',
  canvas_run_node: 'run_node',
};
