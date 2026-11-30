import type { PagesFunctionContext } from '../../worker/cf-types';
import { handleEdgeRequest } from '../../worker/app';

export async function onRequest(context: PagesFunctionContext): Promise<Response> {
  return handleEdgeRequest(context.request, context.env);
}
