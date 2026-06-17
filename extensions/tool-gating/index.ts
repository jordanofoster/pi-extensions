import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

// Port of agent.py's _allowed_tools gate. When LITTLE_CODER_ALLOWED_TOOLS
// is set (comma-separated), any tool_call not in the list is blocked with
// a structured error. The benchmark harness sets this via the RPC env.
// skill-inject also reads the list to filter skills to the allowed subset.

export default function (pi: ExtensionAPI) {
  
  pi.registerFlag("force-tool-use", {
    description: "Force the agent to use at least one active tool per turn, or none if none are active.",
    type: "boolean",
    default: false
  });

  pi.registerCommand("force-tool-use", {
    description: "Force the agent to use at least one active tool per turn, or none if none are active (togglable)",
    handler: async (args, ctx) => {
      forceToolUse = !forceToolUse;
      ctx.ui.notify(`Force tool use: ${forceToolUse ? "enabled" : "disabled"}`);
    }
  });

  let forceToolUse: boolean;

  pi.on("session_start", async(event, ctx) => {
    forceToolUse = pi.getFlag("force-tool-use");
  });

  pi.on("before_provider_request", (event, ctx) => {
    if (!forceToolUse) return;  

    const activeTools = pi.getActiveTools();

    if (ctx.model.api.startsWith("openai")) {
      event.tool_choice = activeTools ? "required" : "none";
    }

    if (ctx.model.api === "anthropic-messages") {
      event.tool_choice = { type: activeTools ? "any" : "none" }; 
    }

    if (ctx.model.api === "google-generative-ai") {
      tool_config.function_calling_config.mode = activeTools ? "ANY" : "NONE";
    }

    return;
  });
}
