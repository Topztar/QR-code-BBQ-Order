import express from 'express';
import { registerMenuImagesRoutes, type MenuRouteContext } from './menu/images.routes';
import { registerMenuDishesRoutes } from './menu/dishes.routes';
import { registerMenuCategoriesRoutes } from './menu/categories.routes';
import { createDualPrefixRouter } from './routeHelpers';

export type RouteContext = MenuRouteContext;

/**
 * MENU 路由模組 Barrel
 * 圖片上傳與處理皆附加 1 年不可變快取標頭 (cacheControl: 'public, max-age=31536000, immutable')
 */
export function registerMenuRoutes(app: express.Application, ctx: RouteContext) {
  const { get, post, put, patch, del } = createDualPrefixRouter(app);

  registerMenuImagesRoutes({ get, post }, ctx);
  registerMenuCategoriesRoutes({ get, post, put, del }, ctx);
  registerMenuDishesRoutes({ get, post, put, patch, del }, ctx);
}
