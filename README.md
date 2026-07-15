# PalServerManager - 幻兽帕鲁服务器管理面板

Electron 桌面客户端 + 独立 Web 服务两种运行模式的可视化幻兽帕鲁专用服务器管理工具。

> 详细功能与架构说明见 [`开发指南.md`](./开发指南.md)
> REST API 兼容说明见 [`api.md`](./api.md)
> 配置文件参数说明见 [`配置文件.md`](./配置文件.md)
> 启动参数说明见 [`配置服务器.md`](./配置服务器.md)

## 功能特性

- ✅ 进程管理：启动/停止/重启 PalServer，端口占用检测，崩溃自动重启
- ✅ 可视化参数配置：滑块/开关/下拉/输入框一键编辑 PalWorldSettings.ini
- ✅ RCON 控制台：广播、踢人、封禁、存档、关服等一键操作
- ✅ 实时日志：Socket.io 推送，三色高亮，环形缓冲
- ✅ 存档备份：一键备份/恢复/删除
- ✅ MOD 管理：上传 zip 自动安装，单个启用/禁用，删除
- ✅ 双端部署：Electron 桌面客户端 + 独立 Web 服务
- ✅ REST API 兼容：内置 `v1/api/info|players|settings|metrics|announce|kick|...` 兼容层

## 快速开始

### 1. 安装依赖

本项目使用 [pnpm](https://pnpm.io/) 管理依赖。

```powershell
# 如果尚未安装 pnpm
npm install -g pnpm

# 安装项目依赖（使用 install-deps 会自动抑制已废弃的子依赖警告）
cd "c:\Users\杨利明\Desktop\幻兽帕鲁开发面板"
pnpm run install-deps
# 或直接
pnpm install
```

### 2. 运行（任选其一）

#### 方式 A：Electron 桌面客户端（推荐）

```powershell
pnpm start
```

将自动启动内置 Web 服务并打开管理窗口。

#### 方式 B：独立 Web 服务

```powershell
pnpm run web
```

浏览器访问 <http://localhost:3000>。局域网其他设备访问 <http://服务器IP:3000>。

### 3. 打包 Windows EXE

```powershell
pnpm run build
```

打包完成后到 `dist/` 目录获取安装包。

## 使用流程

1. **配置安装目录**：进入「设置」页，填写幻兽帕鲁服务端安装目录（如 `C:\Program Files (x86)\Steam\steamapps\common\PalServer`），或点击「自动检测」。
2. **可视化配置参数**：进入「参数配置」页，通过滑块/开关调整服务器参数，点击「保存到 PalWorldSettings.ini」。
3. **启动服务器**：返回「仪表盘」，点击「启动」按钮。
4. **RCON 操作**：进入「RCON」页，配置连接信息后即可使用快捷指令。
5. **存档备份**：「存档备份」页可查看当前存档并一键备份。
6. **MOD 管理**：「MOD」页上传 zip 包并启用/禁用。

## 目录结构

```
PalServerManager/
├── main.js                       # Electron 主进程入口
├── preload.js                    # Electron 预加载脚本
├── package.json                  # 项目配置
├── server/
│   ├── app.js                    # Express Web 服务入口
│   ├── processCtrl.js            # 进程管理
│   ├── configParser.js           # INI 配置解析
│   ├── rconCtrl.js               # RCON 通信
│   ├── fileTool.js               # 存档 / MOD / 日志工具
│   ├── socketEvent.js            # Socket.io 实时事件
│   └── apiRouter.js              # REST API 路由（含 Palworld 兼容层）
├── public/
│   ├── index.html                # 主面板页面
│   ├── css/panel.css             # 面板样式
│   ├── js/
│   │   ├── api-request.js        # API 请求封装
│   │   ├── socket-client.js      # Socket 客户端
│   │   ├── paramEditor.js        # 参数可视化编辑器
│   │   └── panel.js              # 面板主交互
│   └── assets/favicon.svg
├── logs/                         # 运行时日志（自动创建）
├── backups/                      # 存档备份（自动创建）
├── mods/                         # MOD 目录（自动创建）
└── runtime/                      # 运行时配置（自动创建）
```

## 端口

| 端口  | 用途                       |
| ----- | -------------------------- |
| 3000  | 面板 Web 服务（可自定义）  |
| 8211  | 幻兽帕鲁游戏端口（可自定义） |
| 25575 | RCON 端口（可自定义）       |
| 8212  | Palworld REST API 端口     |

可通过 `PAL_WEB_PORT` 环境变量修改面板端口：

```powershell
$env:PAL_WEB_PORT=8080; pnpm run web
```

## 注意事项

- 首次使用需先启动一次服务端，让其自动生成 `Pal/Saved/Config/WindowsServer/PalWorldSettings.ini`，然后面板才能可视化编辑。
- 修改 INI 配置后建议重启服务端生效。
- 公网暴露请配置反向代理并启用鉴权（可在 `apiRouter.js` 中扩展）。
- Windows 进程杀除使用 `taskkill`，Linux 使用信号。

## 故障排查

| 现象                | 解决方案                                    |
| ------------------- | ------------------------------------------- |
| 启动后立即退出      | 检查安装目录是否正确 / 端口是否被占用        |
| 参数保存失败        | 确认服务端至少启动过一次（生成 INI 文件）    |
| RCON 连接失败       | 检查 INI 中 `AdminPassword` / `RCONPort`    |
| 上传 MOD 解压失败   | Windows 安装 PowerShell / Linux 安装 unzip  |
| 备份失败            | 确认安装目录下存在 `Pal/Saved/SaveGames`   |

## License

MIT
