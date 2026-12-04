# Private model providers · 私有模型服务

Open **Start Private Copilot.cmd** or run the following command from the repository root. The private workstation reads credentials on this computer. **AI provider** and **Model** are available in Atlas Copilot, the research conversation, and Formula Studio’s AI draft. The same choices apply across the U.S., China and regional comparisons. Each account needs API access to its chosen model. A consumer chat subscription can have separate billing and entitlements.

双击 **Start Private Copilot.cmd**，或在项目根目录运行下面的命令。图集助手、研究对话和公式工作台起草工具均可选择服务商及模型，选择会在各工作区同步。使用相应账户的 API 凭据及已开通模型。普通聊天会员和开发者 API 的计费与权限可能不同。

```powershell
py -3.13 serve.py --private-ai --port 8879 --open
```

Set a vendor environment variable in the process that launches the workstation, or put the path of an external key file in `.work/providers.json`. The file below illustrates two configured vendors. Each key file holds one API credential. Relative paths resolve from the settings file. Use `--providers-file PATH` or `CIVIC_ATLAS_PROVIDERS_FILE` to select another settings file. Restart the server after changing routes, models or enabled providers. The existing MiMo key-file setting and `--mimo` launcher remain supported.

可通过下表中的环境变量配置凭据，或在 `.work/providers.json` 内指定工作站本机的密钥文件路径。每个文件只含相应服务商的一份 API 凭据。相对路径以配置文件所在目录为起点。每个服务商可以列出多个已开通的模型 ID。首项是该服务商的默认模型。更改配置后请重启私有工作站。原有小米 MiMo 密钥文件配置仍有效。

```json
{
  "default": "mimo",
  "providers": {
    "mimo": {"keyFile": "C:/private/atlas/mimo.txt"},
    "openai": {"keyEnv": "OPENAI_API_KEY", "models": ["gpt-5.4-mini"]}
  }
}
```

| Provider ID | Provider and API guide | Default model ID | Credential environment variable |
| --- | --- | --- | --- |
| `gemini` | [Google Gemini](https://ai.google.dev/gemini-api/docs/openai) | `gemini-3.8-flash` | `GEMINI_API_KEY` |
| `openai` | [OpenAI (ChatGPT models)](https://developers.openai.com/api/docs/models/gpt-5.4-mini) | `gpt-5.4-mini` | `OPENAI_API_KEY` |
| `anthropic` | [Anthropic Claude](https://platform.claude.com/docs/en/agents-and-tools/tool-use/implement-tool-use) | `claude-sonnet-5-5` | `ANTHROPIC_API_KEY` |
| `grok` | [xAI Grok](https://docs.x.ai/developers/tools/function-calling) | `grok-4.3` | `XAI_API_KEY` |
| `muse` | [Meta Muse](https://dev.meta.ai/docs/muse-spark) | `muse-spark-1.3` | `META_API_KEY` |
| `kimi` | [Moonshot Kimi](https://platform.moonshot.ai/docs/guide/start-using-kimi-api) | `kimi-k3.1-pro` | `MOONSHOT_API_KEY` |
| `minimax` | [MiniMax](https://platform.minimax.io/docs/api-reference/text-openai-api) | `MiniMax-M4` | `MINIMAX_API_KEY` |
| `deepseek` | [DeepSeek](https://api-docs.deepseek.com/guides/tool_calls/) | `deepseek-flash` | `DEEPSEEK_API_KEY` |
| `glm` | [Zhipu GLM](https://docs.z.ai/guides/capabilities/function-calling) | `glm-5.4` | `ZAI_API_KEY` |
| `mimo` | [Xiaomi MiMo](https://mimo.mi.com/docs/en-US/quick-start/summary/first-api-call) | `mimo-v2.6-pro` | `MIMO_API_KEY` |
| `ergo` | [Amazon Ergo](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-amazon-ergo-1-0.html) | `us.amazon.ergo-1.0` | `AWS_BEARER_TOKEN_BEDROCK` |
| `stepfun` | [StepFun 5](https://platform.stepfun.ai/cookbook/step-5-tool-calling) | `step-5-preview` | `STEPFUN_API_KEY` |
| `qwen` | [Alibaba Qwen](https://www.alibabacloud.com/help/en/model-studio/qwen-function-calling) | `qwen-plus` | `DASHSCOPE_API_KEY` |
| `hunyuan` | [Tencent Hunyuan HY](https://cloud.tencent.com/document/product/1823/132252) | `hy3` | `HUNYUAN_API_KEY` |

For the mainland China endpoints of Kimi, MiniMax, GLM, StepFun and Qwen, set `"route": "cn"` for that provider and use credentials issued for that service. The default Qwen endpoint is Singapore. Hunyuan uses Tencent Cloud TokenHub. Ergo uses the Bedrock bearer token, the US inference profile and the us-west-2 endpoint by default. Supported AWS endpoint routes are `us-west-2`, `us-east-1` and `us-east-2`. Check the model permission and inference profile in your AWS account. [Amazon Ergo model card](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-amazon-ergo-1-0.html) · [Tencent HY API](https://cloud.tencent.com/document/product/1823/132252)

Kimi、MiniMax、GLM、阶跃星辰和通义千问的中国大陆接口可设置 `"route": "cn"`，凭据需与所选区域匹配。腾讯混元使用 TokenHub 接口。Amazon Ergo 默认通过美国西部的 Bedrock 接口访问美国推理配置；请先为账户开通相应权限。

The provider selector shows which credentials the server found. A completed turn records the actual model, verified tool results and sources. Changing vendor or endpoint region starts a separate model context. Local history remains visible. Each request goes to the selected provider, including the question, view context and the evidence required for the requested tools. Sharing imported browser rows requires the per-turn checkbox. Switching providers clears that checkbox. Research-only and update access use the same tool permissions for every provider. Private records and keys belong outside `dist/`.

选择器显示本机已配置凭据的服务商。每轮记录包含实际服务商、模型、工具执行结果及来源。切换服务商或接口区域后，对话历史按接收方单独发送；本机仍可查看历史。勾选本轮授权后才会发送相应地区的浏览器导入行。切换服务商会清除该授权。所有模型均使用相同的只读或更新权限。

Use **Start Civic Atlas.cmd** or `--no-ai` for the manual workstation. The public website provides regional charts, formula calculations and evidence search without cloud credentials. With `--private-view`, existing local private records remain readable without calling a model.

手动采集、公式计算、图表和证据检索无需模型。公开网站提供静态数据与本地计算。可用 `--private-view` 在无密钥时查看本机保存的私有记录。
