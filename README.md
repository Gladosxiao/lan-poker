# LAN Poker · 局域网德扑俱乐部

笔记本做主机，手机扫码上桌的私人无限注德州扑克。面向受控家庭局域网与朋友娱乐，支持 15 个座位、完整下注流程、实时统计和银行贷款标记。

## 功能

- **手机即牌桌**：昵称入座，无需注册；刷新和断线自动回到原座位。
- **完整牌局**：庄位、大小盲、四轮下注、最小加注、超时处理、全下、边池、平分与余数筹码。
- **服务器权威**：服务器发牌和结算，其他玩家看不到你的底牌；进行中的底牌只在主机主动开启监管看牌时对授权后台可见，并记录审计日志。
- **银行贷款**：零筹码玩家可在局间借款；头像显示红色“贷”标记，支持还贷和债务统计。
- **主机控制台**：二维码、在线人数、底池、净盈亏、入池率、胜率、银行汇总、日志和参数设置；笔记本纯管理不占座位，可强制关局退款，并可开启带审计日志的监管看牌。
- **本地账本**：筹码、债务和战绩保存到主机 JSON 文件，正常重启继续保留。
- **移动端优先**：375px 手机布局、安全区适配、触控操作、按牌力分级的赢牌粒子特效，以及内置完整牌型与平局教程。
- **扩展投影屏**：只读全场牌桌、中央公共牌、实时榜单、银行汇总、常驻牌型/平局说明和赢家特效。

## 3 分钟开始

要求 Node.js 18.18+，推荐 Node.js 20 LTS 或更高 LTS。

```bash
npm install
npm run build
npm start
```

终端会显示手机加入地址、主机后台地址和 6 位管理码。

- 玩家：`http://<笔记本局域网IP>:3000`
- 笔记本控制台：`http://localhost:3000/host`
- 笔记本扩展投影屏：`http://localhost:3000/projector`
- 健康检查：`http://localhost:3000/api/health`

**一台笔记本使用两个网页**：内置屏打开 `/host` 管理牌局；按 `Win+P` 选择“扩展”，再开一个浏览器窗口打开 `/projector`，拖到投影仪并按 `F11` 全屏。投影页只显示全场公共牌、底池、座位、榜单和二维码，不提供管理操作，也不显示进行中的私有底牌。

手机与笔记本连接同一 Wi-Fi。Windows 防火墙只建议对“专用网络”放行，不要配置公网端口映射。详细步骤见 **[部署与运维手册](DEPLOYMENT.md)**。

## 默认规则

| 项目 | 默认值 |
|---|---:|
| 座位数 | 15 |
| 初始筹码 | 10,000 |
| 小盲 / 大盲 | 50 / 100 |
| 单次贷款 | 5,000 |
| 行动倒计时 | 30 秒 |
| 下一手间隔 | 12 秒 |

以上数值可在主机“牌桌设置”调整，进行中的牌局不可修改。

## 技术结构

```text
server/
  engine.js           独立牌局状态机、下注、边池、贷款账本
  index.js            Express、Socket.IO、权限、计时器、原子存档
src/
  hooks/usePoker.ts    连接、会话、请求确认
  pages/PlayerPage.tsx 手机玩家界面
  pages/HostPage.tsx   笔记本内置屏管理面板
  pages/ProjectorPage.tsx 扩展投影屏只读总览
  components/         牌桌、扑克牌、头像、弹窗
  types/poker.ts      客户端状态类型
DESIGN.md             规则、协议、不变量与 agent 审查清单
DEPLOYMENT.md          部署、备份、防火墙与故障排查
```

技术栈：React 19、TypeScript、Vite、Express、Socket.IO、`poker-evaluator`、QRCode。前端无需外部字体或图片服务。

## 文档

- [设计文档](DESIGN.md)：架构、状态机、筹码不变量、贷款规则、Socket.IO 协议和扩展建议。
- [部署文档](DEPLOYMENT.md)：Windows 启动、防火墙、手机接入、备份恢复和常见问题。

## 开源参考

实时通信结构参考了以下成熟开源项目的组织方式，业务代码为本项目实现：

- [ptwu/distributed-texasholdem](https://github.com/ptwu/distributed-texasholdem)：Node.js、Express、Socket.IO 多人牌局结构。
- [hrashid13/texas-holdem](https://github.com/hrashid13/texas-holdem)：React + Socket.IO 牌局与移动端组织方式。
- [poker-evaluator](https://www.npmjs.com/package/poker-evaluator)：Two Plus Two 牌型评估算法。

## License

[MIT](LICENSE) © 2026 LAN Poker contributors
