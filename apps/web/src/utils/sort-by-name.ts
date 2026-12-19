const nameOrder = new Intl.Collator("en", { sensitivity: "base", numeric: true });

export function sortByName<Item>(items: Item[], getName: (item: Item) => string): Item[] {
  return [...items].sort((a, b) => nameOrder.compare(getName(a), getName(b)));
}
