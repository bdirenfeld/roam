// Roam's admin connector (29 Dec 2026): the same server as /api/mcp, at its own address, with the owner's
// admin_ tools and nothing else. The route itself tells the two apart by its address (connectorOf).
export const maxDuration = 60;
export { GET, OPTIONS, POST } from "../route";
