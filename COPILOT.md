# Atlas Copilot

Open Atlas Copilot from a geography, indicator or comparison page. Evidence search uses the current snapshot, carries the selected geography and indicator into follow-up questions, and shows source records with period, unit and available uncertainty. Questions can also name another geography, request a specific year, compare places, rank states or cities, or ask about a gap.

## Inference

After an evidence search, **Create AI evidence brief** asks an optional language model to select up to three complementary indicators from a bounded candidate list. The application validates each returned identifier and constructs the brief using the release itself. Dates, amounts, definitions and source links all come from the published records. The language model has read-only access through the prompt and cannot write observations or initiate refresh jobs.

| Environment | Model path |
| --- | --- |
| Local server with Ollama | The Python server connects to `127.0.0.1:11434` and requests structured output from a locally installed model. The default model tag is `qwen2.5:1.5b`. |
| Supported browser with Chrome built-in AI | The Prompt API runs model selection on the visitor's device. A browser-managed model download may be required. |
| Other supported WebGPU browsers | The optional action loads WebLLM 0.2.89 and a quantized Qwen2.5 0.5B model in a worker. First use downloads hundreds of megabytes. Model weights can be cached by the browser. |

Evidence search continues to function if inference is unavailable, interrupted or returns invalid indicator IDs. Browser model availability depends on the browser, device, available memory, storage and network access to the published model files. [Chrome Prompt API](https://developer.chrome.com/docs/ai/prompt-api) · [WebLLM](https://github.com/mlc-ai/web-llm) · [Ollama chat API](https://docs.ollama.com/api/chat)

## Local use

```powershell
py -3.13 serve.py --port 8878
```

Open `http://127.0.0.1:8878/`. An alternate installed Ollama model can be selected via `--model MODEL_TAG`. The server only binds to loopback. Copilot POST requests require the same origin, the current release identifier, and a bounded list of known indicators. Model-generated prose and out-of-catalog identifiers are discarded.

With the live server, model, Chrome, and Python Playwright available, run the end-to-end Copilot checks.

```powershell
py -3.13 tests/copilot_smoke.py --url http://127.0.0.1:8878
```
