import express from 'express';
import { registerOrderQueriesRoutes } from './orders/queries';
import { registerOrderSubmitRoutes } from './orders/submit';
import { registerOrderMutationsRoutes } from './orders/mutations';
import { registerOrderCheckoutRoutes } from './orders/checkout';
import { registerOrderKdsRoutes } from './orders/kds';
import type { OrderRouteContext } from './orders/types';

export type { OrderRouteContext };

export function registerOrdersRoutes(app: express.Express, ctx: OrderRouteContext) {
  registerOrderQueriesRoutes(app, ctx);
  registerOrderSubmitRoutes(app, ctx);
  registerOrderMutationsRoutes(app, ctx);
  registerOrderCheckoutRoutes(app, ctx);
  registerOrderKdsRoutes(app, ctx);
}
