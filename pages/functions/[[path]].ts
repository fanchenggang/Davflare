// Pages only supplies the asset fallback. All routing and policies live in the Worker.
import { handleRequest } from "../../worker";
import type { Env } from "../../worker/http";

export const onRequest: PagesFunction<Env> = ({ request, env, next }) =>
  handleRequest(request, env, (asset) => next(asset));
