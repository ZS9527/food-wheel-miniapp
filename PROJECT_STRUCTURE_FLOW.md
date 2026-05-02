# food-wheel-miniapp 项目结构与流程梳理

## 1. 项目概览

这是一个微信小程序项目，核心功能是“今天吃什么”云端 3D 随机转盘。

项目使用微信云开发能力：

- 小程序启动时初始化云环境。
- 通过云函数 `login` 获取当前用户 `openid`。
- 前端用 `openid` 访问云数据库集合 `wheel_items`，实现用户数据隔离。
- 首页读取当前用户置顶优先、创建时间靠前的前 10 条食品数据生成转盘。
- 管理页提供食品列表的分页、添加、编辑、删除、置顶/取消置顶。

## 2. 顶层目录结构

```text
food-wheel-miniapp/
├── app.js                         # 小程序全局入口，初始化云开发并缓存 openid
├── app.json                       # 小程序页面、窗口、样式等全局配置
├── app.wxss                       # 全局样式
├── sitemap.json                   # 小程序索引规则
├── project.config.json            # 微信开发者工具项目配置
├── project.private.config.json    # 本地私有项目配置
├── cloudfunctions/
│   └── login/
│       ├── index.js               # 云函数：返回当前微信上下文 openid/appid/unionid
│       └── package.json           # 云函数依赖 wx-server-sdk
├── pages/
│   ├── index/
│   │   ├── index.js               # 首页转盘逻辑
│   │   ├── index.json             # 首页导航栏配置
│   │   ├── index.wxml             # 首页结构
│   │   └── index.wxss             # 首页样式
│   └── manage/
│       ├── manage.js              # 数据管理页逻辑
│       ├── manage.json            # 管理页导航栏配置
│       ├── manage.wxml            # 管理页结构
│       └── manage.wxss            # 管理页样式
└── utils/
    ├── wheel-db.js                # 当前实际使用的云数据库访问封装
    └── storage.js                 # 本地缓存版数据工具，当前页面未直接引用
```

## 3. 全局启动流程

入口文件：`app.js`

启动链路：

```text
小程序启动
  ↓
App.onLaunch()
  ↓
检查 wx.cloud 是否可用
  ↓
wx.cloud.init({ env, traceUser: true })
  ↓
调用 fetchOpenid()
  ↓
wx.cloud.callFunction({ name: "login" })
  ↓
写入 globalData.openid 和 globalData.cloudReady
```

关键状态：

- `globalData.openid`：当前用户唯一标识。
- `globalData.cloudReady`：云登录是否成功。
- `openidPromise`：启动时发起的 openid 获取 Promise，页面首次进入时可等待复用。

页面侧通过 `getApp().ensureOpenid()` 获取 `openid`。如果已有缓存则直接返回，否则等待启动阶段的 `openidPromise`。

## 4. 页面配置与路由

全局页面声明在 `app.json`：

```json
{
  "pages": [
    "pages/index/index",
    "pages/manage/manage"
  ]
}
```

路由关系：

```text
首页 pages/index/index
  ├── 点击“管理” → wx.navigateTo("/pages/manage/manage")
  └── 展示转盘、统计信息、前 10 项预览

管理页 pages/manage/manage
  ├── 点击“返回转盘” → wx.navigateBack()
  └── navigateBack 失败时 wx.reLaunch("/pages/index/index")
```

## 5. 首页转盘流程

相关文件：

- `pages/index/index.js`
- `pages/index/index.wxml`
- `pages/index/index.wxss`
- `utils/wheel-db.js`

### 5.1 首页生命周期

```text
onReady()
  ↓
读取设备窗口宽度
  ↓
计算 wheelSize，最大 360，左右留 32px
  ↓
loadData()

onShow()
  ↓
loadData()
```

`onShow` 会在从管理页返回时重新加载数据，因此新增、编辑、删除、置顶后回到首页可以刷新转盘内容。

### 5.2 首页数据加载

`loadData()` 执行流程：

