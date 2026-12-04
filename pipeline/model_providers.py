"""Private model routes. Credentials and vendor continuation fields stay on the workstation."""
import hashlib
import json
import os
import re
import urllib.error
import urllib.request
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Vendor:
    label: str
    model: str
    env: str
    endpoint: str
    docs: str
    required: bool = False


CHAT = "/chat/completions"
VENDORS = {
    "gemini": Vendor("Google Gemini", "gemini-3.8-flash", "GEMINI_API_KEY", "https://generativelanguage.googleapis.com/v1beta/openai"+CHAT, "https://ai.google.dev/gemini-api/docs/openai", True),
    "openai": Vendor("OpenAI (ChatGPT models)", "gpt-5.4-mini", "OPENAI_API_KEY", "https://api.openai.com/v1"+CHAT, "https://developers.openai.com/api/docs/models/gpt-5.4-mini", True),
    "anthropic": Vendor("Anthropic Claude", "claude-sonnet-5-5", "ANTHROPIC_API_KEY", "https://api.anthropic.com/v1/messages", "https://platform.claude.com/docs/en/agents-and-tools/tool-use/implement-tool-use"),
    "grok": Vendor("xAI Grok", "grok-4.3", "XAI_API_KEY", "https://api.x.ai/v1"+CHAT, "https://docs.x.ai/developers/tools/function-calling", True),
    "muse": Vendor("Meta Muse", "muse-spark-1.3", "META_API_KEY", "https://api.meta.ai/v1"+CHAT, "https://dev.meta.ai/docs/muse-spark"),
    "kimi": Vendor("Moonshot Kimi", "kimi-k3.1-pro", "MOONSHOT_API_KEY", "https://api.moonshot.ai/v1"+CHAT, "https://platform.moonshot.ai/docs/guide/start-using-kimi-api"),
    "minimax": Vendor("MiniMax", "MiniMax-M4", "MINIMAX_API_KEY", "https://api.minimax.io/v1"+CHAT, "https://platform.minimax.io/docs/api-reference/text-openai-api"),
    "deepseek": Vendor("DeepSeek", "deepseek-flash", "DEEPSEEK_API_KEY", "https://api.deepseek.com"+CHAT, "https://api-docs.deepseek.com/guides/tool_calls/"),
    "glm": Vendor("Zhipu GLM", "glm-5.4", "ZAI_API_KEY", "https://api.z.ai/api/paas/v4"+CHAT, "https://docs.z.ai/guides/capabilities/function-calling"),
    "mimo": Vendor("Xiaomi MiMo", "mimo-v2.6-pro", "MIMO_API_KEY", "https://api.xiaomimimo.com/v1"+CHAT, "https://mimo.mi.com/docs/en-US/quick-start/summary/first-api-call", True),
    "ergo": Vendor("Amazon Ergo", "us.amazon.ergo-1.0", "AWS_BEARER_TOKEN_BEDROCK", "https://bedrock-runtime.us-west-2.amazonaws.com/openai/v1"+CHAT, "https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-amazon-ergo-1-0.html"),
    "stepfun": Vendor("StepFun 5", "step-5-preview", "STEPFUN_API_KEY", "https://api.stepfun.ai/v1"+CHAT, "https://platform.stepfun.ai/cookbook/step-5-tool-calling"),
    "qwen": Vendor("Alibaba Qwen", "qwen-plus", "DASHSCOPE_API_KEY", "https://dashscope-intl.aliyuncs.com/compatible-mode/v1"+CHAT, "https://www.alibabacloud.com/help/en/model-studio/qwen-function-calling"),
    "hunyuan": Vendor("Tencent Hunyuan HY", "hy3", "HUNYUAN_API_KEY", "https://tokenhub.tencentmaas.com/v1"+CHAT, "https://cloud.tencent.com/document/product/1823/132252"),
}
# Routes are selected on the server. A browser request can never supply a URL.
REGIONAL = {
    "kimi": {"cn":"https://api.moonshot.cn/v1"+CHAT},
    "minimax": {"cn":"https://api.minimaxi.com/v1"+CHAT},
    "glm": {"cn":"https://open.bigmodel.cn/api/paas/v4"+CHAT},
    "stepfun": {"cn":"https://api.stepfun.com/v1"+CHAT},
    "qwen": {"cn":"https://dashscope.aliyuncs.com/compatible-mode/v1"+CHAT},
    "ergo": {r:"https://bedrock-runtime."+r+".amazonaws.com/openai/v1"+CHAT for r in ("us-east-1","us-east-2","us-west-2")},
}
MODEL_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9._:/-]{0,119}")
REPLY_LIMIT = 2_000_000


class ProviderError(RuntimeError):
    pass


