import { handleMcp } from "@/server/mcp/transport";

// Node.js is the App Router default. Stateless Streamable HTTP has no
// separate GET event channel or DELETE session endpoint.
export const POST = handleMcp;
export const GET = handleMcp;
export const DELETE = handleMcp;
export const OPTIONS = handleMcp;
export const PATCH = handleMcp;
export const PUT = handleMcp;
export const HEAD = handleMcp;
