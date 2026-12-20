import express from 'express';
import { maskPreservedForPublic } from '@sabay/shared';
import { type RouteRegister, type TablesRouteContext } from './tables/tables.validator';
import { registerTableCrudRoutes, invalidateTablesCache } from './tables/tables.routes';
import { registerReservationsRoutes, invalidateReservationsCache } from './tables/reservations.routes';

export type RouteContext = TablesRouteContext;
export { invalidateTablesCache, invalidateReservationsCache, maskPreservedForPublic };

export function registerTablesRoutes(app: express.Application, ctx: RouteContext) {
  const get: RouteRegister = (routePath, ...handlers) => app.get([`/api${routePath}`, routePath], ...handlers);
  const post: RouteRegister = (routePath, ...handlers) => app.post([`/api${routePath}`, routePath], ...handlers);
  const put: RouteRegister = (routePath, ...handlers) => app.put([`/api${routePath}`, routePath], ...handlers);
  const del: RouteRegister = (routePath, ...handlers) => app.delete([`/api${routePath}`, routePath], ...handlers);

  registerTableCrudRoutes({ get, post, put, del }, ctx);
  registerReservationsRoutes({ get, post, put, del }, ctx);
}