class SelectionError(ValueError):
    pass


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def post_json(url, headers, payload, label):
    body = json.dumps(payload, ensure_ascii=False, allow_nan=False).encode()
    req = urllib.request.Request(url, data=body, headers={**headers, "Content-Type":"application/json",
                                                         "User-Agent":"CivicAtlas-private-copilot/2"})
    try:
        with urllib.request.build_opener(NoRedirect()).open(req, timeout=100) as response:
            raw = response.read(REPLY_LIMIT+1)
        if len(raw)>REPLY_LIMIT:
            raise ProviderError(label+" returned a response over the size limit.")
        return json.loads(raw)
    except urllib.error.HTTPError as error:
        hints = {400:"Check model and tool support.",401:"Check the configured credential.",402:"Check the account balance.",
                 403:"Check model access and API region.",404:"Check the model ID and API region.",429:"Check the account quota or retry later."}
        raise ProviderError(f"{label} returned HTTP {error.code}. "+hints.get(error.code,"Try again later.")) from None
    except (ValueError,OSError):
        raise ProviderError(label+" could not complete the request. Check the connection and try again.") from None


def anthropic_request(messages, tools):
    rows = []
    for msg in messages:
        role = msg["role"]
        if role == "system":
            continue
        if role == "tool":
            role = "user"
            blocks = [dict(type="tool_result",tool_use_id=msg["tool_call_id"],content=msg["content"])]
        elif msg.get("tool_calls"):
            blocks = list(msg.get("_claude_blocks",[]))
            if not blocks:
                blocks = [dict(type="tool_use",id=c["id"],name=c["function"]["name"],
                               input=json.loads(c["function"]["arguments"])) for c in msg["tool_calls"]]
        else:
            blocks = [dict(type="text",text=msg["content"])]
        if rows and rows[-1]["role"]==role:
            rows[-1]["content"].extend(blocks)
        else:
            rows.append(dict(role=role,content=list(blocks)))
    functions = [dict(name=t["function"]["name"],description=t["function"]["description"],
                      input_schema=t["function"]["parameters"]) for t in tools]
    return dict(system="\n\n".join(m["content"] for m in messages if m["role"]=="system"),messages=rows,tools=functions)


def normalize_claude(data):
    blocks = data["content"]
    if not isinstance(blocks,list) or data.get("stop_reason") in ("max_tokens","refusal","model_context_window_exceeded"):
        raise ProviderError("Claude could not finish this reply. Shorten the request and retry.")
    calls = [dict(id=b["id"],type="function",function=dict(name=b["name"],arguments=json.dumps(b["input"],ensure_ascii=False)))
             for b in blocks if b["type"]=="tool_use"]
    return dict(content="\n".join(b["text"] for b in blocks if b["type"]=="text"),tool_calls=calls,
                _claude_blocks=[b for b in blocks if b["type"] in ("text","tool_use","thinking","redacted_thinking")])


def continuation(reply, calls):
    """Forward signed or vendor-specific fields only to the same client during this turn."""
    message = {"role":"assistant","content":reply.get("content") or "", "tool_calls":calls}
    for key in ("reasoning_content","reasoning_details","_claude_blocks"):
        if key in reply:
            message[key] = reply[key]
    for clean, original in zip(calls,reply.get("tool_calls",[])):
        if isinstance(original.get("extra_content"),dict):
            clean["extra_content"] = original["extra_content"]
    return message


class Client:
    def __init__(self, provider, model, route, credential):
        self.provider,self.model,self.route,self.credential = provider,model,route,credential
        self.vendor = VENDORS[provider]
        self.endpoint = REGIONAL.get(provider,{}).get(route,self.vendor.endpoint)

    def reply(self, messages, tools, require_tool=False):
        key = self.credential()
        if not key:
            raise ProviderError(self.vendor.label+" credential is unavailable.")
        if self.provider=="anthropic":
            headers = {"x-api-key":key, "anthropic-version":"2023-06-01"}
            # Auto also works for models with adaptive/extended thinking.
            body = dict(model=self.model,max_tokens=8192,**anthropic_request(messages,tools))
        else:
            headers = {"api-key":key} if self.provider=="mimo" else {"Authorization":"Bearer "+key}
            body = dict(model=self.model,messages=messages,tools=tools,
                        tool_choice="required" if self.vendor.required and require_tool else "auto")
            if self.provider in ("openai","mimo","ergo","grok","minimax"):
                body["max_completion_tokens"] = 1800 if self.provider=="mimo" else 8192
            else:
                body["max_tokens"] = 8192
            if self.provider=="mimo":
                body.update(thinking={"type":"disabled"},temperature=0.2)
            elif self.provider=="openai":
                body["store"] = False
            elif self.provider=="minimax":
                body["reasoning_split"] = True
            elif self.provider in ("ergo","stepfun"):
                body["reasoning_effort"] = "low"
        result = post_json(self.endpoint,headers,body,self.vendor.label)
        try:
            if self.provider=="anthropic":
                return normalize_claude(result)
            choice = result["choices"][0]
            if choice.get("finish_reason") in ("length","content_filter"):
                raise ProviderError(self.vendor.label+" could not finish this reply. Shorten the request and retry.")
            message = choice["message"]
            if not isinstance(message,dict):
                raise ValueError()
            return message
        except (ValueError,KeyError,IndexError,TypeError):
            raise ProviderError(self.vendor.label+" returned an invalid model response.") from None


