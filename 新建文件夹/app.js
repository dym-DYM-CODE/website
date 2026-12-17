/* =====================================================
   星愿选课 · 星空版
   纯原生 JS，数据存 localStorage（换设备清零）
   数据模型：
     Course   { id, courseName, teacherName, createdAt, searchCount }
     Review   { id, courseId, scoreGiving, scoreHomework,
                scoreAttendance, scoreTeaching, comment,
                fingerprint, stars, createdAt }
     Wish     { id, courseName, teacherName, starsFed, createdAt }
     LocalUser{ fingerprint, totalStars, badges,
                giftedReviewIds, fedWishIds }
   localStorage 键：xy_courses / xy_reviews / xy_wishes / xy_localUser
   ===================================================== */

(function () {
  "use strict";

  /* ---------------- 存储层 ---------------- */
  const KEYS = {
    courses: "xy_courses",
    reviews: "xy_reviews",
    wishes: "xy_wishes",
    user: "xy_localUser",
  };

  const load = (key, fallback) => {
    try {
      const v = localStorage.getItem(key);
      return v ? JSON.parse(v) : fallback;
    } catch (e) {
      return fallback;
    }
  };
  const save = (key, val) => localStorage.setItem(key, JSON.stringify(val));

  const uid = () =>
    Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  /* ---------------- 浏览器指纹 ---------------- */
  // userAgent + 屏幕宽度 + 随机种子，首次生成后固定存于 localStorage
  function getFingerprint() {
    let user = load(KEYS.user, null);
    if (user && user.fingerprint) return user;

    const seed = Math.random().toString(36).slice(2, 10);
    const raw = navigator.userAgent + "|" + screen.width + "|" + seed;
    // 简单哈希成短指纹
    let h = 0;
    for (let i = 0; i < raw.length; i++) {
      h = (h * 31 + raw.charCodeAt(i)) >>> 0;
    }
    user = {
      fingerprint: "fp_" + h.toString(36),
      totalStars: 0,
      badges: [],
      giftedReviewIds: [],
      fedWishIds: [],
    };
    save(KEYS.user, user);
    return user;
  }

  const state = {
    user: getFingerprint(),
    courses: load(KEYS.courses, []),
    reviews: load(KEYS.reviews, []),
    wishes: load(KEYS.wishes, []),
    keyword: "",
    sort: "score",
  };

  const persistAll = () => {
    save(KEYS.user, state.user);
    save(KEYS.courses, state.courses);
    save(KEYS.reviews, state.reviews);
    save(KEYS.wishes, state.wishes);
  };

  /* ---------------- 示例数据 ---------------- */
  const SAMPLE_FP = "fp_sample_a"; // 示例评价的"他人"指纹

  function seedSampleData() {
    if (load("xy_seeded", false)) return;

    const c1 = { id: "c_demo1", courseName: "高等数学", teacherName: "王老师", createdAt: Date.now() - 86400000 * 3, searchCount: 12 };
    const c2 = { id: "c_demo2", courseName: "大学英语", teacherName: "李老师", createdAt: Date.now() - 86400000 * 2, searchCount: 9 };
    const c3 = { id: "c_demo3", courseName: "Python程序设计", teacherName: "陈老师", createdAt: Date.now() - 86400000, searchCount: 6 };

    const mk = (courseId, g, h, a, t, comment) => ({
      id: uid(),
      courseId,
      scoreGiving: g, scoreHomework: h, scoreAttendance: a, scoreTeaching: t,
      comment,
      fingerprint: SAMPLE_FP,
      stars: Math.floor(Math.random() * 5) + 1,
      createdAt: Date.now() - Math.floor(Math.random() * 3) * 86400000,
    });

    state.courses = [c1, c2, c3];
    state.reviews = [
      mk("c_demo1", 5, 3, 4, 4, "给分超好，期末画重点，强推！"),
      mk("c_demo1", 4, 2, 5, 5, "讲得细致，就是作业有点多。"),
      mk("c_demo1", 5, 4, 3, 4, "人很好，考试 friendly。"),
      mk("c_demo2", 3, 5, 5, 3, "基本不点名，作业少，适合刷分。"),
      mk("c_demo2", 4, 4, 4, 5, "口语练习多，课堂氛围好。"),
      mk("c_demo3", 4, 4, 4, 5, "代码讲得清楚，跟做就能会。"),
    ];
    state.wishes = [
      { id: uid(), courseName: "线性代数", teacherName: "赵老师", starsFed: 3, createdAt: Date.now() - 86400000 },
      { id: uid(), courseName: "概率论与数理统计", teacherName: "待补充", starsFed: 1, createdAt: Date.now() - 3600000 },
    ];
    save("xy_seeded", true);
    persistAll();
  }

  /* ---------------- DOM 快捷方式 ---------------- */
  const $ = (sel) => document.querySelector(sel);
  const el = {
    totalStars: $("#totalStars"),
    badges: $("#badges"),
    searchInput: $("#searchInput"),
    sortSelect: $("#sortSelect"),
    courseList: $("#courseList"),
    wishList: $("#wishList"),
    openReviewBtn: $("#openReviewBtn"),
    clearDemoBtn: $("#clearDemoBtn"),
    reviewModal: $("#reviewModal"),
    reviewForm: $("#reviewForm"),
    courseNameInput: $("#courseNameInput"),
    teacherNameInput: $("#teacherNameInput"),
    commentInput: $("#commentInput"),
    charNow: $("#charNow"),
    rateGroup: $("#rateGroup"),
    captchaQuestion: $("#captchaQuestion"),
    captchaInput: $("#captchaInput"),
    detailModal: $("#detailModal"),
    detailTitle: $("#detailTitle"),
    detailReviewList: $("#detailReviewList"),
    radarChart: $("#radarChart"),
    radarSummary: $("#radarSummary"),
    saveRadarBtn: $("#saveRadarBtn"),
    toast: $("#toast"),
  };

  /* ---------------- Toast ---------------- */
  let toastTimer = null;
  function toast(msg, type) {
    el.toast.textContent = msg;
    el.toast.className = "toast" + (type ? " " + type : "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.add("hidden"), 2200);
  }

  /* ---------------- 聚合计算 ---------------- */
  // 计算某课程聚合信息：平均总分、评价数、星星总数
  function courseStats(courseId) {
    const list = state.reviews.filter((r) => r.courseId === courseId);
    if (!list.length) {
      return { avg: 0, reviewCount: 0, starCount: 0, dims: null };
    }
    const dims = { giving: 0, homework: 0, attendance: 0, teaching: 0 };
    let starCount = 0;
    list.forEach((r) => {
      dims.giving += r.scoreGiving;
      dims.homework += r.scoreHomework;
      dims.attendance += r.scoreAttendance;
      dims.teaching += r.scoreTeaching;
      starCount += r.stars || 0;
    });
    const n = list.length;
    dims.giving /= n; dims.homework /= n; dims.attendance /= n; dims.teaching /= n;
    const avg =
      (dims.giving + dims.homework + dims.attendance + dims.teaching) / 4;
    return {
      avg: Math.round(avg * 10) / 10,
      reviewCount: n,
      starCount,
      dims,
    };
  }

  /* ---------------- 头部：星星数 + 徽章 ---------------- */
  const BADGES = [
    { at: 3, name: "课程侦察兵" },
    { at: 5, name: "口碑达人" },
    { at: 10, name: "星愿合伙人" },
  ];

  function renderUser() {
    el.totalStars.textContent = state.user.totalStars;
    // 称号徽章
    state.user.badges = BADGES.filter((b) => state.user.totalStars >= b.at).map((b) => b.name);
    save(KEYS.user, state.user);
    el.badges.innerHTML = state.user.badges
      .map((b) => `<span class="badge">★ ${b}</span>`)
      .join("");
  }

  function addStars(n) {
    state.user.totalStars += n;
    const before = state.user.badges.length;
    renderUser();
    const after = state.user.badges.length;
    if (after > before) {
      toast(`🎉 解锁称号「${state.user.badges[after - 1]}」！`, "good");
    }
  }

  /* ---------------- 课程列表 ---------------- */
  const sorters = {
    score: (a, b) => b.stats.avg - a.stats.avg,
    reviews: (a, b) => b.stats.reviewCount - a.stats.reviewCount,
    stars: (a, b) => b.stats.starCount - a.stats.starCount,
  };

  function renderCourseList() {
    const kw = state.keyword.trim().toLowerCase();
    let rows = state.courses
      .map((c) => ({ course: c, stats: courseStats(c.id) }))
      .filter(
        ({ course }) =>
          !kw ||
          course.courseName.toLowerCase().includes(kw) ||
          course.teacherName.toLowerCase().includes(kw)
      );
    rows.sort(sorters[state.sort] || sorters.score);

    if (!rows.length) {
      el.courseList.innerHTML =
        '<div class="empty-tip">没有找到相关课程 —— 它已进入「待补充老师」清单，欢迎投喂或补充一条评价 ✨</div>';
      return;
    }

    el.courseList.innerHTML = rows
      .map(({ course, stats }) => {
        const full = "★★★★★";
        const solid = Math.round(stats.avg);
        const stars = full.slice(0, solid) + "☆☆☆☆☆".slice(0, 5 - solid);
        return `
        <div class="course-card">
          <div class="course-top">
            <div>
              <div class="course-name">${escapeHtml(course.courseName)}</div>
              <div class="teacher-name">${escapeHtml(course.teacherName)}</div>
            </div>
            <div class="avg-score">
              <b>${stats.avg.toFixed(1)}</b>
              <span>平均总分</span>
            </div>
          </div>
          <div class="avg-stars">${stars}</div>
          <div class="course-meta">
            <span>💬 ${stats.reviewCount} 条评价</span>
            <span class="meta-stars">★ ${stats.starCount} 颗星</span>
          </div>
          <div class="course-actions">
            <button class="btn btn-primary btn-sm" data-detail="${course.id}">查看画像</button>
          </div>
        </div>`;
      })
      .join("");
  }

  /* ---------------- 许愿墙 ---------------- */
  function renderWishes() {
    const list = [...state.wishes].sort((a, b) => b.starsFed - a.starsFed);
    if (!list.length) {
      el.wishList.innerHTML =
        '<div class="wish-empty">暂无许愿 ～ 搜索一门还没有评价的课，它就会出现在这里</div>';
      return;
    }
    el.wishList.innerHTML = list
      .map((w) => {
        const fed = state.user.fedWishIds.includes(w.id);
        return `
        <div class="wish-item">
          <div class="wish-info">
            <div class="wish-name">${escapeHtml(w.courseName)} · ${escapeHtml(w.teacherName)}</div>
            <div class="wish-sub">已被投喂 <span class="fed-count">${w.starsFed}</span> 颗星 · 等你来补充</div>
          </div>
          <button class="btn-gift" data-feed="${w.id}" ${fed ? "disabled" : ""}>
            ${fed ? "已投喂 ★" : "投喂 ★1（我也想知道）"}
          </button>
        </div>`;
      })
      .join("");
  }

  /* ---------------- 搜索：实时过滤 + 无结果记入许愿墙 ---------------- */
  let searchTimer = null;

  function onSearch() {
    state.keyword = el.searchInput.value;
    renderCourseList();

    // 防抖：无结果时自动记一笔到许愿墙
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      const kw = state.keyword.trim();
      if (kw.length < 2) return;
      const kwLower = kw.toLowerCase();
      const hit =
        state.courses.some(
          (c) =>
            c.courseName.toLowerCase().includes(kwLower) ||
            c.teacherName.toLowerCase().includes(kwLower)
        ) ||
        state.wishes.some(
          (w) =>
            w.courseName.toLowerCase().includes(kwLower) ||
            w.teacherName.toLowerCase().includes(kwLower)
        );
      if (!hit) {
        state.wishes.push({
          id: uid(),
          courseName: kw,
          teacherName: "待补充",
          starsFed: 0,
          createdAt: Date.now(),
        });
        save(KEYS.wishes, state.wishes);
        renderWishes();
        toast(`「${kw}」已加入待补充清单，投喂 ★ 让它更快被补充`);
      }
    }, 600);
  }

  /* ---------------- 评价表单 ---------------- */
  const rateState = { scoreGiving: 0, scoreHomework: 0, scoreAttendance: 0, scoreTeaching: 0 };

  function buildRateStars() {
    el.rateGroup.querySelectorAll(".rate-item").forEach((item) => {
      const key = item.dataset.key;
      const box = item.querySelector(".rate-stars");
      box.innerHTML = "";
      for (let i = 1; i <= 5; i++) {
        const s = document.createElement("span");
        s.className = "rate-star";
        s.textContent = "★";
        s.dataset.val = i;
        s.addEventListener("click", () => {
          rateState[key] = i;
          item.querySelectorAll(".rate-star").forEach((st, idx) => {
            st.classList.toggle("on", idx < i);
          });
          item.querySelector(".rate-val").textContent = i;
        });
        box.appendChild(s);
      }
    });
  }

  function resetRateStars() {
    Object.keys(rateState).forEach((k) => (rateState[k] = 0));
    el.rateGroup.querySelectorAll(".rate-item").forEach((item) => {
      item.querySelectorAll(".rate-star").forEach((st) => st.classList.remove("on"));
      item.querySelector(".rate-val").textContent = "0";
    });
  }

  // 算术验证码
  let captchaAnswer = 0;
  function refreshCaptcha() {
    const a = 1 + Math.floor(Math.random() * 9);
    const b = 1 + Math.floor(Math.random() * 9);
    captchaAnswer = a + b;
    el.captchaQuestion.textContent = `${a} + ${b} = ?`;
    el.captchaInput.value = "";
  }

  function openReviewModal() {
    el.reviewModal.classList.remove("hidden");
    refreshCaptcha();
  }
  function closeModal(id) {
    document.getElementById(id).classList.add("hidden");
    if (id === "detailModal" && chart) {
      chart.dispose();
      chart = null;
    }
  }

  // 提交评价
  el.reviewForm.addEventListener("submit", (e) => {
    e.preventDefault();

    const courseName = el.courseNameInput.value.trim();
    const teacherName = el.teacherNameInput.value.trim();
    if (!courseName || !teacherName) return toast("请填写课程名和老师名", "warn");

    // 四个维度都必须打分
    if (Object.values(rateState).some((v) => v === 0)) {
      return toast("请给四个维度都打分（1–5 星）", "warn");
    }

    // 验证码
    if (Number(el.captchaInput.value) !== captchaAnswer) {
      refreshCaptcha();
      return toast("算术验证不对，再试一次", "warn");
    }

    // 同一指纹对同一课程只能评一次（按课程名+老师名聚合）
    const key = courseName + "|" + teacherName;
    let course = state.courses.find(
      (c) => c.courseName + "|" + c.teacherName === key
    );
    if (
      course &&
      state.reviews.some(
        (r) => r.courseId === course.id && r.fingerprint === state.user.fingerprint
      )
    ) {
      return toast("你已经评过这门课啦", "warn");
    }

    // 复用或新建课程
    if (!course) {
      course = {
        id: uid(),
        courseName,
        teacherName,
        createdAt: Date.now(),
        searchCount: 0,
      };
      state.courses.push(course);
    }

    // 新评价
    state.reviews.push({
      id: uid(),
      courseId: course.id,
      scoreGiving: rateState.scoreGiving,
      scoreHomework: rateState.scoreHomework,
      scoreAttendance: rateState.scoreAttendance,
      scoreTeaching: rateState.scoreTeaching,
      comment: el.commentInput.value.trim(),
      fingerprint: state.user.fingerprint,
      stars: 0,
      createdAt: Date.now(),
    });

    // 发布得 1 颗星
    addStars(1);
    persistAll();

    // 移除对应的许愿（已被补充）：课程名匹配即视为补上了
    state.wishes = state.wishes.filter((w) => w.courseName !== courseName);
    save(KEYS.wishes, state.wishes);

    // 重置表单
    el.reviewForm.reset();
    resetRateStars();
    el.charNow.textContent = "0";
    closeModal("reviewModal");

    renderAll();
    toast("发布成功！获得 1 颗星 ⭐", "good");
  });

  // 短评字数统计
  el.commentInput.addEventListener("input", () => {
    el.charNow.textContent = el.commentInput.value.length;
  });

  /* ---------------- 课程详情（雷达图） ---------------- */
  let chart = null;

  function openDetail(courseId) {
    const course = state.courses.find((c) => c.id === courseId);
    if (!course) return;

    const stats = courseStats(courseId);
    el.detailTitle.textContent = `${course.courseName} · ${course.teacherName}`;
    el.radarSummary.innerHTML = `
      <span>平均总分 <b>${stats.avg.toFixed(1)}</b></span>
      <span>评价 <b>${stats.reviewCount}</b> 条</span>
      <span>累计 <b>${stats.starCount}</b> 颗星</span>`;

    // 短评列表
    const list = state.reviews
      .filter((r) => r.courseId === courseId)
      .sort((a, b) => b.createdAt - a.createdAt);
    el.detailReviewList.innerHTML = list
      .map((r) => {
        const mine = r.fingerprint === state.user.fingerprint;
        const gifted = state.user.giftedReviewIds.includes(r.id);
        return `
        <div class="review-card ${mine ? "mine" : ""}">
          <div class="review-head">
            <span class="review-user">${mine ? "我的评价" : "匿名同学"}</span>
            <button class="btn-gift" data-gift="${r.id}" ${mine || gifted ? "disabled" : ""}>
              ${mine ? "自己的评价" : gifted ? "已送星 ★" : "送星 ★"}
            </button>
          </div>
          <div class="review-stars">${"★".repeat(4)}</div>
          ${
            r.comment
              ? `<div class="review-comment">${escapeHtml(r.comment)}</div>`
              : ""
          }
        </div>`;
      })
      .join("");

    el.detailModal.classList.remove("hidden");

    // 弹层可见后再初始化 ECharts
    requestAnimationFrame(() => {
      if (chart) chart.dispose();
      chart = echarts.init(el.radarChart);
      chart.setOption({
        backgroundColor: "transparent",
        title: {
          text: "老师画像",
          left: "center",
          top: 0,
          textStyle: { fontSize: 14, color: "#1F2937", fontWeight: 600 },
        },
        radar: {
          indicator: [
            { name: "给分", max: 5 },
            { name: "作业少", max: 5 },
            { name: "不点名", max: 5 },
            { name: "讲得好", max: 5 },
          ],
          radius: "62%",
          center: ["50%", "56%"],
          axisName: { color: "#374151", fontSize: 12 },
          splitArea: { areaStyle: { color: ["#FFFFFF", "#F5F8FF"] } },
          splitLine: { lineStyle: { color: "#DCE5F5" } },
          axisLine: { lineStyle: { color: "#DCE5F5" } },
        },
        series: [
          {
            type: "radar",
            data: [
              {
                value: [
                  stats.dims.giving,
                  stats.dims.homework,
                  stats.dims.attendance,
                  stats.dims.teaching,
                ],
                name: "聚合平均",
                symbolSize: 5,
                lineStyle: { color: "#2F6BFF", width: 2.5 },
                itemStyle: { color: "#2F6BFF" },
                areaStyle: { color: "rgba(47, 107, 255, 0.22)" },
              },
            ],
          },
        ],
      });
      window.addEventListener("resize", resizeChart);
    });
  }

  function resizeChart() {
    if (chart) chart.resize();
  }

  // 保存画像图片（html2canvas 截取雷达图区域）
  el.saveRadarBtn.addEventListener("click", () => {
    const zone = document.getElementById("radarZone");
    html2canvas(zone, { backgroundColor: "#FFFFFF", scale: 2 })
      .then((canvas) => {
        const a = document.createElement("a");
        a.download =
          (el.detailTitle.textContent.replace(/[\\/:*?"<>|]/g, "_") || "老师画像") + ".png";
        a.href = canvas.toDataURL("image/png");
        a.click();
        toast("画像图片已保存，快发到群里吧 📷", "good");
      })
      .catch(() => toast("保存失败，请重试", "warn"));
  });

  /* ---------------- 送星 / 投喂（事件委托） ---------------- */
  document.addEventListener("click", (e) => {
    const detailBtn = e.target.closest("[data-detail]");
    if (detailBtn) return openDetail(detailBtn.dataset.detail);

    const giftBtn = e.target.closest("[data-gift]");
    if (giftBtn) {
      const reviewId = giftBtn.dataset.gift;
      const review = state.reviews.find((r) => r.id === reviewId);
      if (!review) return;
      if (review.fingerprint === state.user.fingerprint) {
        return toast("不能给自己的评价送星哦", "warn");
      }
      if (state.user.giftedReviewIds.includes(reviewId)) {
        return toast("这条评价你已经送过星啦", "warn");
      }
      state.user.giftedReviewIds.push(reviewId);
      review.stars = (review.stars || 0) + 1;
      persistAll();
      giftBtn.disabled = true;
      giftBtn.textContent = "已送星 ★";
      toast("已送出 1 颗星 ⭐ 感谢你点亮同学的评价", "good");
      // 刷新详情里的统计数字
      const courseId = review.courseId;
      renderCourseList();
      if (!el.detailModal.classList.contains("hidden")) {
        // 更新详情统计
        const stats = courseStats(courseId);
        el.radarSummary.querySelector("span:last-child b").textContent = stats.starCount;
      }
      return;
    }

    const feedBtn = e.target.closest("[data-feed]");
    if (feedBtn) {
      const wishId = feedBtn.dataset.feed;
      if (state.user.fedWishIds.includes(wishId)) {
        return toast("这条许愿你已经投喂过啦", "warn");
      }
      if (state.user.totalStars < 1) {
        return toast("星星不够啦 —— 发布一条评价就能获得 1 颗星", "warn");
      }
      const wish = state.wishes.find((w) => w.id === wishId);
      if (!wish) return;
      state.user.totalStars -= 1;
      state.user.fedWishIds.push(wishId);
      wish.starsFed += 1;
      persistAll();
      renderUser();
      renderWishes();
      toast("投喂成功！已消耗 1 颗星 🕯️", "good");
    }
  });

  /* ---------------- 弹层关闭 ---------------- */
  document.addEventListener("click", (e) => {
    const closer = e.target.closest("[data-close]");
    if (closer) closeModal(closer.dataset.close);
  });
  el.openReviewBtn.addEventListener("click", openReviewModal);

  /* ---------------- 清空示例数据 ---------------- */
  el.clearDemoBtn.addEventListener("click", () => {
    if (!confirm("确定清空全部示例评价与许愿吗？你的星星和徽章也会一并清零。")) return;
    state.courses = [];
    state.reviews = [];
    state.wishes = [];
    state.user.totalStars = 0;
    state.user.badges = [];
    state.user.giftedReviewIds = [];
    state.user.fedWishIds = [];
    persistAll();
    save("xy_seeded", true); // 不再重新注入示例
    renderAll();
    toast("已清空示例数据，可以开始真实的评价之旅了", "good");
  });

  /* ---------------- 工具：HTML 转义 ---------------- */
  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* ---------------- 总渲染 ---------------- */
  function renderAll() {
    renderUser();
    renderCourseList();
    renderWishes();
  }

  /* ---------------- 初始化 ---------------- */
  seedSampleData();
  buildRateStars();
  renderAll();

  el.searchInput.addEventListener("input", onSearch);
  el.sortSelect.addEventListener("change", () => {
    state.sort = el.sortSelect.value;
    renderCourseList();
  });
})();
