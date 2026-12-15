import { session } from "../_session";
export const onRequest: PagesFunction<Parameters<typeof session>[1]> = ({ request, env }) =>
  session(request, env);
