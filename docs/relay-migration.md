# 中转站服务器迁移与运维

本目录记录 `unsigned-code` 配套中转服务在 Alibaba Cloud Linux 3 上的可复现部署。部署栈包含 New API、Sub2API、PostgreSQL、Redis 和 Caddy。

New API 主域名使用恢复的 unsigned v4 Caddy overlay。主题源码位于 `deploy/relay/theme`；Caddy 为所有 SPA 页面提供覆盖入口与银黑主题，并单独提供 `/docs` 文档页面。API 和 New API 静态构建资源仍由固定版本容器提供。overlay 入口绑定当前 New API 前端构建哈希，升级镜像前必须从新版本原始 `index.html` 重新生成入口。

## 当前服务器

- 公网 IPv4：`8.211.177.19`
- New API 主域名：`https://unassigned.top`
- New API 兼容域名：`https://newapi.8-211-177-19.sslip.io`
- `https://www.unassigned.top` 永久跳转到主域名。
- DNS：`unassigned.top` 和 `www.unassigned.top` 的 A 记录均指向 `8.211.177.19`。
- Sub2API：`https://sub2api.8-211-177-19.sslip.io`
- 运行目录：`/opt/unsigned-relay`
- Docker：26.1.3；Compose：2.27.0
- 资源：2 vCPU、896 MiB RAM、2 GiB Swap、30 GiB 系统盘

服务端口只由 Caddy 暴露为 80/443。PostgreSQL、Redis、New API 和 Sub2API 只接入固定的 `172.29.0.0/24` 容器网络，不直接暴露数据库或应用端口。

## 版本和资源策略

- New API `v1.0.0-rc.24`，使用 SQLite，避免第二套数据库常驻。
- Sub2API `v0.1.173`，使用 PostgreSQL 18 和 Redis 8。
- New API 源码位于 `/root/vendor-new-api`，固定到提交 `5c3abffe8572aa8a49f15c3916707d2019d66af4`。
- Sub2API 源码位于 `/root/vendor-sub2api`，固定到提交 `29009f0b2ea14edf3b11ae2564fb617ff91a03b4`。
- 镜像同时使用版本标签和 OCI 内容摘要固定；升级必须先执行备份，再修改 `compose.yml` 并验收。
- PostgreSQL 最大 40 个连接、64 MiB shared buffers；Sub2API 连接池为 20/5；请求体限制为 32 MiB。

## 部署

主机需要 Docker、Compose、OpenSSL、curl、sqlite3，以及至少 2 GiB Swap。然后从仓库根目录运行：

```bash
sudo bash deploy/relay/scripts/deploy.sh
```

脚本会将 `unassigned.top` 配置为 New API 主域名，从公网 IPv4 生成兼容 sslip.io 域名，在 `/opt/unsigned-relay/.env` 中生成独立随机密钥，启动服务，初始化 New API，持久化两套后台的公网回调/客户端地址，并安装 systemd 服务和每日备份定时器。`.env` 权限固定为 `0600`，不得提交到 Git。

管理员用户名和密码只存放在：

```bash
sudo sed -n '/ADMIN_/p' /opt/unsigned-relay/.env
```

## 验收和日志

```bash
sudo /opt/unsigned-relay/scripts/health.sh
cd /opt/unsigned-relay && sudo docker compose ps
cd /opt/unsigned-relay && sudo docker compose logs --tail 200 new-api sub2api caddy
```

健康检查验证两个 HTTPS 入口、应用状态接口、未认证的 `/v1/models` 行为以及所有容器运行状态。上游渠道只有在管理员导入合法凭据后才能完成真实模型调用验收。

## 备份与恢复

每日备份由 `unsigned-relay-backup.timer` 触发，默认保留 14 天：

```bash
sudo systemctl list-timers unsigned-relay-backup.timer
sudo /opt/unsigned-relay/scripts/backup.sh
sudo /opt/unsigned-relay/scripts/restore.sh /opt/unsigned-relay/backups/unsigned-relay-TIMESTAMP.tar.gz
```

备份包含 New API SQLite 一致性快照、Sub2API PostgreSQL 自定义格式转储、Sub2API 数据目录、Redis RDB、镜像清单和权限为 `0600` 的部署环境文件副本。环境文件包含会话/加密密钥，备份包只能由 root 保存和传输；恢复前会自动再做一次当前状态备份。恢复会导入原加密密钥和管理员凭据，但保留目标服务器现有公网域名，并同步更新数据库角色密码和两套后台的公网地址。

## 旧服务器数据边界

迁移检查时，旧地址 `54.249.214.114` 的 22/80/443/3000/3001/8080 端口均不可达；GitHub 账户没有 New API/Sub2API 服务端仓库、Actions 密钥、数据库导出或部署备份。`unsigned-code` 历史只包含桌面客户端，旧 `deploy.yml` 属于上游 OpenCode 云部署流程。

因此本次可以完整复现服务代码、运行依赖、HTTPS、初始化、备份和恢复能力，但无法从缺失的源数据重建原用户、令牌、余额、兑换码、渠道密钥和调用日志。拿到旧服备份后，应先转换成本文备份包的对应数据库文件，再通过 `restore.sh` 导入；不得用空数据或伪造数据声称业务数据迁移完成。
