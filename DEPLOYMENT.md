# 部署与运维手册

本项目是为受控个人家庭局域网设计的单主机应用。笔记本运行 Node.js，手机通过同一 Wi-Fi 使用浏览器加入，无需安装 App。

## 1. 环境要求

- Windows 10/11 笔记本；macOS/Linux 也可运行 Node.js 服务。
- Node.js 18.18+，推荐 Node.js 20 LTS 或更高 LTS。
- npm 9+。
- 手机和笔记本连接同一路由器、同一网段。
- 路由器不要开启“AP 隔离 / 客户端隔离 / 访客网络隔离”。

首次安装依赖：

```bash
npm install
```

## 2. Windows 快速启动

在项目目录打开 Git Bash：

```bash
npm run build
npm start
```

终端会显示：

```text
本机牌桌: http://localhost:3000
手机加入: http://192.168.x.x:3000
主机后台: http://localhost:3000/host
主机管理码: ****** 
```

保持这个终端运行。手机扫描主机后台二维码，或手动输入“手机加入”地址。

也可以双击 `start-windows.bat`。该脚本会自动构建并启动服务；关闭其窗口即停止服务。

开发期间修改前端后重新执行 `npm run build`，修改服务器后重启 `npm start`。

## 3. 防火墙配置（仅专用网络）

首次启动时，如果 Windows 弹出防火墙提示，只允许“专用网络”，不要勾选“公用网络”。

若手机无法访问，以管理员身份打开 PowerShell，确认 Node.js 专用网络入站规则。可以创建一条仅允许本服务 TCP 3000 端口的规则：

```powershell
New-NetFirewallRule `
  -DisplayName "LAN Poker Private 3000" `
  -Direction Inbound `
  -Action Allow `
  -Protocol TCP `
  -LocalPort 3000 `
  -Profile Private
```

查看规则：

```powershell
Get-NetFirewallRule -DisplayName "LAN Poker Private 3000"
```

删除规则：

```powershell
Remove-NetFirewallRule -DisplayName "LAN Poker Private 3000"
```

请把当前 Wi-Fi 设置为“专用网络”。不要在路由器上配置端口转发、DMZ 或公网映射。

## 4. 手机加入与开局

1. 笔记本打开 `http://localhost:3000/host`。
2. 输入启动终端中的 6 位主机管理码。
3. 手机与笔记本连接同一 Wi-Fi，扫描“手机扫码加入”二维码。
4. 每位玩家输入 2–12 字符昵称；最多 15 个座位，昵称不可重复。
5. 至少 2 位在线且有筹码的玩家后，主机点击“开始牌局”。
6. 默认结算 12 秒后自动开始下一手；可在设置中调整或关闭。

手机刷新、短暂断线会使用浏览器保存的令牌回到原座位。同一座位在另一个页面登录时，旧页面会被替换，避免重复操作。

## 5. 银行贷款

- 玩家筹码归零后，在两手牌之间打开“银行”即可贷款。
- 默认每次贷款 5,000，无利息、不限次数。
- 贷款后筹码和负债等额增加，头像出现红色“贷”标记。
- 局间可输入金额还贷；还款不超过当前筹码与未还债务。
- 主机总览显示累计放款和未还总额，玩家表显示每个人的债务。

该机制只用于娱乐筹码，不涉及真实货币。

## 6. 数据、备份与恢复

运行后生成：

```text
data/game-state.json   玩家、重连令牌、筹码、贷款、统计、当前牌局和日志
data/host.json         主机管理码
```

正常关闭服务：在服务器终端按 `Ctrl+C`，等待进程退出。服务器会保存最终状态。未完成的一手牌在下次启动时退回全部下注，防止重启损坏账本。

备份前建议先停止服务，然后复制整个 `data` 目录。恢复时停止服务，将备份的 `data` 目录放回项目根目录，再启动。

如果 JSON 存档损坏，服务会拒绝启动以避免覆盖账目。先备份损坏文件，再从备份恢复或人工修复，不要直接删除。

`data/` 已被 `.gitignore` 排除，不会提交到 Git。

## 7. 自定义配置

端口：

```bash
PORT=8080 npm start
```

指定 6 位主机管理码：

```bash
HOST_CODE=246810 npm start
```

Windows PowerShell 对应写法：

```powershell
$env:PORT=8080
$env:HOST_CODE="246810"
npm start
```

盲注、初始筹码、贷款额度、行动倒计时、局间间隔和自动开局可在主机“牌桌设置”修改。进行中的牌局会锁定设置；初始筹码只影响之后新增的座位。

## 8. 常见问题

### 手机打不开地址

- 检查手机是否和笔记本连接同一 Wi-Fi，而不是蜂窝网络或访客网络。
- 在笔记本浏览器确认 `http://localhost:3000/api/health` 返回 `{"ok":true}`。
- 检查 Windows 防火墙是否只允许了“专用网络”，当前 Wi-Fi 是否被识别为公用网络。
- 关闭路由器的 AP/客户端隔离。
- 笔记本 IP 变化后，以最新终端或主机二维码中的地址为准。

### 手机显示连接中断

保持笔记本唤醒，避免合盖休眠；确认服务器终端仍在运行。恢复后页面会自动重连。

### 昵称提示已存在

昵称对应一个长期座位。原玩家用原浏览器刷新即可恢复。当前版本没有主机踢人/改名功能，后续扩展见 `DESIGN.md`。

### 端口被占用

```bash
PORT=3001 npm start
```

手机地址与二维码会随之使用新端口，防火墙也需放行对应端口。

### 忘记主机管理码

在启动终端查看，或停止服务后查看 `data/host.json`。也可以通过 `HOST_CODE` 环境变量设置新的 6 位码。

## 9. 验证与发布前检查

```bash
npm run build
npm run lint
npm start
```

另开终端：

```bash
curl http://localhost:3000/api/health
```

建议至少用两台真实手机完成一次登录、跟注、加注、全下、贷款和重连。规则与代码审查清单见 `DESIGN.md`。

## 10. GitHub 发布

项目使用 MIT License，数据文件不会上传。

```bash
git init
git add .
git commit -m "feat: LAN Texas Hold'em poker club"
gh repo create lan-poker --public --source=. --remote=origin --push
```

如需私有仓库，把 `--public` 改为 `--private`。推送前先检查 `git status`，确认没有 `data/`、`node_modules/` 或 `dist/`。
