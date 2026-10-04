export function collectionLabel(name: string) {
  return name.replace(/(?: catalog| recipes and products)$/, "");
}
