# LAN Poker · 局域网德扑俱乐部

笔记本做主机，手机扫码上桌的私人无限注德州扑克。面向受控家庭局域网与朋友娱乐，支持 15 个座位、完整下注流程、实时统计和银行贷款标记。

## 功能

- **手机即牌桌**：昵称入座，无需注册；刷新和断线自动回到原座位。
- **完整牌局**：庄位、大小盲、四轮下注、最小加注、超时处理、短码大盲的完整大盲跟注底线、短码全下的加注权与累计重开、全下、边池、平分与余数筹码；未被跟注的超额原路退回，不计入赢家、派奖或胜率。
- **服务器权威**：服务器发牌、结算并维护行动时钟，其他玩家看不到你的底牌；登录、断线、切座和监管看牌广播不会重置当前回合倒计时。进行中的底牌只在主机主动开启监管看牌时对授权后台可见，并记录审计日志。
- **银行贷款**：零筹码玩家可在局间借款；头像显示红色“贷”标记，支持还贷和债务统计。
- **主机控制台**：二维码、在线人数、底池、净盈亏、入池率、胜率、银行汇总、日志和参数设置；笔记本纯管理不占座位，可强制关局退款，并可开启带审计日志的监管看牌。
- **本地账本**：筹码、债务和战绩保存到主机 JSON 文件，正常重启继续保留；启动时拒绝重复手牌玩家、未知阶段或非法金额的存档，避免错误退款。
- **移动端优先**：375px 手机布局、安全区适配、触控操作、发牌入场与分级赢家特效，以及内置完整牌型与平局教程。
- **高级筹码反馈**：多层边缘嵌条、面值中心、厚度与接触阴影；下注弧线飞行、底池落码和赢家粒子使用统一筹码组件。
- **完整牌桌音频**：Web Audio 实时合成发牌、筹码、全下、倒计时、结算和银行音效，提供自适应氛围层、静音、音量与音乐偏好保存。
- **15 人满桌优化**：桌面使用完整椭圆与紧凑座位，手机横向浏览对手；自动测试座位重叠和页面横向溢出。
- **扩展投影屏**：放大的只读牌桌、实时榜单、银行汇总、常驻牌型/平局说明和赢家特效；二维码按需展开，底部统计保持紧凑。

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
| 行动倒计时 | 90 秒 |
| 下一手间隔 | 36 秒 |

以上数值可在主机“牌桌设置”调整，进行中的牌局不可修改。

## 技术结构

```text
server/
  engine.js           独立牌局状态机、下注、边池、贷款账本
  index.js            Express、Socket.IO、权限、计时器、原子存档
src/
  hooks/usePoker.ts      连接、会话、请求确认与服务器时钟偏移
  hooks/useGameAudio.ts  牌局事件音效、回合提示和氛围状态
  lib/audio.ts          Web Audio 合成器与音频偏好
  pages/PlayerPage.tsx  手机玩家界面
  pages/HostPage.tsx    笔记本内置屏管理面板
  pages/ProjectorPage.tsx 扩展投影屏只读总览
  components/           牌桌、扑克牌、筹码、音频控件、弹窗
  effects.css           发牌、筹码、座位与赢家动效
  audio.css             音频控件和移动适配
  types/poker.ts        客户端状态类型
tests/
  engine.test.mjs       纯规则、筹码、账本和存档测试
  server.test.mjs       真实 HTTP / Socket.IO 集成测试
  browser/              15 人满桌、移动端、音频和特效浏览器测试
DESIGN.md               规则、协议、不变量与 agent 审查清单
DEPLOYMENT.md           部署、备份、防火墙与故障排查
TESTING.md              测试矩阵、执行方式与验收结果
```

技术栈：React 19、TypeScript、Vite、Express、Socket.IO、`poker-evaluator`、QRCode。前端无需外部字体或图片服务。

## 声音设置

浏览器要求用户交互后才能启用音频。首次点击页面或按任意键后，声音图标会显示启用状态；新打开的投影页同样需要一次点击。顶部“声音/静音”控制全部音效和氛围音乐，旁边的设置面板可调整音量或单独关闭背景氛围。默认音量 65%，偏好只保存在当前浏览器的 `localStorage`，不会写入主机账本或同步到其他设备。

## 测试

```bash
npm test                    # 27 个规则用例与 9 个服务集成子测试
npm run test:browser:install # 首次安装隔离 Chromium
npm run test:browser        # 构建并执行 15 人浏览器端到端测试
npm run test:all            # 规则、集成、浏览器完整回归
npm run lint
```

浏览器测试自动选择空闲端口、启动隔离服务器、创建 14 个 Socket 测试玩家，并通过真实玩家页加入第 15 人。截图和测试数据写入已忽略的 `.test-data/`，详细矩阵见 **[测试与验证手册](TESTING.md)**。

## 文档

- [设计文档](DESIGN.md)：架构、状态机、筹码不变量、音频设计、Socket.IO 协议和扩展建议。
- [部署文档](DEPLOYMENT.md)：Windows 启动、防火墙、手机接入、备份恢复和常见问题。
- [测试文档](TESTING.md)：测试分层、规则/集成/浏览器用例、视觉验收和结果。

## 开源参考

实时通信结构参考了以下成熟开源项目的组织方式，业务代码为本项目实现：

- [ptwu/distributed-texasholdem](https://github.com/ptwu/distributed-texasholdem)：Node.js、Express、Socket.IO 多人牌局结构。
- [hrashid13/texas-holdem](https://github.com/hrashid13/texas-holdem)：React + Socket.IO 牌局与移动端组织方式。
- [poker-evaluator](https://www.npmjs.com/package/poker-evaluator)：Two Plus Two 牌型评估算法。

## License

[MIT](LICENSE) © 2026 LAN Poker contributors
