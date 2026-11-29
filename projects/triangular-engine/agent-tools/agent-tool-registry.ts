import {
  EnvironmentProviders,
  Injectable,
  InjectionToken,
  OnDestroy,
  inject,
  isDevMode,
  makeEnvironmentProviders,
} from '@angular/core';
import type {
  AgentModelContext,
  AgentTool,
  AgentToolClient,
  AgentToolResult,
  AgentToolSummary,
  AgentToolsOptions,
  AgentToolsWindowHandle,
} from './agent-tool.model';

/** Default `window` property for {@link AgentToolsWindowHandle}. */
export const AGENT_TOOLS_WINDOW_KEY = '__triangularAgentTools';

/** Options read by {@link AgentToolRegistry}; set them with {@link provideAgentTools}. */
export const AGENT_TOOLS_OPTIONS = new InjectionToken<AgentToolsOptions>('AGENT_TOOLS_OPTIONS', {
  providedIn: 'root',
  factory: () => ({}),
});

/**
 * Configures the page's agent tool registry.
 *
 * Optional: without it the registry still forwards to a WebMCP runtime and exposes the
 * `window` handle in dev mode.
 *
 * @example
 * bootstrapApplication(App, { providers: [provideAgentTools({ exposeOnWindow: true })] });
 */
export function provideAgentTools(options: AgentToolsOptions = {}): EnvironmentProviders {
  return makeEnvironmentProviders([{ provide: AGENT_TOOLS_OPTIONS, useValue: options }]);
}

interface RegisteredTool {
  tool: AgentTool;
  abort: AbortController;
}

/**
 * One registry of agent tools per page.
 *
 * The engine registers its tools here through `injectEngineAgentTools()`, and a game
 * registers its own domain tools with {@link register}. Each tool is forwarded to the
 * page's WebMCP runtime when there is one, and can be called in-page through
 * {@link call} or the `window` handle.
 */
@Injectable({ providedIn: 'root' })
export class AgentToolRegistry implements OnDestroy {
  readonly #options = inject(AGENT_TOOLS_OPTIONS);
  readonly #tools = new Map<string, RegisteredTool>();
  readonly #modelContext = resolveModelContext(this.#options.modelContext);
  readonly #windowKey = resolveWindowKey(this.#options.exposeOnWindow);

  constructor() {
    if (this.#windowKey) {
      const handle: AgentToolsWindowHandle = {
        list: () => this.list(),
        call: (name, input) => this.call(name, input),
      };
      (globalThis as Record<string, unknown>)[this.#windowKey] = handle;
    }
  }

  /** True when tools are forwarded to a WebMCP runtime. */
  get hasModelContext(): boolean {
    return this.#modelContext !== null;
  }

  /**
   * Registers a tool and returns a function that removes it.
   *
   * @throws Error when a tool with the same name is already registered.
   */
  register(tool: AgentTool): () => void {
    if (this.#tools.has(tool.name)) {
      throw new Error(`[agent-tools] A tool named "${tool.name}" is already registered.`);
    }
    // Guard both transports. A WebMCP runtime calls `execute` itself, so the wrapper
    // must live on the registered tool, not only in `call()`.
    const guarded: AgentTool = {
      ...tool,
      execute: (input, client) => runTool(tool, input, client),
    };
    const entry: RegisteredTool = { tool: guarded, abort: new AbortController() };
    this.#tools.set(tool.name, entry);

    if (this.#modelContext) {
      try {
        void Promise.resolve(this.#modelContext.registerTool(guarded, { signal: entry.abort.signal })).catch((error) =>
          reportForwardError(tool.name, error),
        );
      } catch (error) {
        reportForwardError(tool.name, error);
      }
    }

    return () => this.#unregister(entry);
  }

  /** True when a tool with this name is registered. */
  has(name: string): boolean {
    return this.#tools.has(name);
  }

  /** Lists registered tools in registration order. */
  list(): AgentToolSummary[] {
    return [...this.#tools.values()].map(({ tool }) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema,
      ...(tool.annotations ? { annotations: tool.annotations } : {}),
    }));
  }

  /**
   * Calls a tool in-page. An unknown tool or a tool that throws resolves to a result with
   * `isError: true` instead of rejecting, so callers always get readable text back.
   */
  async call(name: string, input: Record<string, unknown> = {}): Promise<AgentToolResult> {
    const entry = this.#tools.get(name);
    if (!entry) {
      const known = [...this.#tools.keys()].join(', ') || 'none';
      return errorResult(`Unknown tool "${name}". Registered tools: ${known}.`);
    }
    return runTool(entry.tool, input);
  }

  ngOnDestroy(): void {
    for (const entry of [...this.#tools.values()]) this.#unregister(entry);
    if (this.#windowKey) delete (globalThis as Record<string, unknown>)[this.#windowKey];
  }

  #unregister(entry: RegisteredTool): void {
    if (this.#tools.get(entry.tool.name) !== entry) return;
    this.#tools.delete(entry.tool.name);
    entry.abort.abort();
  }
}

/** Builds an `isError` result with one text block. */
export function errorResult(message: string): AgentToolResult {
  return { content: [{ type: 'text', text: message }], isError: true };
}

/** Runs a tool and turns a thrown error into an `isError` result, for either transport. */
async function runTool(
  tool: AgentTool,
  input: Record<string, unknown> | undefined,
  client?: AgentToolClient,
): Promise<AgentToolResult> {
  try {
    return await tool.execute(input ?? {}, client);
  } catch (error) {
    return errorResult(`Tool "${tool.name}" failed: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function resolveModelContext(option: AgentToolsOptions['modelContext']): AgentModelContext | null {
  if (option === false) return null;
  if (option && option !== true) return option;
  const scope = globalThis as {
    document?: { modelContext?: AgentModelContext };
    navigator?: { modelContext?: AgentModelContext };
  };
  return scope.document?.modelContext ?? scope.navigator?.modelContext ?? null;
}

function resolveWindowKey(option: AgentToolsOptions['exposeOnWindow']): string | null {
  const expose = option ?? isDevMode();
  if (!expose) return null;
  return typeof expose === 'string' ? expose : AGENT_TOOLS_WINDOW_KEY;
}

function reportForwardError(name: string, error: unknown): void {
  console.error(
    `[agent-tools] WebMCP runtime refused "${name}":`,
    error instanceof Error ? error.message : error,
  );
}
