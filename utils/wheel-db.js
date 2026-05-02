const db = wx.cloud.database();
const collection = db.collection("wheel_items");

function sortByTopAndTime(query) {
  // 先看是否置顶，再按创建顺序排序，保证转盘永远只取优先级最高的前 10 条。
  return query.orderBy("top", "desc").orderBy("createTime", "asc");
}

async function listItems(openid, page, pageSize) {
  const safePage = Math.max(1, page || 1);
  const safeSize = Math.max(1, pageSize || 10);
  const createBaseQuery = () => collection.where({ openid });
  const [{ total }, { total: pinnedTotal }, listResult] = await Promise.all([
    createBaseQuery().count(),
    collection.where({ openid, top: 1 }).count(),
    sortByTopAndTime(createBaseQuery()).skip((safePage - 1) * safeSize).limit(safeSize).get()
  ]);

  return {
    total,
    pinnedTotal,
    list: listResult.data || []
  };
}

async function listWheelItems(openid, limit = 10) {
  // 首页转盘只读取当前用户的前 10 条。
  const res = await sortByTopAndTime(collection.where({ openid })).limit(limit).get();
  return res.data || [];
}

async function createItem(openid, name) {
  return collection.add({
    data: {
      // openid 显式入库，配合 _openid 实现数据可读性和用户隔离。
      openid,
      name,
      top: 0,
      createTime: Date.now()
    }
  });
}

async function updateItem(openid, id, name) {
  return collection.where({ _id: id, openid }).update({
    data: { name }
  });
}

async function removeItem(openid, id) {
  return collection.where({ _id: id, openid }).remove();
}

async function setTop(openid, id, top) {
  return collection.where({ _id: id, openid }).update({
    data: { top }
  });
}

module.exports = {
  listItems,
  listWheelItems,
  createItem,
  updateItem,
  removeItem,
  setTop
};
