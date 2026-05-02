const { listItems, createItem, updateItem, removeItem, setTop } = require("../../utils/wheel-db");

const PAGE_SIZE = 10;

Page({
  data: {
    items: [],
    pageItems: [],
    page: 1,
    pageSize: PAGE_SIZE,
    totalCount: 0,
    pinnedCount: 0,
    totalPages: 1,
    loading: true,
    showDialog: false,
    editingId: "",
    formName: ""
  },

  onShow() {
    this.loadItems();
  },

  async loadItems(nextPage = this.data.page) {
    try {
      this.setData({ loading: true });
      // 只按当前登录用户的 openid 拉取数据，天然隔离其他用户内容。
      const openid = await getApp().ensureOpenid();
      const { total, pinnedTotal, list } = await listItems(openid, nextPage, PAGE_SIZE);
      const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

      this.setData({
        loading: false,
        page: Math.min(nextPage, totalPages),
        totalCount: total,
        pinnedCount: pinnedTotal,
        totalPages,
        pageItems: list.map((item) => ({
          ...item,
          createLabel: this.formatTime(item.createTime)
        }))
      });
    } catch (error) {
      console.error("loadItems failed", error);
      this.setData({
        loading: false,
        pageItems: [],
        totalCount: 0,
        totalPages: 1,
        pinnedCount: 0
      });
      wx.showToast({
        title: "云端数据加载失败",
        icon: "none"
      });
    }
  },

  prevPage() {
    if (this.data.page <= 1) {
      return;
    }
    this.loadItems(this.data.page - 1);
  },

  nextPage() {
    if (this.data.page >= this.data.totalPages) {
      return;
    }
    this.loadItems(this.data.page + 1);
  },

  openAddDialog() {
    this.setData({
      showDialog: true,
      editingId: "",
      formName: ""
    });
  },

  openEditDialog(event) {
    const { id } = event.currentTarget.dataset;
    this.setData({
      showDialog: true,
      editingId: id,
      formName: event.currentTarget.dataset.name || ""
    });
  },

  closeDialog() {
    this.setData({
      showDialog: false,
      editingId: "",
      formName: ""
    });
  },

  onNameInput(event) {
    this.setData({
      formName: event.detail.value
    });
  },

  async submitForm() {
    const name = (this.data.formName || "").trim();
    if (!name) {
      wx.showToast({
        title: "请输入食品名称",
        icon: "none"
      });
      return;
    }

    try {
      const openid = await getApp().ensureOpenid();
      if (this.data.editingId) {
        await updateItem(openid, this.data.editingId, name);
        wx.showToast({
          title: "已更新",
          icon: "success"
        });
      } else {
        await createItem(openid, name);
        wx.showToast({
          title: "已添加",
          icon: "success"
        });
      }

      this.closeDialog();
      this.loadItems(this.data.page);
    } catch (error) {
      console.error("submitForm failed", error);
      wx.showToast({
        title: "保存失败",
        icon: "none"
      });
    }
  },

  deleteItem(event) {
    const { id } = event.currentTarget.dataset;
    wx.showModal({
      title: "确认删除",
      content: "删除后将无法恢复，是否继续？",
      success: (res) => {
        if (!res.confirm) {
          return;
        }

        this.removeItem(id);
      }
    });
  },

  async removeItem(id) {
    try {
      const openid = await getApp().ensureOpenid();
      await removeItem(openid, id);
      wx.showToast({
        title: "已删除",
        icon: "success"
      });
      const targetPage = this.data.page > 1 && this.data.pageItems.length === 1 ? this.data.page - 1 : this.data.page;
      this.loadItems(targetPage);
    } catch (error) {
      console.error("removeItem failed", error);
      wx.showToast({
        title: "删除失败",
        icon: "none"
      });
    }
  },

  async toggleTop(event) {
    const { id, top } = event.currentTarget.dataset;
    try {
      const openid = await getApp().ensureOpenid();
      // top 只有 0/1，置顶项会自动排到最前，并优先参与转盘。
      await setTop(openid, id, top ? 0 : 1);
      wx.showToast({
        title: top ? "已取消置顶" : "已置顶",
        icon: "success"
      });
      this.loadItems(1);
    } catch (error) {
      console.error("toggleTop failed", error);
      wx.showToast({
        title: "操作失败",
        icon: "none"
      });
    }
  },

  formatTime(timestamp) {
    const date = new Date(timestamp);
    const year = date.getFullYear();
    const month = `${date.getMonth() + 1}`.padStart(2, "0");
    const day = `${date.getDate()}`.padStart(2, "0");
    const hour = `${date.getHours()}`.padStart(2, "0");
    const minute = `${date.getMinutes()}`.padStart(2, "0");
    return `${year}-${month}-${day} ${hour}:${minute}`;
  },

  goWheel() {
    wx.navigateBack({
      delta: 1,
      fail: () => {
        wx.reLaunch({
          url: "/pages/index/index"
        });
      }
    });
  },

  noop() {}
});
