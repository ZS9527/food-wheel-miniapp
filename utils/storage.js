const STORAGE_KEY = "food-wheel-items";

const DEFAULT_ITEMS = [
  "红烧牛肉面",
  "番茄鸡蛋饭",
  "香辣鸡腿堡",
  "黑椒牛柳饭",
  "麻辣香锅",
  "酸菜鱼",
  "黄焖鸡米饭",
  "寿喜锅",
  "照烧鸡排饭",
  "鲜虾云吞面",
  "培根披萨",
  "三鲜水饺"
];

function createId() {
  return `food_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;
}

function sortItems(items) {
  // 先按置顶权重倒序，再按创建时间正序，保证“置顶优先、添加顺序次之”。
  return [...items].sort((a, b) => {
    if ((b.sort || 0) !== (a.sort || 0)) {
      return (b.sort || 0) - (a.sort || 0);
    }
    return a.createTime - b.createTime;
  });
}

function saveItems(items) {
  wx.setStorageSync(STORAGE_KEY, items);
  return items;
}

function getAllItems() {
  const items = wx.getStorageSync(STORAGE_KEY) || [];
  return sortItems(items);
}

function getWheelItems(limit = 10) {
  // 转盘只读取优先级最高的前 N 条数据。
  return getAllItems().slice(0, limit);
}

function ensureSeedData() {
  const items = wx.getStorageSync(STORAGE_KEY);
  if (Array.isArray(items) && items.length) {
    return sortItems(items);
  }

  // 首次进入时注入一组默认食品，方便直接体验转盘。
  const seeded = DEFAULT_ITEMS.map((name, index) => ({
    id: createId(),
    name,
    sort: 0,
    createTime: Date.now() + index
  }));

  saveItems(seeded);
  return sortItems(seeded);
}

function createItem(name) {
  const items = getAllItems();
  items.push({
    id: createId(),
    name,
    sort: 0,
    createTime: Date.now()
  });
  return saveItems(sortItems(items));
}

function updateItem(id, payload) {
  const items = getAllItems().map((item) => (
    item.id === id ? { ...item, ...payload } : item
  ));
  return saveItems(sortItems(items));
}

function deleteItemById(id) {
  const items = getAllItems().filter((item) => item.id !== id);
  return saveItems(sortItems(items));
}

function getNextPinWeight(items) {
  const topWeight = items.reduce((max, item) => Math.max(max, item.sort || 0), 0);
  return topWeight + 1;
}

function togglePinItem(id) {
  const items = getAllItems();
  const target = items.find((item) => item.id === id);
  if (!target) {
    return null;
  }

  // 已置顶则取消，未置顶则提升到当前最高权重之上。
  const nextWeight = target.sort > 0 ? 0 : getNextPinWeight(items);
  const updated = items.map((item) => (
    item.id === id ? { ...item, sort: nextWeight } : item
  ));

  saveItems(sortItems(updated));
  return updated.find((item) => item.id === id) || null;
}

module.exports = {
  STORAGE_KEY,
  ensureSeedData,
  getAllItems,
  getWheelItems,
  createItem,
  updateItem,
  deleteItemById,
  togglePinItem
};
