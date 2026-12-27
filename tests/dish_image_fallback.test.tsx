// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { CustomerMenuGrid } from '../src/components/customer/CustomerMenuGrid';
import { CustomerCustomizerModal } from '../src/components/customer/CustomerCustomizerModal';
import { CustomerLightboxModal } from '../src/components/customer/CustomerModals';
import type { Category, MenuItem } from '../src/types';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const SAMPLE_CATEGORY: Category = {
  id: 'sweets',
  name: { zh: '甜點', en: 'Sweets' },
  orderIndex: 1,
  showOnCustomerPage: true,
};

function makeDish(overrides: Partial<MenuItem> = {}): MenuItem {
  return {
    id: 'dish-2508252003261',
    category: 'sweets',
    name: { zh: '爆漿泰奶包', en: 'Lava Thai Tea Bun' },
    description: { zh: '流心泰奶醬', en: 'Molten Thai tea sauce' },
    price: 80,
    available: true,
    isTakeoutAvailable: true,
    isNotSpicy: true,
    image: 'https://storage.example/dish-2508252003261.webp?alt=media',
    thumbnailUrl: 'https://storage.example/dish-2508252003261-thumb.webp?alt=media',
    avifUrl: 'https://storage.example/dish-2508252003261.avif?alt=media',
    avifThumbnailUrl: 'https://storage.example/dish-2508252003261-thumb.avif?alt=media',
    ...overrides,
  };
}

