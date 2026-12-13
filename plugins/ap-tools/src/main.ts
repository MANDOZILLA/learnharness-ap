import type { PluginFrontendContext, PluginProblemRenderer, PluginQuestionRenderer } from "learnharness-plugin-api";
import { FRQ_TYPE_ID, type FrqAnswer, type FrqProblemPayload, type FrqQuestionPayload } from "./contract.ts";
import { mountAnsweredQuestion, mountAnswerEditor, mountQuestionPrompt, mountSubmissionEditor, mountSubmittedProblem } from "./view.ts";

export function activate(ctx: PluginFrontendContext): () => void {
  const unregisterQuestion = ctx.registerQuestionRenderer({
    id: FRQ_TYPE_ID,
    supportedContractVersions: [1],
    mountQuestion(container, props) {
      if (props.signal.aborted) return;
      return mountQuestionPrompt(container, props.input.payload, ctx.ui, props.signal);
    },
    mountAnswerEditor(container, props) {
      return mountAnswerEditor(container, props, ctx.ui);
    },
    mountAnswered(container, props) {
      if (props.signal.aborted) return;
      return mountAnsweredQuestion(container, props, ctx.ui);
    },
  } satisfies PluginQuestionRenderer<FrqQuestionPayload, FrqAnswer>);
  const unregisterProblem = ctx.registerProblemRenderer({
    id: FRQ_TYPE_ID,
    supportedContractVersions: [1],
    mountSubmissionEditor(container, props) {
      return mountSubmissionEditor(container, props, ctx.ui);
    },
    mountSubmitted(container, props) {
      if (props.signal.aborted) return;
      return mountSubmittedProblem(container, props, ctx.ui);
    },
  } satisfies PluginProblemRenderer<FrqProblemPayload, FrqAnswer>);
  return () => {
    try { unregisterProblem(); }
    finally { unregisterQuestion(); }
  };
}
