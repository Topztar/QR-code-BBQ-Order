export type { Table } from './tableAllocation';
export {
  getTableCapacity,
  findOptimalTableCombination,
  validateReservationCapacityAndHoarding,
  parseTableIds,
  isTakeoutTable,
  formatTableDisplayLabel,
  isValidTableFormat,
  getMappedTableId,
} from './tableAllocation';

export type {
  CategoryI18nPreset,
  CategoryPresetEntry,
  ResolveCategoryNamesOptions,
} from './categoryI18n';
export {
  CATEGORY_I18N_PRESETS,
  normalizeCategoryId,
  generateRandomCategoryId,
  resolveCategoryId,
  getCategoryPreset,
  resolveCategoryMultilingualNames,
} from './categoryI18n';

export type {
  OrderStateSnapshot,
  CheckoutUpdateOptions,
} from './orderStateMachine';
export {
  VALID_ORDER_STATUSES,
  isOrderAlreadyPaid,
  isKdsOrderCompleted,
  isOrderStatusTransitionRejected,
  computeOrderStatusUpdates,
  computeOrderCheckoutUpdates,
  computeOrderItemCompletionUpdates,
} from './orderStateMachine';

export type {
  TaipeiTimeComponents,
  StoreScheduleSlotInput,
  StoreScheduleSettingsInput,
  StoreScheduleEvaluation,
  NormalizedScheduleSlot,
  TakeoutPickupOptionsConfig,
  TakeoutPickupTimeOption,
  TakeoutPickupDayOption,
  TakeoutPickupOptionsResult,
  ValidateTakeoutPickupTimeOptions,
  TakeoutPickupValidationReason,
  ValidateTakeoutPickupTimeResult,
} from './storeSchedule';
export {
  TAIPEI_UTC_OFFSET_MS,
  getTaipeiTimeComponents,
  parseClockMinutes,
  parseTimeToMinutes,
  normalizePromoCombos,
  evaluateStoreSchedule,
  isStoreOpenFromSchedule,
  formatOperatingHourSlotLabel,
  getAvailableTakeoutPickupOptions,
  validateTakeoutPickupTime,
} from './storeSchedule';

export type {
  PublicOrderSource,
  MenuItemAvailabilityResult,
  PriceReconciliationResult,
  ReservationConflictInput,
  ReservationConflictOptions,
  ReservationConflictValidationResult,
  KdsLeaseEvaluationResult,
} from './ssotHelpers';
export {
  PUBLIC_ORDER_SOURCES,
  isMenuItemAvailable,
  computeIngredientDeductions,
  buildPriceReconciliation,
  maskPreservedForPublic,
  validateReservationConflicts,
  KDS_LEASE_DURATION_MS,
  KDS_HEARTBEAT_INTERVAL_MS,
  isKdsLeaseActiveByOther,
  evaluateKdsLease,
} from './ssotHelpers';
