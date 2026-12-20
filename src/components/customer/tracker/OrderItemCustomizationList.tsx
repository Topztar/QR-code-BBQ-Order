import React from 'react';
import { Order, Language } from '../../../types';

export interface OrderItemCustomizationListProps {
  it: Order['items'][number];
  itemIndex: number;
  currentLang: Language;
  t: (key: string) => string;
  paddingClass: string;
}

export const OrderItemCustomizationList: React.FC<OrderItemCustomizationListProps> = ({
  it,
  itemIndex,
  currentLang,
  t,
  paddingClass,
}) => {
  if (!it.customization) return null;
  return (
                                      <div className={`text-[11px] text-white/40 mt-0.5 space-y-0.5 ${paddingClass}`}>
                                        {it.customization.spiciness !== undefined && (
                                          <div>
                                            • {t('spiciness') || '辣度'}:{' '}
                                            {['不辣', '辣味'][it.customization.spiciness]}
                                          </div>
                                        )}
                                        {it.customization.soupBase && (
                                          <div>
                                            • {t('soupBase') || '湯底'}:{' '}
                                            {it.customization.soupBase === 'coconut-milk'
                                              ? '椰奶(+50)'
                                              : '清湯'}
                                          </div>
                                        )}
                                        {it.customization.noodleType && (
                                          <div>
                                            • {t('noodleType') || '麵體'}:{' '}
                                            {it.customization.noodleType === 'rice-noodle'
                                              ? '米線'
                                              : it.customization.noodleType === 'vermicelli'
                                                ? '冬粉'
                                                : '不加麵'}
                                          </div>
                                        )}
                                        {it.customization.selectedAddOns &&
                                          it.customization.selectedAddOns.map((addon, aIdx) => (
                                            <div key={addon.id || `${it.id || itemIndex}-addon-${aIdx}`} className="flex justify-between text-white/50">
                                              <span>
                                                +{' '}
                                                {typeof addon.name === 'object'
                                                  ? (addon.name as any)[currentLang] ||
                                                    (addon.name as any)['zh'] ||
                                                    ''
                                                  : addon.name}
                                              </span>
                                              <span>(NT$ {addon.price})</span>
                                            </div>
                                          ))}
                                        {it.customization.notes && (
                                          <div className="text-[#E5B453]/80 italic border-l-2 border-[#E5B453]/30 pl-1.5 mt-1">
                                            {t('notes') || '備註'}: {it.customization.notes}
                                          </div>
                                        )}
                                      </div>
  );
};