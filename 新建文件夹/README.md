# 星愿选课（课程口碑墙 · 星空版）

> 选课前的大众点评：搜一搜课程口碑，匿名评价得星星，看老师画像雷达图。

深蓝夜空 + 暖黄星光的单页 Web 应用，纯 HTML / CSS / 原生 JS，无需构建工具与后端，数据全部存在浏览器 localStorage。

## 本地运行

方式一（推荐）：直接用浏览器打开 `index.html` 即可。

方式二：起一个静态服务器（CDN 资源加载更稳定）：

```bash
# Python
python3 -m http.server 8080
# 然后访问 http://localhost:8080

# 或 Node.js
npx serve .
```

## 部署

### GitHub Pages

1. 新建仓库（如 `xingyuan-xuanke`），把本项目三个文件 + README 推上去。
2. 仓库 Settings → Pages → Source 选择 `main` 分支根目录。
3. 稍等片刻，访问 `https://<你的用户名>.github.io/xingyuan-xuanke/`。

### Vercel

1. 在 [vercel.com](https://vercel.com) 导入对应 GitHub 仓库。
2. Framework Preset 选 **Other**（纯静态，无需构建命令）。
3. Deploy 即可，之后每次 push 自动更新。

## 功能一览

| 功能  | 说明                                                     |
| --- | ------------------------------------------------------ |
| 搜   | 顶部搜索框实时过滤课程/老师；可按总分 / 评价数 / 星星数排序                      |
| 评   | 4 维度打星（给分高低、作业多少、点名松紧、讲课质量）+ 50 字短评 + 算术验证码，匿名发布得 1 颗星 |
| 看   | ECharts 雷达图「老师画像」+ 短评列表，支持保存图片发群                       |
| 送星  | 对他人评价送星，同一指纹对同一条评价仅一次，不能给自己送                           |
| 许愿墙 | 搜索无结果的课程自动进入「待补充老师」；可花 1 颗星投喂，投喂多的排前面                  |
| 称号  | 攒 3 / 5 / 10 颗星依次解锁「课程侦察兵 / 口碑达人 / 星愿合伙人」              |

## localStorage 数据结构

存储键共四个，均为 JSON 数组/对象：

```
xy_courses   Course[]    { id, courseName, teacherName, createdAt, searchCount }
xy_reviews   Review[]    { id, courseId, scoreGiving, scoreHomework,
                          scoreAttendance, scoreTeaching, comment,
                          fingerprint, stars, createdAt }
xy_wishes    Wish[]      { id, courseName, teacherName, starsFed, createdAt }
xy_localUser LocalUser   { fingerprint, totalStars, badges,
                          giftedReviewIds, fedWishIds }
```

- 课程按「课程名 + 老师名」聚合去重；雷达图由该课程下所有 Review 四个维度分别求平均得到。
- 浏览器指纹 = `navigator.userAgent + screen.width + 随机种子` 哈希生成，首次访问时写入。
- **星星是本地积分，换设备不保留。**

后期迁移 Supabase 时，把四个键对应改成四张表即可，字段一一对应。

## 替换示例数据

首次打开会自动写入 6 条示例评价（覆盖 3 门课）+ 2 条许愿：

- 修改示例内容：编辑 `app.js` 中的 `seedSampleData()` 函数。
- 不想要示例数据：点击页面「清空示例数据」按钮（清空后不再自动注入），或清除浏览器本站 localStorage 后把 `xy_seeded` 设为 `true`。

## 文件结构

```
xingyuan-xuanke/
├── index.html   # 页面结构（头部 / 列表 / 使用说明 / 许愿墙 / 弹层）
├── style.css    # 星空背景、卡片、响应式样式
├── app.js       # 数据模型、搜索、评价、雷达图、星星机制
└── README.md
```

## 技术说明

- ECharts 5（雷达图）、html2canvas（导出画像图片）均通过 CDN 引入，离线环境下这两个功能不可用，其余功能正常。
- 动画克制：仅 hover 过渡 0.2s 与背景星星轻微呼吸。
- 移动端优先：≤760px 单列布局，桌面端两列网格。
