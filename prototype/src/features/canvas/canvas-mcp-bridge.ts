import type { CanvasMcpCommand } from './canvas-mcp-tools';

export type CanvasMcpExecutor = (
  command: CanvasMcpCommand,
) => Promise<unknown>;

let activeExecutor: CanvasMcpExecutor | null = null;

export function registerCanvasMcpExecutor(executor: CanvasMcpExecutor) {
  activeExecutor = executor;
  return () => {
    if (activeExecutor === executor) activeExecutor = null;
  };
}

export function hasCanvasMcpExecutor() {
  return activeExecutor !== null;
}

export async function executeCanvasMcpCommand(command: CanvasMcpCommand) {
  if (!activeExecutor) {
    throw new Error('画布当前未打开，无法执行远程工具。');
  }
  return activeExecutor(command);
}
