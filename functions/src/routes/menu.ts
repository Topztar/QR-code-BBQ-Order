import express from 'express';
import { registerMenuImagesRoutes, type MenuRouteContext, type RouteRegister } from './menu/images.routes';
import { registerMenuDishesRoutes } from './menu/dishes.routes';
import { registerMenuCategoriesRoutes } from './menu/categories.routes';

export type RouteContext = MenuRouteContext;

/**
 * MENU 路由模組 Barrel
 * 圖片上傳與處理皆附加 1 年不可變快取標頭 (cacheControl: 'public, max-age=31536000, immutable')
 */
export function registerMenuRoutes(app: express.Application, ctx: RouteContext) {
  const get: RouteRegister = (routePath, ...handlers) => app.get([`/api${routePath}`, routePath], ...handlers);
  const post: RouteRegister = (routePath, ...handlers) => app.post([`/api${routePath}`, routePath], ...handlers);
  const put: RouteRegister = (routePath, ...handlers) => app.put([`/api${routePath}`, routePath], ...handlers);
  const patch: RouteRegister = (routePath, ...handlers) => app.patch([`/api${routePath}`, routePath], ...handlers);
  const del: RouteRegister = (routePath, ...handlers) => app.delete([`/api${routePath}`, routePath], ...handlers);

  registerMenuImagesRoutes({ get, post }, ctx);
  registerMenuCategoriesRoutes({ get, post, put, del }, ctx);
  registerMenuDishesRoutes({ get, post, put, patch, del }, ctx);
}
