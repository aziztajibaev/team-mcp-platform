export const SERVER_SIDEBAR_REFRESH = "mcp-server-workspace-refresh";
export const SERVER_NEW_DOC_EVENT = "mcp-server-new-doc";

export function refreshServerWorkspaceSidebar(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(SERVER_SIDEBAR_REFRESH));
  }
}

export function dispatchNewDocRequest(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(SERVER_NEW_DOC_EVENT));
  }
}
