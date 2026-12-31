import { onRequest as middleware } from "../functions/_middleware";
import { runSchedules } from "../functions/actions/schedule";
import { dispatch } from "./routes";
import type { Assets, Env } from "./http";

// Host routing, session substitution, quota accounting and logging must wrap
// the dispatcher. Never store any of this state on the shared module instance.
export function handleRequest(request: Request, env: Env, assets: Assets) {
  const data = {};
  return middleware({
    request, env, data, params: {},
    next: (forwarded = request) => dispatch(forwarded, env, data, assets),
  });
}

type WorkerEnv = Env & { ASSETS: Fetcher };
export default {
  async scheduled(event, env) {
    await runSchedules(env, event.scheduledTime);
  },
  fetch(request: Request, env: WorkerEnv) {
    return handleRequest(request, env, (asset) => env.ASSETS.fetch(asset));
  },
} satisfies ExportedHandler<WorkerEnv>;
