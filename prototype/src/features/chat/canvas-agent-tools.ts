import type { ChatToolDefinition } from '@/lib/api';

export const CANVAS_AGENT_TOOLS: ChatToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'create_text_node',
      description: 'Create a text node on the current canvas and return its id.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          content: { type: 'string' },
          prompt: { type: 'string' },
          x: { type: 'number' },
          y: { type: 'number' },
        },
        required: ['content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_group',
      description:
        'Create a visual node group around existing canvas nodes and return its id.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          nodeIds: { type: 'array', items: { type: 'string' } },
          colorHex: { type: 'string' },
        },
        required: ['nodeIds'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_group',
      description: 'Delete a node group without deleting its member nodes.',
      parameters: {
        type: 'object',
        properties: { groupId: { type: 'string' } },
        required: ['groupId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_comment_box',
      description:
        'Create a comment box wrapping existing canvas nodes and return its id.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          text: { type: 'string' },
          nodeIds: { type: 'array', items: { type: 'string' } },
        },
        required: ['nodeIds'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_comment_box',
      description:
        'Delete a canvas comment box without deleting its member nodes.',
      parameters: {
        type: 'object',
        properties: { commentId: { type: 'string' } },
        required: ['commentId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_node',
      description:
        'Update a canvas node title, prompt, content, model, position or dimensions.',
      parameters: {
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
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'connect_nodes',
      description: 'Create a directed connection between two canvas nodes.',
      parameters: {
        type: 'object',
        properties: {
          fromNodeId: { type: 'string' },
          toNodeId: { type: 'string' },
        },
        required: ['fromNodeId', 'toNodeId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_nodes',
      description: 'Delete canvas nodes and all attached connections.',
      parameters: {
        type: 'object',
        properties: {
          nodeIds: { type: 'array', items: { type: 'string' } },
        },
        required: ['nodeIds'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'select_nodes',
      description: 'Select one or more canvas nodes.',
      parameters: {
        type: 'object',
        properties: {
          nodeIds: { type: 'array', items: { type: 'string' } },
        },
        required: ['nodeIds'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_node',
      description: 'Run a canvas node using its configured model and prompt.',
      parameters: {
        type: 'object',
        properties: { nodeId: { type: 'string' } },
        required: ['nodeId'],
      },
    },
  },
];
