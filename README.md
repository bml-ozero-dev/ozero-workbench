# Ozero Workbench 旧版

产品图册与图库编排工作台的旧版源码归档，来源为异地开发包中的 `apps/ozero-workbench`。仓库包含产品工作台、图库编排、报告阅读、产品手册静态页和内置素材，以及随旧版保留的测试与设计记录。

## 本地启动

需要 Node.js 24 或更新版本。基础服务只用 Node.js 内置模块，无需安装 npm 依赖。

```sh
npm start
```

打开 <http://127.0.0.1:5090>。首次启动会在 `data/ozero-workbench/` 创建本地 SQLite 数据库。可用 `npm start -- --port 5091` 修改端口；`GET /health` 可检查服务和数据库状态。

该版本用于本地开发与历史查阅，默认只监听回环地址。仓库不包含原业务数据库、上传图片、原始报告或外部服务配置。需要复现历史业务状态时，将另行取得的数据副本置于默认目录，或用 `OZERO_WORKBENCH_DATA` 指定其路径。若还需要导入报告目录，可用 `OZERO_CATALOG_PATH` 指定本地目录索引 JSON。

## 代码入口

| 文件 | 用途 |
| --- | --- |
| `server.mjs` | 本地 HTTP 服务、SQLite 状态和图片存储 |
| `index.html`、`images.html` | 产品工作台、图片工作台 |
| `gallery-layout.*`、`gallery-workspace.*`、`business-section-*.js` | 图库界面与编排行为 |
| `product-manual-catalog.html`、`catalogue-assets/` | 静态产品手册及其内置素材 |
| `tests/`、`docs/` | 自动检查、历史浏览器脚本与设计记录 |

图片相似度扫描是可选功能，需要 Python 3.12、NumPy 2.2.6 和 `opencv-python-headless` 4.12.0.88，可用 `OZERO_IMAGE_SCAN_PYTHON` 指定 Python 可执行文件。助手模型、外部图库同步和 MCP 入口还依赖各自的外部配置或共享组件。

## 自动检查

```sh
npm test
```

浏览器用例默认使用 Windows 的 Google Chrome 标准安装路径，其他环境可通过 `OZERO_TEST_CHROME` 指定 Chrome 可执行文件。`tests/` 下其他历史实操脚本保留原机路径，未作为 `npm test` 入口。

本次归档验证（Windows、Node.js 24.18.0）：110 项中 103 项通过，剩余 7 项为原始副本已存在的图库浏览器断言失败。修正原机绝对路径后，原先因文件找不到而失败的 1 项通过。
