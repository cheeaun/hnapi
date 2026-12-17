import { WorkerEntrypoint } from 'cloudflare:workers';
import { handleApi } from './api.js';
import { handleGateway } from './gateway.js';
import { warmCache } from './warm.js';

/** @typedef {import('./types.js').Env} Env */
/** @typedef {ExecutionContext & { exports: { Api: { fetch(request: Request): Promise<Response> } } }} GatewayContext */

export class Api extends WorkerEntrypoint {
  /**
   * @param {Request} request
   * @returns {Promise<Response>}
   */
  async fetch(request) {
    return handleApi(request);
  }
}

export default {
  /**
   * @param {Request} request
   * @param {Env} _env
   * @param {ExecutionContext} ctx
   * @returns {Promise<Response>}
   */
  async fetch(request, _env, ctx) {
    return handleGateway(request, /** @type {GatewayContext} */ (ctx));
  },

  /**
   * @param {ScheduledController} _controller
   * @param {Env} _env
   * @param {ExecutionContext} ctx
   * @returns {Promise<void>}
   */
  async scheduled(_controller, _env, ctx) {
    await warmCache(/** @type {GatewayContext} */ (ctx));
  },
};
