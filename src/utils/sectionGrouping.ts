export interface SectionGroup<T> {
  section: T;
  sectionKey: string;
  items: T[];
}

export interface GroupedSectionItems<T> {
  leadingItems: T[];
  sections: SectionGroup<T>[];
}

export function groupItemsBySection<T extends { id?: string; type: string }>(
  items: T[],
  keyPrefix = 'item',
): GroupedSectionItems<T> {
  const leadingItems: T[] = [];
  const sections: SectionGroup<T>[] = [];
  let currentGroup: SectionGroup<T> | null = null;

  items.forEach((item, index) => {
    if (item.type === 'section') {
      currentGroup = {
        section: item,
        sectionKey: item.id ? `sec-${item.id}` : `${keyPrefix}-sec-${index}`,
        items: [],
      };
      sections.push(currentGroup);
      return;
    }

    if (currentGroup) {
      currentGroup.items.push(item);
    } else {
      leadingItems.push(item);
    }
  });

  return { leadingItems, sections };
}

export interface FormPageSlice<T> {
  pageIndex: number;
  pageKey: string;
  breakItem: T | null;
  items: T[];
}

export function groupItemsByPage<T extends { id?: string; type: string }>(
  items: T[],
  keyPrefix = 'page',
): FormPageSlice<T>[] {
  const pages: FormPageSlice<T>[] = [
    {
      pageIndex: 0,
      pageKey: `${keyPrefix}-0`,
      breakItem: null,
      items: [],
    },
  ];

  items.forEach((item, index) => {
    if (item.type === 'page_break') {
      pages.push({
        pageIndex: pages.length,
        pageKey: item.id ? `pb-${item.id}` : `${keyPrefix}-${index + 1}`,
        breakItem: item,
        items: [],
      });
      return;
    }
    pages[pages.length - 1].items.push(item);
  });

  return pages;
}

