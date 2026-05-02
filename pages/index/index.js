const { listItems, listWheelItems } = require("../../utils/wheel-db");

const GRADIENTS = [
  ["#6f1714", "#b94231"],
  ["#d7a84c", "#f3d978"],
  ["#3f0d0b", "#811c16"],
  ["#18472f", "#6f8a5a"],
  ["#8a211a", "#c35a42"],
  ["#ead09a", "#b98736"],
  ["#5a120f", "#9c2a20"],
  ["#f1d989", "#c9963d"],
  ["#741619", "#bd2f2d"],
  ["#234236", "#7c9270"]
];

Page({
  data: {
    wheelSize: 320,
    baseSize: 360,
    pointerSize: 330,
    wheelImagePath: "",
    segments: [],
    totalCount: 0,
    pinnedCount: 0,
    selectedFood: "",
    resultTip: "转盘会从你的私有云端数据里读取前 10 条。",
    spinning: false,
    rotationDeg: 0,
    spinDuration: 5000,
    loading: true
  },

  onShow() {
    this.loadData();
  },

  onReady() {
    const info = wx.getSystemInfoSync();
    const baseSize = Math.min(info.windowWidth - 28, 380);
    const wheelSize = Math.round(baseSize * 0.72);
    const pointerSize = Math.round(baseSize * 0.86);
    this.setData({ baseSize, wheelSize, pointerSize }, () => {
      this.loadData();
    });
    this.currentRotation = 0;
    this.spinTimer = null;
  },

  onUnload() {
    this.clearSpinTimer();
  },

  async loadData() {
    if (!this.data.wheelSize) {
      return;
    }

    try {
      this.setData({ loading: true });
      const app = getApp();
      const openid = await app.ensureOpenid();
      const [summary, wheelItems] = await Promise.all([
        listItems(openid, 1, 1),
        listWheelItems(openid, 10)
      ]);

      this.setData({
        segments: this.buildSegments(wheelItems),
        wheelImagePath: "",
        totalCount: summary.total,
        pinnedCount: summary.pinnedTotal,
        loading: false,
        resultTip: wheelItems.length
          ? "前 2 秒高速旋转，后 3 秒会按阻尼曲线自然减速。"
          : "你还没有自己的数据，请先去管理页添加。"
      }, () => {
        this.drawWheelCanvas();
      });
    } catch (error) {
      console.error("loadData failed", error);
      this.setData({
        loading: false,
        segments: [],
        totalCount: 0,
        pinnedCount: 0,
        resultTip: "云端数据加载失败，请检查云开发环境后重试。"
      });
    }
  },

  buildSegments(items) {
    if (!items.length) {
      return [];
    }

    const count = items.length;
    const sliceAngle = 360 / count;
    const skewDeg = 90 - sliceAngle;
    const outerLabelRadius = Math.round(this.data.wheelSize * 0.38);

    // 使用 skew 扇区 + 径向文字排版，做出更接近真实转盘的视觉。
    return items.map((item, index) => {
      const colors = GRADIENTS[index % GRADIENTS.length];
      const chars = this.buildRadialChars(item.name, index, sliceAngle, outerLabelRadius);
      return {
        ...item,
        top: item.top || 0,
        colors,
        sliceStyle: `transform: rotate(${index * sliceAngle}deg) skewY(-${skewDeg}deg); transform-origin: 0 100%;`,
        fillStyle: `background: linear-gradient(135deg, ${colors[0]}, ${colors[1]});`,
        chars
      };
    });
  },

  buildRadialChars(text, index, sliceAngle, outerRadius) {
    const chars = String(text || "").slice(0, 8).split("");
    const centerAngle = index * sliceAngle + sliceAngle / 2;
    const innerRadius = Math.round(this.data.wheelSize * 0.18);
    const step = chars.length > 1 ? (outerRadius - innerRadius) / (chars.length - 1) : 0;

    return chars.map((char, charIndex) => {
      const radius = outerRadius - charIndex * step;
      return {
        text: char,
        style: `transform: translate(-50%, -50%) rotate(${centerAngle}deg) translateY(-${radius}px);`
      };
    });
  },

  drawWheelCanvas() {
    const segments = this.data.segments;
    if (!segments.length) {
      return;
    }

    const query = wx.createSelectorQuery().in(this);
    query.select("#wheelCanvas")
      .fields({ node: true, size: true })
      .exec((res) => {
        const canvasInfo = res && res[0];
        if (!canvasInfo || !canvasInfo.node) {
          return;
        }

        const canvas = canvasInfo.node;
        const ctx = canvas.getContext("2d");
        const dpr = wx.getSystemInfoSync().pixelRatio || 1;
        const cssSize = this.data.wheelSize;
        const size = Math.round(cssSize * dpr);
        canvas.width = size;
        canvas.height = size;
        ctx.scale(dpr, dpr);

        this.paintWheel(ctx, cssSize, segments);

        wx.canvasToTempFilePath({
          canvas,
          width: cssSize,
          height: cssSize,
          destWidth: size,
          destHeight: size,
          success: (result) => {
            this.setData({ wheelImagePath: result.tempFilePath });
          },
          fail: (error) => {
            console.error("canvasToTempFilePath failed", error);
          }
        });
      });
  },

  paintWheel(ctx, size, segments) {
    const center = size / 2;
    const radius = size * 0.5;
    const outerRadius = radius * 0.985;
    const innerHubRadius = radius * 0.22;
    const count = segments.length;
    const slice = (Math.PI * 2) / count;
    const startOffset = -Math.PI / 2;

    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    ctx.arc(center, center, outerRadius, 0, Math.PI * 2);
    ctx.clip();

    segments.forEach((segment, index) => {
      const start = startOffset + index * slice;
      const end = start + slice;
      const colors = segment.colors || GRADIENTS[index % GRADIENTS.length];
      const gradient = ctx.createRadialGradient(center, center, innerHubRadius, center, center, outerRadius);
      gradient.addColorStop(0, this.mixColor(colors[0], "#2b0907", 0.18));
      gradient.addColorStop(0.58, colors[0]);
      gradient.addColorStop(1, colors[1]);

      ctx.beginPath();
      ctx.moveTo(center, center);
      ctx.arc(center, center, outerRadius, start, end);
      ctx.closePath();
      ctx.fillStyle = gradient;
      ctx.fill();

      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.strokeStyle = "#3b0c08";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(center, center);
      ctx.lineTo(center + Math.cos(start) * outerRadius, center + Math.sin(start) * outerRadius);
      ctx.stroke();
      ctx.restore();
    });

    this.drawWheelLighting(ctx, size, center, outerRadius);
    this.drawWheelText(ctx, size, center, outerRadius, segments, slice, startOffset);

    ctx.restore();
    this.drawWheelRings(ctx, center, outerRadius, innerHubRadius);
  },

  drawWheelLighting(ctx, size, center, outerRadius) {
    const topGlow = ctx.createLinearGradient(0, 0, 0, size);
    topGlow.addColorStop(0, "rgba(255, 236, 186, 0.38)");
    topGlow.addColorStop(0.32, "rgba(255, 226, 160, 0.13)");
    topGlow.addColorStop(0.68, "rgba(57, 8, 6, 0.08)");
    topGlow.addColorStop(1, "rgba(22, 3, 3, 0.36)");
    ctx.fillStyle = topGlow;
    ctx.fillRect(0, 0, size, size);

    const vignette = ctx.createRadialGradient(center, center, outerRadius * 0.35, center, center, outerRadius);
    vignette.addColorStop(0, "rgba(255, 255, 255, 0)");
    vignette.addColorStop(0.72, "rgba(255, 255, 255, 0)");
    vignette.addColorStop(1, "rgba(35, 5, 3, 0.44)");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, size, size);

    ctx.save();
    ctx.globalAlpha = 0.34;
    ctx.translate(center * 0.78, center * 0.62);
    ctx.rotate(-0.18);
    ctx.scale(1, 0.3);
    ctx.beginPath();
    ctx.arc(0, 0, outerRadius * 0.62, 0, Math.PI * 2);
    const shine = ctx.createLinearGradient(0, center * 0.42, 0, center * 0.82);
    shine.addColorStop(0, "rgba(255, 255, 255, 0.34)");
    shine.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = shine;
    ctx.fill();
    ctx.restore();
  },

  drawWheelText(ctx, size, center, outerRadius, segments, slice, startOffset) {
    const maxChars = 8;
    const outerTextRadius = outerRadius * 0.72;
    const innerTextRadius = outerRadius * 0.38;
    const fontSize = Math.max(13, Math.round(size * 0.045));

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `800 ${fontSize}px sans-serif`;

    segments.forEach((segment, index) => {
      const text = String(segment.name || "").slice(0, maxChars);
      const chars = text.split("");
      const angle = startOffset + index * slice + slice / 2;
      const step = chars.length > 1 ? (outerTextRadius - innerTextRadius) / (chars.length - 1) : 0;

      chars.forEach((char, charIndex) => {
        const radius = outerTextRadius - charIndex * step;
        const x = center + Math.cos(angle) * radius;
        const y = center + Math.sin(angle) * radius;

        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle + Math.PI / 2);

        ctx.lineWidth = 2;
        ctx.strokeStyle = "rgba(68, 58, 46, 0.58)";
        ctx.strokeText(char, 1.2, 1.6);
        ctx.fillStyle = "#f5f7f6";
        ctx.fillText(char, 0, 0);
        ctx.fillStyle = "rgba(255, 255, 255, 0.75)";
        ctx.fillText(char, -0.7, -0.8);
        ctx.fillStyle = "rgba(112, 98, 82, 0.42)";
        ctx.fillText(char, 0.9, 1.1);
        ctx.restore();
      });
    });
  },

  drawWheelRings(ctx, center, outerRadius, innerHubRadius) {
    ctx.save();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(255, 220, 128, 0.72)";
    ctx.beginPath();
    ctx.arc(center, center, outerRadius - 2, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 8;
    ctx.strokeStyle = "rgba(51, 9, 6, 0.32)";
    ctx.beginPath();
    ctx.arc(center, center, outerRadius - 8, 0, Math.PI * 2);
    ctx.stroke();

    const hubGlow = ctx.createRadialGradient(center, center, innerHubRadius * 0.2, center, center, innerHubRadius);
    hubGlow.addColorStop(0, "rgba(255, 241, 177, 0.2)");
    hubGlow.addColorStop(0.7, "rgba(104, 34, 11, 0.12)");
    hubGlow.addColorStop(1, "rgba(31, 7, 3, 0.46)");
    ctx.fillStyle = hubGlow;
    ctx.beginPath();
    ctx.arc(center, center, innerHubRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  },

  mixColor(colorA, colorB, weight) {
    const parse = (hex) => {
      const normalized = hex.replace("#", "");
      return [
        parseInt(normalized.slice(0, 2), 16),
        parseInt(normalized.slice(2, 4), 16),
        parseInt(normalized.slice(4, 6), 16)
      ];
    };
    const a = parse(colorA);
    const b = parse(colorB);
    const mixed = a.map((value, index) => Math.round(value * (1 - weight) + b[index] * weight));
    return `rgb(${mixed[0]}, ${mixed[1]}, ${mixed[2]})`;
  },

  startSpin() {
    const segments = this.data.segments;
    if (this.data.spinning || !segments.length || this.data.loading) {
      return;
    }

    const segmentAngle = 360 / segments.length;
    const targetIndex = Math.floor(Math.random() * segments.length);
    const duration = 5000;
    const extraTurns = 8;
    const targetCenter = targetIndex * segmentAngle + segmentAngle / 2;
    const finalRotation = 360 - targetCenter;
    const currentNormalized = this.normalizeAngle(this.currentRotation || 0);
    const delta = this.normalizeAngle(finalRotation - currentNormalized);
    const totalRotation = (this.currentRotation || 0) + extraTurns * 360 + delta;

    // 总时长固定 5 秒，依赖 CSS cubic-bezier 完成“前快后慢”的机械阻尼感。
    this.targetFood = segments[targetIndex];
    this.currentRotation = totalRotation;

    this.setData({
      spinning: true,
      selectedFood: "",
      resultTip: "前 2 秒高速旋转，后 3 秒会按阻尼曲线平滑减速...",
      spinDuration: duration,
      rotationDeg: totalRotation
    });

    this.clearSpinTimer();
    this.spinTimer = setTimeout(() => {
      this.finishSpin();
    }, duration + 60);
  },

  finishSpin() {
    this.clearSpinTimer();
    const selectedFood = this.targetFood ? this.targetFood.name : "";
    this.setData({
      spinning: false,
      selectedFood,
      resultTip: selectedFood ? `本次抽中：${selectedFood}` : "请重新开始抽取。"
    });

    if (selectedFood) {
      wx.showModal({
        title: "抽取结果",
        content: `恭喜抽中：${selectedFood}`,
        showCancel: false,
        confirmText: "知道了"
      });
    }
  },

  clearSpinTimer() {
    if (this.spinTimer) {
      clearTimeout(this.spinTimer);
      this.spinTimer = null;
    }
  },

  goManage() {
    wx.navigateTo({
      url: "/pages/manage/manage"
    });
  },

  normalizeAngle(angle) {
    return ((angle % 360) + 360) % 360;
  }
});
