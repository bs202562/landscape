# CS2 WFC 地图生成器 - 完整计划

## 📋 项目概述

使用 WFC（Wave Function Collapse）算法生成 Counter-Strike 2 风格的沙漠地图。

## 🎯 资源准备清单

### 1. 瓷砖类型 (Tiles) - 需要创建

#### A. 基础地形瓷砖
- [ ] 沙漠地面 (Sand Floor) - 各种变体
- [ ] 石头地面 (Stone Floor) - 各种变体
- [ ] 草地 (Grass) - 边界变体
- [ ] 水面 (Water) - 池塘/河流

#### B. 建筑结构瓷砖
- [ ] 墙体 (Walls) - 直线、转角、T型、十字
- [ ] 建筑内部 (Interior) - 空房间、有家具的房间
- [ ] 门口 (Doorway) - 开放、封闭、走廊
- [ ] 楼梯 (Stairs) - 上升、下降、平台
- [ ] 屋顶 (Roof) - 平屋顶、斜屋顶

#### C. 细节装饰瓷砖
- [ ] 灯光 (Lighting) - 吊灯、地灯
- [ ] 家具 (Furniture) - 沙发、桌子、椅子
- [ ] 装饰品 (Decorations) - 旗帜、标志、绘画
- [ ] 武器架 (Weapon Racks) - 武器展示

#### D. 游戏关键瓷砖
- [ ] 炸弹点 A/B (Bombsites) - 标记区域
- [ ] 生成点 (Spawn Points) - T方/CT方
- [ ] 目标区域 (Objective Areas) - 特殊标记

### 2. 瓷砖边界类型定义

```
边界类型 (Edge Types):
- SAND (S) - 沙漠地面
- STONE (ST) - 石头地面
- GRASS (G) - 草地
- WALL (W) - 墙体
- WATER (WA) - 水面
- DOOR (D) - 门口
- STAIR (SR) - 楼梯
- ROOF (R) - 屋顶
```

### 3. 瓷砖兼容性规则

```
例如：
- 沙漠瓷砖只能与沙漠/草/水边界相邻
- 墙体瓷砖只能与室内/门口相邻
- 建筑只能与特定的建筑边界相邻
```

## 📦 资源生成步骤

### 第一步：在 Blender 中创建基础瓷砖

1. 创建瓷砖网格（每个 2x2 或 4x4 单位）
2. 创建各种变体（直线、转角、T型等）
3. 添加材质和纹理（CS2 风格沙漠）
4. 导出为 GLB/GLTF 格式

### 第二步：生成瓷砖集合

创建结构化的瓷砖资源：
```
tiles/
├── terrain/
│   ├── sand_floor.glb
│   ├── stone_floor.glb
│   └── grass.glb
├── buildings/
│   ├── wall_straight.glb
│   ├── wall_corner.glb
│   ├── wall_t.glb
│   ├── wall_cross.glb
│   └── doorway.glb
├── details/
│   ├── stair_up.glb
│   ├── stair_down.glb
│   ├── roof.glb
│   └── furniture/
└── gameplay/
    ├── bombsite_a.glb
    ├── bombsite_b.glb
    ├── spawn_t.glb
    └── spawn_ct.glb
```

### 第三步：定义瓷砖定义文件

创建 `CS2TileDefs.js` - 类似于 TileDefs.js
```javascript
export const CS2_TILES = [
  { name: 'SandFloor', edges: [S, S, S, S], model: 'tiles/terrain/sand_floor.glb' },
  { name: 'SandGrassEdge', edges: [S, G, G, G], model: 'tiles/terrain/sand_grass_edge.glb' },
  // ... 等等
];
```

## 🔧 代码框架改动

### 需要创建/修改的文件

1. **CS2TileDefs.js** (新建)
   - 定义所有 CS2 风格的瓷砖
   - 定义边界兼容性

2. **CS2MapGenerator.js** (新建)
   - 扩展 WFC 生成器
   - 处理 CS2 特定规则
   - 玩家生成点、目标位置放置

3. **CS2MapRenderer.js** (新建)
   - 渲染 CS2 地图
   - 加载和实例化瓷砖模型
   - 动态光照系统

4. **CS2Game.html** (新建)
   - CS2 地图生成的主页面
   - 集成游戏逻辑

5. **LandscapeGenerator.js** (修改)
   - 添加 CS2 地图生成模式选项

## 📊 瓷砖边界类型系统

### 定义边界连接规则

```javascript
const EDGE_COMPATIBILITY = {
  SAND: [SAND, GRASS, WATER],
  STONE: [STONE, WALL, DOOR],
  WALL: [WALL, DOOR, INTERIOR],
  DOOR: [WALL, INTERIOR, EXTERIOR],
  // ... 更多规则
};
```

## 🎨 Blender 工作流程

### 基础设置

1. 在 Blender 中创建新项目
2. 设置网格大小（2x2 单位）
3. 按照 CS2 风格设计瓷砖：
   - 沙漠颜色（金黄、棕色）
   - 建筑风格（中东/北非）
   - 逼真纹理（沙、砖、石头）

### 导出流程

```bash
# 批量导出所有瓷砖为 GLB
# 使用 Blender Python API 或手动导出
```

## 📈 生成过程

```
1. 定义地图尺寸 (e.g., 16x16 瓷砖)
2. 设置初始约束 (e.g., 周围必须是沙漠)
3. 运行 WFC 算法生成地图布局
4. 放置游戏关键位置 (炸弹点、生成点)
5. 加载并实例化 3D 模型
6. 应用材质和光照
7. 生成地面遮挡网格
```

## ⚙️ 数据格式

### 生成的地图格式

```javascript
{
  width: 16,
  height: 16,
  tiles: [
    {
      id: 0,
      tileDefIndex: 42,
      rotation: 0,
      position: {x: 0, y: 0, z: 0}
    },
    // ...
  ],
  objectives: {
    bombsite_a: {position: {x: 30, y: 0, z: 30}},
    bombsite_b: {position: {x: -30, y: 0, z: 30}},
    spawn_t: {position: {x: 0, y: 0, z: -40}},
    spawn_ct: {position: {x: 0, y: 0, z: 40}}
  }
}
```

## 🚀 实施阶段

### Phase 1: 资源准备 (当前)
- [ ] 在 Blender 中设计和建模瓷砖
- [ ] 导出瓷砖为 GLB 格式
- [ ] 组织瓷砖资源结构

### Phase 2: 代码框架
- [ ] 创建 CS2TileDefs.js
- [ ] 创建 CS2MapGenerator.js
- [ ] 创建 CS2MapRenderer.js
- [ ] 集成到主程序

### Phase 3: 测试和优化
- [ ] 测试 WFC 生成
- [ ] 优化瓷砖兼容性
- [ ] 测试游戏流程
- [ ] 性能优化

### Phase 4: 功能扩展
- [ ] 添加多种地图主题
- [ ] 实现难度调整
- [ ] 添加自定义规则编辑器

## 📝 估计工作量

| 阶段 | 预计时间 |
|-----|---------|
| Blender 建模 | 2-4 小时 |
| 代码框架 | 2-3 小时 |
| 测试优化 | 1-2 小时 |
| **总计** | **5-9 小时** |

## 🎯 下一步

1. 启动 Blender 5.1
2. 创建基础瓷砖模型
3. 定义瓷砖类型和边界
4. 导出资源
5. 更新代码框架

---

**当前状态**: 准备阶段
**最后更新**: 2026-08-07