```text
设置 loading = true
  ↓
getApp().ensureOpenid()
  ↓
并发请求：
  ├── listItems(openid, 1, 1)       # 只取统计 total / pinnedTotal
  └── listWheelItems(openid, 10)    # 取参与转盘的前 10 条
  ↓
buildSegments(wheelItems)
  ↓
更新页面：
  ├── segments
  ├── totalCount
  ├── pinnedCount
  ├── loading = false
  └── resultTip
```

### 5.3 转盘数据生成

`buildSegments(items)` 根据食品列表生成视图渲染数据：

- 每条食品对应一个扇区。
- 扇区角度为 `360 / count`。
- 使用 `rotate + skewY` 生成扇形视觉。
- 颜色从固定渐变数组 `GRADIENTS` 循环取值。
- 食品名称最多取前 8 个字符，通过 `buildArcChars()` 沿圆弧排版。

### 5.4 抽取流程

`startSpin()` 执行流程：

```text
检查是否正在旋转、是否加载中、是否有 segments
  ↓
随机生成 targetIndex
  ↓
计算目标扇区中心角 targetCenter
  ↓
计算最终旋转角 totalRotation
  ↓
设置 spinning = true，清空 selectedFood
  ↓
通过 CSS transition 旋转 5000ms
  ↓
setTimeout(duration + 60)
  ↓
finishSpin()
```

`finishSpin()`：

- 停止计时器。
- 从 `this.targetFood` 读取抽中食品。
- 更新页面结果。
- 用 `wx.showModal()` 展示抽取结果。

## 6. 管理页流程

相关文件：

- `pages/manage/manage.js`
- `pages/manage/manage.wxml`
- `pages/manage/manage.wxss`
- `utils/wheel-db.js`

### 6.1 管理页生命周期

```text
onShow()
  ↓
loadItems()
```

管理页每次展示时会加载当前页数据。

### 6.2 分页加载

常量：

```js
const PAGE_SIZE = 10;
```

`loadItems(nextPage)` 执行流程：

```text
设置 loading = true
  ↓
getApp().ensureOpenid()
  ↓
listItems(openid, nextPage, PAGE_SIZE)
  ↓
计算 totalPages
  ↓
格式化 createTime 为 createLabel
  ↓
更新 pageItems / totalCount / pinnedCount / page / totalPages
```

分页按钮：

- `prevPage()`：当前页大于 1 时加载上一页。
- `nextPage()`：当前页小于总页数时加载下一页。

### 6.3 新增与编辑

新增：

```text
点击“新增”
  ↓
openAddDialog()
  ↓
输入食品名称
  ↓
submitForm()
  ↓
createItem(openid, name)
  ↓
关闭弹窗并刷新当前页
```

编辑：

```text
点击“编辑”
  ↓
openEditDialog(event)
  ↓
填充 editingId 和 formName
  ↓
submitForm()
  ↓
updateItem(openid, editingId, name)
  ↓
关闭弹窗并刷新当前页
```

### 6.4 删除

```text
点击“删除”
  ↓
wx.showModal() 二次确认
  ↓
removeItem(openid, id)
  ↓
如果当前页删完且不是第一页，则回到上一页
  ↓
刷新列表
```

### 6.5 置顶/取消置顶

```text
点击“置顶”或“取消置顶”
  ↓
toggleTop(event)
  ↓
setTop(openid, id, top ? 0 : 1)
  ↓
刷新第 1 页
```

置顶字段为 `top`：

- `top = 1`：置顶。
- `top = 0`：普通。

由于查询排序为 `top desc, createTime asc`，置顶项会排在普通项之前，并优先进入首页转盘。

## 7. 数据访问层

当前业务页面实际引用的是 `utils/wheel-db.js`。

云数据库集合：

```text
wheel_items
```

字段结构：

```js
{
  _id: string,          // 云数据库自动生成
  _openid: string,      // 云开发自动注入，取决于数据库权限与调用方式
  openid: string,       // 代码显式写入，用于 where 过滤
  name: string,         // 食品名称
  top: 0 | 1,           // 是否置顶
  createTime: number    // 创建时间戳
}
```

### 7.1 查询排序规则

统一排序函数：

```js
query.orderBy("top", "desc").orderBy("createTime", "asc")
```

含义：

