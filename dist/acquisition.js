import { $, esc, icon, data } from "./data.js";
import { isChinese, t } from "./locale-runtime.js";

const repository = "https://github.com/linkbag/civic-atlas";

function guideURL() {
  return repository + "/blob/main/docs/" + (isChinese() ? "MANUAL.zh-CN.md" : "MANUAL.md");
}

function instructions(container) {
  container.innerHTML = '<section class="panel detail acquisition"><div>' + icon("database",18) +
    '<h3>' + t("Manual data collection", "手动采集数据") + '</h3></div><p>' +
    t("Explore, compare and export the published data here. To check official sources for a new release, run the collector on your computer or in your GitHub fork. Both use the same Python pipeline and require no AI service or API key.",
      "可在此查看、对比和导出已发布数据。如需从官方来源抓取更新，请在本机或自己的 GitHub 复刻仓库中运行采集器。两种方式均使用同一套 Python 采集流程，无需 AI 服务或 API 密钥。") +
    '</p><p><a class="source-link" href="' + guideURL() + '">' + t("Manual collection guide", "手动采集指南") +
    '</a> · <a class="source-link" href="' + repository + '/archive/refs/heads/main.zip">' +
    t("Download code and datasets", "下载代码和数据集") +
    '</a> · <a class="source-link" href="'+repository+'/releases/latest">'+t("Download published CSV and JSON", "下载已发布的 CSV 和 JSON")+
    '</a> · <a class="source-link" href="'+repository+'/actions/workflows/refresh.yml">'+t("GitHub collection workflow", "GitHub 采集工作流")+'</a></p></section>';
}

let redrawActive;
document.addEventListener("atlas-language", () => redrawActive?.());

export async function mountAcquisition() {
  const container = $("#acquisition");
  if (!container) return;
  let render = () => instructions(container);
  redrawActive = () => {
    if (container.isConnected) render();
    else redrawActive = undefined;
  };
  if (!["localhost", "127.0.0.1"].includes(location.hostname)) {
    render();
    return;
  }

  let timer, hasWorkstation = false, starting = false;
  async function update(start=false) {
    if (!container.isConnected) return;
    const button = $("#refreshData", container);
    if (start) starting = true;
    if (start && button) button.disabled = true;
    clearTimeout(timer);
    try {
      const res = await fetch("/api/acquisition", {
        method: start ? "POST" : "GET",
        cache: "no-store",
        signal: AbortSignal.timeout(12000)
      });
      if (![200,202,409].includes(res.status) || !res.headers.get("content-type")?.includes("application/json")) {
        throw Error("Acquisition API unavailable");
      }
      const value = await res.json();
      if (!container.isConnected) return;
      if (typeof value.running !== "boolean") throw Error("Invalid acquisition status");
      hasWorkstation = true;
      starting = false;
      const last = value.last;
      let updated = false;
      // A successful job receipt can predate the installed release.
      if (!value.running && last?.status === "ok" && last.release !== data.release.release) {
        try {
          const pointer = await fetch("data/current.json", {cache:"no-store",signal:AbortSignal.timeout(5000)});
          const current = pointer.ok && (await pointer.json()).release;
          updated = Boolean(current && current !== data.release.release);
        } catch { /* A source refresh is still available while offline. */ }
      }
      if (!container.isConnected) return;
      render = () => {
        let status = t("Ready to check the official sources.", "可以开始检查官方数据来源。");
        if (value.running) {
          status = t("Checking official sources and validating the next snapshot. You can continue exploring.", "正在检查官方来源并校验数据快照。您可以继续浏览。");
        } else if (last?.status === "failed") {
          status = t("Last refresh failed. The active release is still available.", "上次刷新失败。您仍可使用当前版本。") + " " + (last.reason || "");
        } else if (last?.finished) {
          status = t("Last completed check ", "最近完成时间：") + new Date(last.finished).toLocaleString(isChinese() ? "zh-CN" : "en-US");
        }
        container.innerHTML = '<section class="panel detail acquisition"><div>' + icon("database",18) +
          '<h3>' + t("Local acquisition", "本机数据采集") + '</h3></div><p>' +
          t("Fetch public source files and validate them with the local Python collector. All charts, comparisons and CSV exports work without AI.",
            "通过本机 Python 采集器抓取并校验公开来源文件。图表、地区对比和 CSV 导出均可在无 AI 环境下使用。") +
          '</p><p role="status">' + esc(status) + '</p>' +
          (value.running ? '' : updated ? '<button class="secondary" id="loadNew">' + t("Load updated snapshot", "载入更新后的快照") + '</button>' :
            '<button class="secondary" id="refreshData">' + icon("database",15) + " " + t("Refresh from sources", "从官方来源刷新") + '</button>') +
          '<p><a class="source-link" href="' + guideURL() + '">' + t("Manual collection guide", "手动采集指南") + '</a></p></section>';
        const refresh = $("#refreshData", container);
        if (refresh) {
          refresh.disabled = starting;
          refresh.onclick = () => update(true);
        }
        if ($("#loadNew", container)) $("#loadNew", container).onclick = () => location.reload();
      };
      render();
      if (value.running) timer = setTimeout(update, 3000);
    } catch {
      if (!container.isConnected) return;
      starting = false;
      if (!hasWorkstation) {
        render = () => instructions(container);
        render();
        return;
      }
      render = () => {
        container.innerHTML = '<section class="panel detail acquisition"><h3>' + t("Local acquisition", "本机数据采集") +
          '</h3><p role="status">' + t("The workstation did not return a status. Check that the local server is running.", "未收到工作站的状态响应。请检查本机服务是否正在运行。") +
          '</p><button class="secondary" id="checkJob">' + t("Check refresh status", "检查刷新状态") + '</button></section>';
        $("#checkJob", container).onclick = () => update();
      };
      render();
    }
  }
  await update();
}