def config_json(path):
    try:
        value = json.loads(path.read_text("utf-8-sig"))
        if isinstance(value,dict):
            return value
    except (OSError,ValueError,UnicodeError):
        pass
    raise ValueError("Could not read the private provider settings. Use a UTF-8 JSON object.")


class Providers:
    def __init__(self, clients, default, identity=""):
        self.clients,self.default,self.identity = clients,default,identity

    def select(self, provider=None, model=None):
        provider = self.default if provider is None else provider
        if not isinstance(provider,str) or provider not in self.clients:
            raise SelectionError("This provider has no configured credential on this workstation.")
        models = self.clients[provider]
        model = next(iter(models)) if model is None else model
        if not isinstance(model,str) or model not in models:
            raise SelectionError("This model is unavailable for the selected provider.")
        return models[model]

    def catalog(self):
        return {"default":self.default,"providers":[dict(id=k,label=v.label,configured=k in self.clients,
                models=list(self.clients[k]) if k in self.clients else [v.model],docs=v.docs) for k,v in VENDORS.items()]}


def load_providers(path, static_dir, *, legacy=None, only_mimo=False):
    path,static_dir = Path(path).resolve(),Path(static_dir).resolve()
    if path.is_relative_to(static_dir):
        raise ValueError("Keep the provider settings outside the public site directory.")
    cfg = config_json(path) if path.exists() and not only_mimo else {}
    settings = cfg.get("providers",{})
    if not isinstance(settings,dict) or settings.keys()-VENDORS.keys() or cfg.keys()-{"default","providers"}:
        raise ValueError("Unknown provider or field in private provider settings.")
    clients, identities = {}, []
    for pid,vendor in VENDORS.items():
        if only_mimo and pid!="mimo":
            continue
        entry = settings.get(pid,{})
        if not isinstance(entry,dict) or entry.keys()-{"keyFile","keyEnv","models","route","enabled"}:
            raise ValueError("Invalid settings for "+vendor.label+".")
        if entry.get("enabled",True) is False:
            continue
        keyfile=entry.get("keyFile")
        models=entry.get("models",[vendor.model])
        if pid=="mimo" and legacy and not (keyfile or "keyEnv" in entry):
            keyfile=legacy.get("keyFile")
            if only_mimo and legacy.get("model"):
                models=[legacy["model"]]
        if not isinstance(models,list) or not 1<=len(models)<=24 or any(not isinstance(m,str) or not MODEL_ID.fullmatch(m) for m in models) or len(set(models))!=len(models):
            raise ValueError("Use distinct valid model IDs for "+vendor.label+".")
        route=entry.get("route","default")
        if not isinstance(route,str) or (route!="default" and route not in REGIONAL.get(pid,{})):
            raise ValueError("Unknown API region for "+vendor.label+".")
        env=entry.get("keyEnv",vendor.env)
        if not isinstance(env,str) or not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]{0,100}",env):
            raise ValueError("Invalid credential environment name for "+vendor.label+".")
        keypath=None
        if keyfile is not None:
            if not isinstance(keyfile,(str,Path)) or not str(keyfile).strip():
                raise ValueError("Invalid external credential path for "+vendor.label+".")
            keypath=(path.parent/Path(keyfile).expanduser()).resolve()
            if keypath.is_relative_to(static_dir):
                raise ValueError("Keep credentials outside the public site directory.")
        def credential(file=keypath, name=env, label=vendor.label):
            try:
                if file and file.stat().st_size>32768:
                    raise ValueError()
                value=file.read_text("utf-8-sig").strip() if file else os.environ.get(name,"").strip()
                if value and (len(value)>30000 or any(ord(c)<33 or ord(c)>126 for c in value)):
                    raise ValueError()
                return value
            except (OSError,ValueError):
                raise ProviderError("Could not read the configured credential for "+label+".") from None
        if credential():
            clients[pid]={m:Client(pid,m,route,credential) for m in models}
            identities.append((pid,route,models,str(keypath or env)))
    default=cfg.get("default","mimo" if "mimo" in clients else next(iter(clients),None))
    if default is not None and (not isinstance(default,str) or default not in clients):
        raise ValueError("The default provider needs a configured credential.")
    identity=hashlib.sha256(json.dumps([identities,default]).encode()).hexdigest()
    return Providers(clients,default,identity)