1. 置顶项排在前面。
2. 同为置顶或同为普通时，创建更早的排在前面。
3. 首页只取排序后的前 10 条参与转盘。

### 7.2 数据接口

`listItems(openid, page, pageSize)`

- 用于管理页分页列表，也被首页用于读取统计信息。
- 返回：

```js
{
  total,
  pinnedTotal,
  list
}
```

`listWheelItems(openid, limit = 10)`

- 用于首页转盘。
- 返回当前用户排序后的前 `limit` 条。

`createItem(openid, name)`

- 新增食品。
- 默认 `top = 0`。
- 写入当前时间戳。

`updateItem(openid, id, name)`

- 按 `_id + openid` 更新食品名称。
- 防止修改其他用户数据。

`removeItem(openid, id)`

- 按 `_id + openid` 删除。

`setTop(openid, id, top)`

- 按 `_id + openid` 更新置顶状态。

## 8. 云函数 login

相关文件：

- `cloudfunctions/login/index.js`
- `cloudfunctions/login/package.json`

功能：

```text
cloud.getWXContext()
  ↓
返回 OPENID / APPID / UNIONID
```

返回结构：

```js
{
  openid: wxContext.OPENID,
  appid: wxContext.APPID,
  unionid: wxContext.UNIONID || ""
}
```

前端只使用 `openid`。

## 9. 本地存储工具 storage.js

`utils/storage.js` 是一套基于 `wx.setStorageSync / wx.getStorageSync` 的本地数据工具，包含：

- 默认食品种子数据。
- 本地新增、编辑、删除。
- 本地置顶权重排序。
- 获取前 N 条转盘数据。

当前页面没有引用它，实际运行路径走 `utils/wheel-db.js`。它可能是早期本地版实现或备用实现。

需要注意：`storage.js` 的数据模型是 `id/sort/createTime`，云端模型是 `_id/top/createTime`，两者字段不完全一致，不能直接混用。

## 10. 主要业务流程总图

```text
App.onLaunch
  ↓
初始化 wx.cloud
  ↓
调用 login 云函数获取 openid
  ↓
┌───────────────────────────────┐
│                               │
▼                               ▼
首页 index                      管理页 manage
  ↓                               ↓
ensureOpenid()                   ensureOpenid()
  ↓                               ↓
listWheelItems(openid, 10)        listItems(openid, page, 10)
listItems(openid, 1, 1)           ↓
  ↓                               展示分页列表
生成转盘 segments                 ↓
  ↓                               新增/编辑/删除/置顶
点击开始随机抽取                  ↓
  ↓                               create/update/remove/setTop
CSS 旋转 5 秒                     ↓
  ↓                               刷新列表
弹窗展示结果                      ↓
                                  返回首页后 onShow 重新加载转盘
```

## 11. 运行与配置要点

项目依赖微信开发者工具运行。

关键配置：

- `project.config.json`
  - `compileType`: `miniprogram`
  - `cloudfunctionRoot`: `cloudfunctions/`
  - `libVersion`: `3.15.1`
- `app.js`
  - 云环境 ID：`cloud1-7gghj99d02f8c0ab`
- 云函数：
  - 需要部署 `cloudfunctions/login`
- 云数据库：
  - 需要存在集合 `wheel_items`
  - 需要允许当前小程序端按当前用户读写自己的数据

## 12. 维护注意点

1. `app.json` 和 `app.js` 当前在部分输出环境下可能显示为乱码，建议在微信开发者工具中确认文件编码与中文文案是否正常。
2. 首页 `onReady()` 和 `onShow()` 都会触发 `loadData()`，首次进入时可能出现两次加载；当前逻辑可正常工作，但如果后续接口变重，可以考虑加请求去重。
3. 置顶逻辑只有 `0/1`，多个置顶项之间按创建时间排序；如果需要手动调整置顶顺序，需要扩展排序字段。
4. 云端数据隔离依赖显式字段 `openid`；新增数据时必须继续写入该字段。
5. `storage.js` 暂未使用，后续可以选择删除、迁移为离线缓存，或在文档中明确为历史实现。
6. 首页转盘只展示前 10 条数据，这是当前业务规则，不是数据库限制。
