# 地图导出到 Godot 使用指南

## 导出操作

1. 打开 `http://127.0.0.1:8000/?theme=cs2`，等待生成完成（Progress: 120 tiles）
2. 点击左侧面板的 **Export map (GLB + JSON)** 按钮
3. 浏览器会下载两个文件（文件名含种子号，方便对应）：
   - `map_<seed>.glb` — 完整的 3D 地图模型（约 17MB）
   - `map_<seed>.json` — 网格逻辑数据（瓦片布局、A/B 点坐标）

## 在 Godot 4 中导入

### 视觉模型（GLB）

1. 把 `map_<seed>.glb` 拖进 Godot 的 FileSystem 面板，自动导入
2. 双击 .glb → **New Inherited Scene**，即可作为场景使用
3. 建议导入设置（选中 .glb → Import 面板）：
   - **Meshes → Generate LODs**: 按需
   - 需要碰撞时：Import 面板勾选 **Meshes → Create Physics Bodies**（Trimesh），
     或在场景里选中根节点用 `Mesh → Create Trimesh Static Body`

### 关键节点名（可在场景树中直接查找）

| 节点名 | 含义 |
|---|---|
| `SiteA_Tile` | A 炸弹点广场（红色 A 字） |
| `SiteB_Tile` | B 炸弹点广场 |
| `<TileName>_Tile` | 各类瓦片根节点 |
| `geo_*_Liquid` | 水面网格（想换 Godot 水材质就替换这些） |

### 逻辑数据（JSON）

`map.json` 结构：

```json
{
  "theme": "cs2",
  "seed": 1418904771,
  "gridWidth": 12, "gridHeight": 10,
  "cellSize": 2, "cellSpacing": 2,
  "axes": "x = grid x * cellSpacing, z = grid y * cellSpacing, y = up",
  "sites": { "B": {"x": 2, "y": 2}, "A": {"x": 9, "y": 2} },
  "cells": [ { "x": 0, "y": 0, "tile": "Grass", "rotation": 0 }, ... ]
}
```

坐标换算：格子 `(x, y)` 的世界坐标 = `Vector3(x * cellSpacing, 0, y * cellSpacing)`
（与 GLB 中瓦片的位置一一对应；rotation 为绕 Y 轴的 90° 逆时针次数）

### GDScript 读取示例

```gdscript
# MapData.gd - 读取地图逻辑数据
class_name MapData

var grid_width: int
var grid_height: int
var cell_spacing: float
var sites: Dictionary          # {"A": Vector2i, "B": Vector2i}
var tiles: Dictionary          # Vector2i -> {tile: String, rotation: int}

static func load_from_json(path: String) -> MapData:
    var data = JSON.parse_string(FileAccess.get_file_as_string(path))
    var m = MapData.new()
    m.grid_width = data.gridWidth
    m.grid_height = data.gridHeight
    m.cell_spacing = data.cellSpacing
    for site_name in data.sites:
        m.sites[site_name] = Vector2i(data.sites[site_name].x, data.sites[site_name].y)
    for c in data.cells:
        m.tiles[Vector2i(c.x, c.y)] = {"tile": c.tile, "rotation": c.rotation}
    return m

func cell_to_world(cell: Vector2i) -> Vector3:
    return Vector3(cell.x * cell_spacing, 0.0, cell.y * cell_spacing)

func site_world_position(site_name: String) -> Vector3:
    return cell_to_world(sites[site_name])

# 用法:
#   var map = MapData.load_from_json("res://map_1418904771.json")
#   bomb_site_a.global_position = map.site_world_position("A")
#   var road_cells = map.tiles.keys().filter(func(k): return "Road" in map.tiles[k].tile)
```

## 已知说明

- 材质为卡通风格的简化 PBR（单张 256×256 色板图集 `CS2-Atlas.png` 内嵌在 GLB 中），
  Godot 中可保持 unshaded/toon 渲染以还原观感
- 水面导出为半透明网格（无波浪动画）；要动态水，用 `geo_*_Liquid` 节点位置替换为
  Godot 的水 shader 平面即可
- 原版绿地主题（无 `?theme=cs2`）的树木使用 GPU 实例化渲染，不包含在导出中；
  CS2 主题的所有内容（建筑/棕榈/箱子等）都完整导出