describe('Dish image AVIF/ORB fallback cascade', () => {
  const t = (k: string) => (k === 'noImage' ? '無圖' : k);

  it('recovers from AVIF failure to WebP thumbnail without warning or hiding img', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const dish = makeDish();
    const { container } = render(
      <CustomerMenuGrid
        categories={[SAMPLE_CATEGORY]}
        displayedMenuItems={[dish]}
        currentLang="zh"
        t={t}
        handleOpenDetail={vi.fn()}
        setActiveLightboxImg={vi.fn()}
      />
    );

    expect(container.querySelector('source[type="image/avif"]')).not.toBeNull();
    const img = container.querySelector('img') as HTMLImageElement;
    expect(img).not.toBeNull();

    // Simulate Chromium failing on <source type="image/avif">
    Object.defineProperty(img, 'currentSrc', {
      value: dish.avifThumbnailUrl,
      configurable: true,
    });
    fireEvent.error(img);

    expect(container.querySelector('source[type="image/avif"]')).toBeNull();
    const retryImg = container.querySelector('img') as HTMLImageElement;
    expect(retryImg).not.toBeNull();
    expect(retryImg.getAttribute('src')).toBe(dish.thumbnailUrl);
    expect(retryImg.style.display).not.toBe('none');
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('advances from failed AVIF + failed WebP thumbnail to original image', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const dish = makeDish();
    const { container } = render(
      <CustomerMenuGrid
        categories={[SAMPLE_CATEGORY]}
        displayedMenuItems={[dish]}
        currentLang="zh"
        t={t}
        handleOpenDetail={vi.fn()}
        setActiveLightboxImg={vi.fn()}
      />
    );

    const img1 = container.querySelector('img') as HTMLImageElement;
    Object.defineProperty(img1, 'currentSrc', {
      value: dish.avifThumbnailUrl,
      configurable: true,
    });
    fireEvent.error(img1);

    const img2 = container.querySelector('img') as HTMLImageElement;
    expect(img2.getAttribute('src')).toBe(dish.thumbnailUrl);
    Object.defineProperty(img2, 'currentSrc', {
      value: dish.thumbnailUrl,
      configurable: true,
    });
    fireEvent.error(img2);

    const img3 = container.querySelector('img') as HTMLImageElement;
    expect(img3).not.toBeNull();
    expect(img3.getAttribute('src')).toBe(dish.image);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('renders 無圖 placeholder, disables lightbox click, and warns once when all variants fail', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const onOpenLightbox = vi.fn();
    const dish = makeDish();
    const { container, getByText } = render(
      <CustomerMenuGrid
        categories={[SAMPLE_CATEGORY]}
        displayedMenuItems={[dish]}
        currentLang="zh"
        t={t}
        handleOpenDetail={vi.fn()}
        setActiveLightboxImg={onOpenLightbox}
      />
    );

    // 1. AVIF fails
    const img1 = container.querySelector('img') as HTMLImageElement;
    Object.defineProperty(img1, 'currentSrc', {
      value: dish.avifThumbnailUrl,
      configurable: true,
    });
    fireEvent.error(img1);

    // 2. WebP thumbnail fails
    const img2 = container.querySelector('img') as HTMLImageElement;
    Object.defineProperty(img2, 'currentSrc', {
      value: dish.thumbnailUrl,
      configurable: true,
    });
    fireEvent.error(img2);

    // 3. Full image fails
    const img3 = container.querySelector('img') as HTMLImageElement;
    Object.defineProperty(img3, 'currentSrc', {
      value: dish.image,
      configurable: true,
    });
    fireEvent.error(img3);

    expect(container.querySelectorAll('img').length).toBe(0);
    const placeholder = getByText('無圖');
    expect(placeholder).not.toBeNull();
    fireEvent.click(placeholder);
    expect(onOpenLightbox).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][0]).toContain('dish-2508252003261');
  });

  it('skips redundant primary retry when non-AVIF browser fails directly on thumbnailUrl', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const dish = makeDish();
    const { container } = render(
      <CustomerMenuGrid
        categories={[SAMPLE_CATEGORY]}
        displayedMenuItems={[dish]}
        currentLang="zh"
        t={t}
        handleOpenDetail={vi.fn()}
        setActiveLightboxImg={vi.fn()}
      />
    );

    const img1 = container.querySelector('img') as HTMLImageElement;
    Object.defineProperty(img1, 'currentSrc', {
      value: dish.thumbnailUrl,
      configurable: true,
    });
    fireEvent.error(img1);

    const img2 = container.querySelector('img') as HTMLImageElement;
    expect(img2.getAttribute('src')).toBe(dish.image);
    expect(warnSpy).not.toHaveBeenCalled();

    // When thumbnailUrl === image, goes straight to placeholder
    cleanup();
    const singleUrlDish = makeDish({ thumbnailUrl: dish.image });
    const res2 = render(
      <CustomerMenuGrid
        categories={[SAMPLE_CATEGORY]}
        displayedMenuItems={[singleUrlDish]}
        currentLang="zh"
        t={t}
        handleOpenDetail={vi.fn()}
        setActiveLightboxImg={vi.fn()}
      />
    );
    const singleImg = res2.container.querySelector('img') as HTMLImageElement;
    Object.defineProperty(singleImg, 'currentSrc', {
      value: singleUrlDish.image,
      configurable: true,
    });
    fireEvent.error(singleImg);
    expect(res2.container.querySelectorAll('img').length).toBe(0);
    expect(res2.getByText('無圖')).not.toBeNull();
  });

  it('resets failed state synchronously when switching to a different dish', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const dishA = makeDish();
    const dishB = makeDish({
      id: 'dish-other',
      name: { zh: '泰式奶茶', en: 'Thai Milk Tea' },
      image: 'https://storage.example/dish-other.webp',
      thumbnailUrl: 'https://storage.example/dish-other-thumb.webp',
      avifThumbnailUrl: 'https://storage.example/dish-other-thumb.avif',
    });

    const { container, rerender } = render(
      <CustomerMenuGrid
        categories={[SAMPLE_CATEGORY]}
        displayedMenuItems={[dishA]}
        currentLang="zh"
        t={t}
        handleOpenDetail={vi.fn()}
        setActiveLightboxImg={vi.fn()}
      />
    );

    const failImg = (el: HTMLImageElement, url: string) => {
      Object.defineProperty(el, 'currentSrc', { value: url, configurable: true });
      fireEvent.error(el);
    };
    failImg(container.querySelector('img') as HTMLImageElement, dishA.avifThumbnailUrl!);
    failImg(container.querySelector('img') as HTMLImageElement, dishA.thumbnailUrl!);
    failImg(container.querySelector('img') as HTMLImageElement, dishA.image!);
    expect(container.querySelectorAll('img').length).toBe(0);

    rerender(
      <CustomerMenuGrid
        categories={[SAMPLE_CATEGORY]}
        displayedMenuItems={[dishB]}
        currentLang="zh"
        t={t}
        handleOpenDetail={vi.fn()}
        setActiveLightboxImg={vi.fn()}
      />
    );
    expect(container.querySelector('source[type="image/avif"]')).not.toBeNull();
    expect(container.querySelector('img')?.getAttribute('src')).toBe(dishB.thumbnailUrl);
  });

  it('renders fallback placeholders in CustomerCustomizerModal and CustomerLightboxModal on image failure', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const dish = makeDish();
    const setActiveLightboxImg = vi.fn();

    const customizer = render(
      <CustomerCustomizerModal
        selectedDetailItem={dish}
        setSelectedDetailItem={vi.fn()}
        currentLang="zh"
        qty={1}
        setQty={vi.fn()}
        noodleType=""
        setNoodleType={vi.fn()}
        soupBase="original"
        setSoupBase={vi.fn()}
        selectedAddOns={[]}
        setSelectedAddOns={vi.fn()}
        handleAddToCart={vi.fn()}
        setActiveLightboxImg={setActiveLightboxImg}
      />
    );

    const hero1 = customizer.container.querySelector('img') as HTMLImageElement;
    Object.defineProperty(hero1, 'currentSrc', { value: dish.avifUrl, configurable: true });
    fireEvent.error(hero1);

    const hero2 = customizer.container.querySelector('img') as HTMLImageElement;
    expect(hero2.getAttribute('src')).toBe(dish.image);
    Object.defineProperty(hero2, 'currentSrc', { value: dish.image, configurable: true });
    fireEvent.error(hero2);

    const hero3 = customizer.container.querySelector('img') as HTMLImageElement;
    expect(hero3.getAttribute('src')).toBe(dish.thumbnailUrl);
    Object.defineProperty(hero3, 'currentSrc', { value: dish.thumbnailUrl, configurable: true });
    fireEvent.error(hero3);

    expect(customizer.container.querySelectorAll('img').length).toBe(0);
    expect(customizer.getByText('無餐點照片')).not.toBeNull();
    fireEvent.click(customizer.getByText('無餐點照片'));
    expect(setActiveLightboxImg).not.toHaveBeenCalled();

    const lightbox = render(
      <CustomerLightboxModal
        activeLightboxImg={dish.image!}
        setActiveLightboxImg={vi.fn()}
      />
    );
    const lbImg = lightbox.container.querySelector('img') as HTMLImageElement;
    expect(lbImg).not.toBeNull();
    fireEvent.error(lbImg);
    expect(lightbox.container.querySelectorAll('img').length).toBe(0);
    expect(lightbox.getByText('圖片載入失敗 / Image unavailable')).not.toBeNull();
  });
});
