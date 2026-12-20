import React, { useState, useCallback } from 'react';

export interface UseDragReorderOptions<T extends { id: string }> {
  items: T[];
  setItems: (items: T[]) => void;
  isSortingMode: boolean;
  setIsSortingMode: (active: boolean) => void;
  setHasUnsavedOrder: (dirty: boolean) => void;
  sourceItems: T[];
  onSaveReorder?: (orderedIds: string[]) => Promise<any>;
  dragScaleClass?: string;
}

export function useDragReorder<T extends { id: string }>({
  items,
  setItems,
  isSortingMode,
  setIsSortingMode,
  setHasUnsavedOrder,
  sourceItems,
  onSaveReorder,
  dragScaleClass = 'scale-[0.99]',
}: UseDragReorderOptions<T>) {
  const [draggedId, setDraggedId] = useState<string | null>(null);

  const handleDragStart = useCallback(
    (e: React.DragEvent, id: string) => {
      if (!isSortingMode) {
        e.preventDefault();
        return;
      }
      setDraggedId(id);
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', id);
      setTimeout(() => {
        if (e.target instanceof HTMLElement) {
          e.target.classList.add('opacity-50', dragScaleClass);
        }
      }, 0);
    },
    [isSortingMode, dragScaleClass]
  );

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent, targetId: string) => {
      e.preventDefault();
      if (!draggedId || draggedId === targetId) return;

      const draggedIndex = items.findIndex((m) => m.id === draggedId);
      const targetIndex = items.findIndex((m) => m.id === targetId);
      if (draggedIndex === -1 || targetIndex === -1) return;

      const next = [...items];
      const [draggedItem] = next.splice(draggedIndex, 1);
      next.splice(targetIndex, 0, draggedItem);

      setItems(next);
      setHasUnsavedOrder(true);
    },
    [draggedId, items, setItems, setHasUnsavedOrder]
  );

  const handleDragEnd = useCallback(
    (e: React.DragEvent) => {
      setDraggedId(null);
      if (e.target instanceof HTMLElement) {
        e.target.classList.remove('opacity-50', dragScaleClass);
      }
    },
    [dragScaleClass]
  );

  const handleMove = useCallback(
    (id: string, direction: 'up' | 'down') => {
      const index = items.findIndex((m) => m.id === id);
      if (index === -1) return;

      const next = [...items];
      if (direction === 'up' && index > 0) {
        [next[index - 1], next[index]] = [next[index], next[index - 1]];
      } else if (direction === 'down' && index < next.length - 1) {
        [next[index], next[index + 1]] = [next[index + 1], next[index]];
      } else {
        return;
      }

      setItems(next);
      setHasUnsavedOrder(true);
    },
    [items, setItems, setHasUnsavedOrder]
  );

  const handleSave = useCallback(async () => {
    if (!onSaveReorder) return;
    await onSaveReorder(items.map((item) => item.id));
    setHasUnsavedOrder(false);
    setIsSortingMode(false);
  }, [items, onSaveReorder, setHasUnsavedOrder, setIsSortingMode]);

  const handleCancel = useCallback(() => {
    setItems(sourceItems);
    setHasUnsavedOrder(false);
    setIsSortingMode(false);
  }, [sourceItems, setItems, setHasUnsavedOrder, setIsSortingMode]);

  return {
    draggedId,
    handleDragStart,
    handleDragOver,
    handleDrop,
    handleDragEnd,
    handleMove,
    handleSave,
    handleCancel,
  };
}
