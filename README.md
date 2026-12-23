# Codex Aeronautica · 展翼航模社 3D 互动门户与气动工具台

[![Live Demo](https://img.shields.io/badge/Live_Demo-okeydokey.online-8a531e?style=flat-square&logo=googlechrome&logoColor=white)](http://www.okeydokey.online/)
[![React](https://img.shields.io/badge/React-18.3-61dafb?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Three.js](https://img.shields.io/badge/Three.js-0.187-000000?style=flat-square&logo=threedotjs&logoColor=white)](https://threejs.org/)
[![Vite](https://img.shields.io/badge/Vite-6.1-646cff?style=flat-square&logo=vite&logoColor=white)](https://vite.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-3f4a36?style=flat-square)](./LICENSE)

> 达芬奇《论鸟的飞行》古籍羊皮手稿视觉 × Three.js 实时 3D 航空故事线 × 迷你风洞与参数化翼肋工程实验室  
> *A Da Vinci manuscript-inspired 3D interactive aviation portal featuring a WebGL historical aircraft timeline, real-time 3D mini wind tunnel, parametric wing rib builder, and RC aerodynamics calculators.*

![Codex Aeronautica 3D 航空故事线预览](./docs/preview/aviation-story-3d.png)

---

## 核心特性 · Features

1. **达芬奇羊皮手稿 3D 航空故事线主页（`Home.tsx` / `AviationStory3D.tsx`）**
   - **古籍开卷入场动画（`CodexIntroOverlay.tsx`）**：鹅毛笔铁胆墨线实时勾勒 `NACA 2412` 翼型与 25% MAC 升力矢量，双页 3D 透视对开并通过 FLIP 坐标平滑落位到首页卡片。
   - **单一 WebGL 吸顶共享 3D 舞台**：随页面滚动丝滑切换五代经典飞行器（`1903` 莱特飞行者一号 → `1935` 悬臂单翼 → `1968` 喷气后掠翼客机 → `2005` 无尾飞翼 → `2026` 实测 KT-KFm2 航模），支持 360° 惯性拖拽、结构炸开拆解与手稿铁胆墨线 X-Ray 透视模式。
2. **实时 3D 迷你风洞实验室（`WindTunnel3D.tsx` / `tunnel-flow.ts`）**
   - 可调攻角、来流风速与机型切换，实时可视化流场烟带、升阻力响应与翼尖涡流。
3. **航模工程计算与 3D 展示台（`Showroom3D.tsx` / `WingRibs3D.tsx` / `Airfoil.tsx`）**
   - **参数化 3D 半翼骨架**：实时调节 NACA / `.dat` 翼型、翼展与翼肋数量，生成带碳管主梁与半透明蒙皮的 3D 机翼结构。
   - **3D 机型展示台**：支持部件点击工程标注、无级拆解滑块、CG/MAC 标尺显示以及拖入本地 `.glb` 模型预览。
   - **气动与配平工具台**：翼型几何与气动曲线分析、重心/MAC 与推重比计算。
4. **2D 涂装工坊与飞行乐园（`PaintStudio2D.tsx` / `Playground.tsx`）**
   - 内置教练机、飞翼、滑翔机、特技机涂装设计与趣味空气动力学小实验。
5. **社团账房与影像画廊前端（`InvoiceAdmin.tsx` / `GalleryPage.tsx`）**
   - 配套可选后端接口，支持电子发票 PDF 批量拖入核对、重复票拦截与 Excel 报表导出前端界面。

---

## 技术栈 · Tech Stack

- **框架与构建**：React 18 + TypeScript + Vite 6（`vendor-three` / `vendor-motion` 独立拆包与按需懒加载）
- **3D 与动效**：Three.js + Framer Motion + 自定义 WebGL / SVG 动画编排
- **样式体系**：Tailwind CSS + 作用域隔离的古籍羊皮纸 / 暗色工程工作台双主题

---

## 本地运行 · Quick Start

```bash
# 1. 安装依赖
npm install

# 2. 启动本地开发服务器
npm run dev

# 3. 类型检查与生产构建
npm run build
```

如需接入自建 Umami 访问统计，可复制 `.env.example` 为 `.env.production` 并填入你的统计脚本地址与站点 ID。

---

## 开源协议 · License

本项目基于 [MIT License](./LICENSE) 开源。
