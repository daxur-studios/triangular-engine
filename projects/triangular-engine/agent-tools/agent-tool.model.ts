/**
 * Tool shapes for `triangular-engine/agent-tools`.
 *
 * They follow the WebMCP draft (`registerTool` on `document.modelContext` or
 * `navigator.modelContext`) and return MCP content blocks, so a tool written for
 * a WebMCP runtime registers here unchanged.
 */

/** MCP hints a client uses to decide whether a tool call needs confirmation. */
export interface AgentToolAnnotations {
  /** The tool only reads state. */
  readOnlyHint?: boolean;
  /** The tool can delete or overwrite something the user cares about. */
  destructiveHint?: boolean;
  /** Calling the tool twice with the same input has the same effect as calling it once. */
  idempotentHint?: boolean;
  /** The tool reaches outside the page (network, storage shared with other pages). */
  openWorldHint?: boolean;
}

/** The calling client, when the WebMCP runtime provides one. */
export interface AgentToolClient {
  /** Asks the user to confirm before `action` runs; provided by some WebMCP runtimes. */
  requestUserInteraction?(action: () => Promise<unknown> | unknown): Promise<unknown>;
}

/** One MCP content block in a tool result. */
export type AgentToolContent =
  | { type: 'text'; text: string }
  | { type: 'image'; data: string; mimeType: string };

/** What a tool's `execute` resolves to: MCP content blocks plus optional structured JSON. */
export interface AgentToolResult {
  content: AgentToolContent[];
  /** Machine-readable copy of the result, for clients that read JSON instead of text. */
  structuredContent?: unknown;
  /** True when the call failed; `content` then explains why. */
  isError?: boolean;
}

/**
 * A tool an agent can call on the running page.
 *
 * `inputSchema` is a JSON Schema object describing `input`. Validate `input` inside
 * `execute`: clients may send anything.
 */
export interface AgentTool {
  /** Unique, snake_case name, for example `scene_inspect`. */
  name: string;
  /** One or two sentences an agent reads to decide when to call the tool. */
  description: string;
  /** JSON Schema for the input object. */
  inputSchema: Record<string, unknown>;
  annotations?: AgentToolAnnotations;
  execute(input: Record<string, unknown>, client?: AgentToolClient): Promise<AgentToolResult> | AgentToolResult;
}

/** The part of a WebMCP runtime the registry uses. */
export interface AgentModelContext {
  registerTool(tool: AgentTool, options?: { signal?: AbortSignal }): Promise<void> | void;
}

/** A registered tool as listed by {@link AgentToolRegistry.list}. */
export interface AgentToolSummary {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: AgentToolAnnotations;
}

/**
 * The handle placed on `window` (default name `__triangularAgentTools`) so a
 * browser-automation agent can call tools with plain JavaScript.
 */
export interface AgentToolsWindowHandle {
  /** Lists the registered tools. */
  list(): AgentToolSummary[];
  /** Calls a tool by name. Resolves to an error result for an unknown tool. */
  call(name: string, input?: Record<string, unknown>): Promise<AgentToolResult>;
}

/** Options for {@link provideAgentTools}. */
export interface AgentToolsOptions {
  /**
   * Forward tools to a WebMCP runtime when the page has one. Defaults to `true`.
   * Pass a runtime to use it instead of `document.modelContext` / `navigator.modelContext`.
   */
  modelContext?: boolean | AgentModelContext;
  /**
   * Put a {@link AgentToolsWindowHandle} on `window`. `true` uses the name
   * `__triangularAgentTools`; a string picks the name. Defaults to Angular dev mode
   * only, so production builds don't expose the tools to other page scripts.
   */
  exposeOnWindow?: boolean | string;
}
