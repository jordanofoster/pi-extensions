import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { harnessIntervention } from "../_shared/intervention.ts";


export default function (pi: ExtensionAPI) {
  
  pi.registerFlag("thinking-budget", {
    description: "Define a per-turn reasoning token budget for this run",
    type: "int",
    default: -1
  });

  // pi's thinking-level union (not re-exported from the package root). Mirrors
  // settings-manager's ThinkingLevel; structurally assignable to pi's own type.
  type ThinkingLevel = "off" | "minimal" | "low" | "medium" | "high" | "xhigh";

  // Per-run rolling state.
  let thinkingChars = 0;
  let budgetForTurn = pi.getFlag("thinking-budget");
  let aborted = false;
  // True from a budget breach until the next genuine user input. While set, we
  // re-assert thinking "off" at the start of every turn so the restart turn (and
  // any follow-on turns of the same task) can't silently come back with thinking
  // re-enabled by the post-replacement profile resolution.
  let forcedOff = false;
  // The thinking level in effect when we first forced it off, restored on the
  // next user input so a new task is unaffected.
  let priorLevel: ThinkingLevel | undefined;

  function charsToTokens(chars: number): number {
    // Matches local/context_manager.estimate_tokens (len/3.5)
    return Math.ceil(chars / 3.5);
  }

  // setThinkingLevel / getThinkingLevel are guarded: a stale-ctx throw must never
  // escape (pi reports an uncaught extension throw as a hard "Extension error"),
  // and older SDK builds may lack the getter.
  function safeGetThinkingLevel(pi: ExtensionAPI): ThinkingLevel | undefined {
    try {
      return typeof pi.getThinkingLevel === "function" ? pi.getThinkingLevel() : undefined;
    } catch {
      return undefined;
    }
  }

  function safeSetThinkingLevel(pi: ExtensionAPI, level: ThinkingLevel): void {
    try {
      pi.setThinkingLevel(level);
    } catch {
      // Stale ctx / unsupported — leave the level alone rather than crash the run.
    }
  }

  // A new session (startup, /clear, resume, reload) is a clean slate — clear
  // everything, including the forced-off window. The recovery restart does NOT
  // fire session_start (it's a follow-up within the same session), so this
  // never clobbers the re-assertion. Also stops module-scoped state leaking
  // across sessions in-process.
  pi.on("session_start", async () => {
    thinkingChars = 0;
    aborted = false;
    forcedOff = false;
    priorLevel = undefined;
  });

  // Hard reset of per-turn counters between agent runs. `forcedOff` /
  // `priorLevel` are deliberately NOT reset here: agent_start ALSO fires for
  // the recovery restart turn, and clearing the force there would let thinking
  // come straight back on — exactly the bug. They are cleared on `input`
  // (a genuinely new user task) or `session_start`.
  pi.on("agent_start", async () => {
    thinkingChars = 0;
    aborted = false;
  });

  // A genuinely new user prompt ends the "forced off" window: restore the
  // level the user actually had before the breach. Programmatic follow-ups
  // (our nudge) do not emit an `input` event, so the restart turn stays off.
  pi.on("input", async () => {
    if (forcedOff) {
      if (priorLevel !== undefined) safeSetThinkingLevel(pi, priorLevel);
      forcedOff = false;
      priorLevel = undefined;
    }
    thinkingChars = 0;
    aborted = false;
  });

  pi.on("before_agent_start", async (event) => {
    budgetForTurn = pi.getFlag("thinking-budget");
  });

  pi.on("turn_start", async () => {
    thinkingChars = 0;
    aborted = false;
    // Re-assert "off" for the restart turn (and any follow-on turns of the same
    // task). After the session replacement triggered by the abort, the new
    // run can otherwise resolve thinking back to the profile default.
    if (forcedOff) safeSetThinkingLevel(pi, "off");
  });

  pi.on("message_update", async (event, ctx) => {
    if (budgetForTurn === -1) return; // disabled; return

    const ev: any = (event as any).assistantMessageEvent;
    if (!ev) return;
    if (ev.type !== "thinking_delta") return;
    const delta = typeof ev.delta === "string" ? ev.delta : "";
    thinkingChars += delta.length;
    if (aborted) return;
    const tokens = charsToTokens(thinkingChars);
    if (tokens <= budgetForTurn) return;

    // Breach. Do the entire recovery now, while `pi` is still live — BEFORE
    // ctx.abort() triggers the session replacement that would make `pi` stale.
    aborted = true;
    if (!forcedOff) {
      priorLevel = safeGetThinkingLevel(pi);
      forcedOff = true;
    }
    safeSetThinkingLevel(pi, "off");
    ctx.abort();
    try {
      pi.sendMessage({
        customType: "thinking-budget",
      	content: "[thinking budget exceeded] Please commit to an implementation now. " +
          	 "Stop deliberating and use your tools to make progress.",
	display: true
      }, { triggerTurn: true, deliverAs: "followUp" });
    } catch {
      // SDK without sendUserMessage — abort still forces the turn to end.
    }
    harnessIntervention(
      ctx,
      "the model has thought long enough — forcing it to start implementing.",
    );
  });
}
