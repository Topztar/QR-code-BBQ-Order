import express from 'express';
import { maskPreservedForPublic } from '@sabay/shared';
import { type TablesRouteContext } from './tables/tables.validator';
import { registerTableCrudRoutes, invalidateTablesCache } from './tables/tables.routes';
import { registerReservationsRoutes, invalidateReservationsCache } from './tables/reservations.routes';
import { createDualPrefixRouter } from './routeHelpers';

export type RouteContext = TablesRouteContext;
export { invalidateTablesCache, invalidateReservationsCache, maskPreservedForPublic };

export function registerTablesRoutes(app: express.Application, ctx: RouteContext) {
  const { get, post, put, del } = createDualPrefixRouter(app);

  registerTableCrudRoutes({ get, post, put, del }, ctx);
  registerReservationsRoutes({ get, post, put, del }, ctx);
}
