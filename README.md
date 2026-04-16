# GnomeIsle

一个 GNOME 50 Shell 扩展，用三岛式交互条替代系统顶部面板。

## 特性

- 三岛布局：左侧（指标槽）、中间（自适应面板）、右侧（系统状态入口）
- 时钟状态显示
- 播放媒体时通过 MPRIS 显示曲目信息
- 流畅的过渡动画
- 启用/禁用时自动隐藏/恢复原面板
- 支持扩展设置：背景透明度、黑白主题色

## 安装

```bash
git clone https://github.com/No-22-Github/GnomeIsle.git
cd GnomeIsle
chmod +x install.sh
./install.sh
```

然后在 GNOME 扩展应用中启用，或：

```bash
gnome-extensions enable gnomeisle@no22.dev
```

安装后可在“扩展”应用里打开本扩展的设置页，当前支持：

- `Background opacity`：`0-100`
- `Theme color`：`Black` / `White`

## 目录结构

```
extension.js          — 扩展生命周期
src/
  shell/              — GNOME Shell 集成、面板控制、显示器管理
  layout/             — 背景和岛屿容器布局
  islands/            — 三个岛屿组件
  services/           — 时钟服务、媒体服务（MPRIS）
  state/              — 岛屿状态机
  ui/                 — 动画和运动控制
stylesheet.css        — 样式
```
