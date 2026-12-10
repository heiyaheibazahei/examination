# 部署到 Vercel 与 Render

本仓库是前后端分离结构。Vercel 部署 `frontend/` 静态页面，Render 部署 `backend/` Node Web Service。提交或推送前先人工检查改动，尤其不要把 `backend/.env` 或真实 API Key 加入 Git。

## 1. 先创建 Vercel 前端项目

在 Vercel 导入本仓库的 `main` 分支，设置：

| 设置 | 值 |
| --- | --- |
| Root Directory | `frontend` |
| Framework Preset | Vite |
| Install Command | `npm ci --include=dev` |
| Build Command | `npm run build` |
| Output Directory | `dist` |

先完成一次部署，记下正式域名，例如 `https://examination.vercel.app`。此时尚未配置后端地址，生成按钮暂时不可用。Vercel 的项目根目录设置见[官方文档](https://vercel.com/docs/builds/configure-a-build)。

## 2. 创建 Render 后端服务

在 Render 导入同一个 GitHub 仓库，并使用仓库根目录的 `render.yaml` 创建 Blueprint。配置已指定免费 Node Web Service、`backend` 根目录、`npm ci --include=dev && npm run build`、`npm start` 和 `/api/system/health` 健康检查。构建时需要 TypeScript 开发依赖，因此安装命令明确包含 devDependencies。Render 的 Blueprint 字段说明见[官方文档](https://render.com/docs/blueprint-spec)。

创建时填写两个未写入仓库的环境变量：

| 变量 | 值 |
| --- | --- |
| `ZHIPU_API_KEY` | 智谱开放平台新生成的 API Key |
| `FRONTEND_ORIGIN` | 第 1 步得到的 Vercel 正式域名，只有协议和域名，不带末尾 `/` 或路径 |

`GLM_MODEL=glm-5.3-flash` 和 `AI_REQUESTS_PER_HOUR=30` 已在 Blueprint 中设置。`PORT` 由 Render 提供，不需要手工设为 3001。后端密钥只放在 Render 环境变量，不放在 Vercel 的 `VITE_` 变量中。服务就绪后记录它的 `https://...onrender.com` 地址。

也可不用 Blueprint，直接新建 Render Web Service，逐项填写上述设置。Render 的 monorepo 根目录和构建命令均相对于 `backend/`，见[官方说明](https://render.com/docs/monorepo-support)。

## 3. 连接前后端

在 Vercel 项目的 Production 环境变量中设置：

```text
VITE_API_BASE_URL=https://你的后端地址.onrender.com
```

不要加 `/api` 路径，也不要带末尾 `/`。保存后重新部署 Vercel 前端；Vite 在构建时读取 `VITE_` 变量，旧部署不会自动获得新值。参考 [Vercel 的环境变量说明](https://vercel.com/docs/environment-variables)。

## 4. 验收

1. 打开 `https://你的后端地址.onrender.com/api/system/health`，确认返回 `code: "200"`。此接口只验证后端进程，不调用模型。
2. 从 Vercel 正式域名打开页面，使用虚构示例生成摘要，确认结果页能显示结构化摘要和时间线。
3. 若浏览器提示跨域，核对 Render 的 `FRONTEND_ORIGIN` 是否与浏览器地址栏的协议、域名完全一致；修改后重启或重新部署后端。
4. 若生成接口返回 503，检查 Render 中的 `ZHIPU_API_KEY` 是否已设置，以及部署日志中的启动情况。不要把密钥或病历内容写入日志。

当前限流为每个客户端 IP 每小时最多 30 次有效生成请求，返回 429 时可稍后再试。计数保存在单个进程内，服务重启会重置；它是演示项目的基础保护，不等同于账号配额或平台级防滥用。Render 免费服务闲置后可能休眠，首次访问可能较慢，见[官方 FAQ](https://render.com/docs/faq)。
