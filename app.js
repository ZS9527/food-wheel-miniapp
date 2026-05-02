App({
  globalData: {
    openid: "",
    cloudReady: false
  },

  onLaunch() {
    if (!wx.cloud) {
      wx.showModal({
        title: "基础库过低",
        content: "请使用支持云开发的微信版本运行该小程序。",
        showCancel: false
      });
      return;
    }

  wx.cloud.init({
    env: "cloud1-7gghj99d02f8c0ab",
    traceUser: true
  });


    // 启动时立刻换取 openid，后续页面统一复用。
    this.openidPromise = this.fetchOpenid();
  },

  async fetchOpenid() {
    try {
      const { result } = await wx.cloud.callFunction({
        name: "login"
      });

      this.globalData.openid = result.openid;
      this.globalData.cloudReady = true;
      return result.openid;
    } catch (error) {
      console.error("fetchOpenid failed", error);
      this.globalData.cloudReady = false;
      throw error;
    }
  },

  async ensureOpenid() {
    if (this.globalData.openid) {
      return this.globalData.openid;
    }
    // 首次进入页面时等待登录云函数返回，避免并发重复请求。
    return this.openidPromise;
  }
});
