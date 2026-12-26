import type { Handler } from "../../worker/http";
import { session } from "../_session";
export const onRequest: Handler<Parameters<typeof session>[1]> = ({ request, env }) =>
  session(request, env);
