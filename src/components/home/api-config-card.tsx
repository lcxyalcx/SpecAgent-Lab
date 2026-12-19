"use client";

import { useLocale } from "@/components/locale";
import { useEffect, useState } from "react";
import { Action, Heading, Panel, Pick, Tag } from "@/components/studio/ui";
import {
  apiProviderConfigSchema,
  CLIENT_API_CONFIG_STORAGE_KEY,
  type ApiProviderConfig,
} from "@/lib/ai/config";
import type { AiProvider } from "@/lib/ai/catalog";

const providerPresets = {
  lab_sim: {
    placeholder: "",
    baseURL: "",
    helper: ["Run locally without a key or API charges.", "本地运行，无需密钥，不产生 API 费用。"],
    requiresKey: false,
  },
  openai: {
    placeholder: "sk-...",
    baseURL: "",
    helper: ["OpenAI charges for API usage.", "OpenAI 按 API 用量收费。"],
    requiresKey: true,
  },
  siliconflow: {
    placeholder: "sk-...",
    baseURL: "https://api.siliconflow.cn/v1",
    helper: ["Your key goes to this endpoint. Only use a trusted HTTPS URL.", "密钥会发送到此地址，请仅使用可信的 HTTPS 地址。"],
    requiresKey: true,
  },
} as const;

function buildDefaultConfig(provider: AiProvider): ApiProviderConfig {
  return {
    provider: provider === "local" ? "lab_sim" : provider,
    apiKey: "",
    baseURL: provider === "siliconflow" ? providerPresets.siliconflow.baseURL : "",
  };
}

type ApiConfigCardProps = {
  defaultProvider: AiProvider;
};

export function ApiConfigCard({ defaultProvider }: ApiConfigCardProps) {
  const { t } = useLocale();
  const [formState, setFormState] = useState<ApiProviderConfig>(() =>
    buildDefaultConfig(defaultProvider),
  );
  const [isSaved, setIsSaved] = useState(false);
  const [statusMessage, setStatusMessage] = useState<[string, string] | null>(null);

  useEffect(() => {
    queueMicrotask(() => {
      try {
        const raw = window.localStorage.getItem(CLIENT_API_CONFIG_STORAGE_KEY);

        if (!raw) {
          setFormState(buildDefaultConfig(defaultProvider));
          setIsSaved(false);
          return;
        }

        const parsed = apiProviderConfigSchema.safeParse(JSON.parse(raw));
        if (parsed.success) {
          setFormState(parsed.data);
          setIsSaved(true);
          return;
        }

        setFormState(buildDefaultConfig(defaultProvider));
        setIsSaved(false);
      } catch {
        // Ignore malformed local state and fall back to defaults.
        setFormState(buildDefaultConfig(defaultProvider));
        setIsSaved(false);
      }
    });
  }, [defaultProvider]);

  function edit(config: ApiProviderConfig) {
    setFormState(config);
    setIsSaved(false);
    setStatusMessage(null);
  }

  function handleSave() {
    const parsed = apiProviderConfigSchema.safeParse({
      ...formState,
      baseURL: formState.provider === "openai" ? undefined : formState.baseURL,
    });

    if (!parsed.success) {
      setStatusMessage(["Check the provider, API key and base URL.", "请检查服务商、API 密钥和接口地址。"]);
      return;
    }

    if (parsed.data.baseURL) {
      const url = new URL(parsed.data.baseURL);
      if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
        setStatusMessage(["Use an HTTPS URL without credentials, query parameters or fragments.", "请使用 HTTPS 地址，不要包含用户名、密码、查询参数或片段。"]);
        return;
      }
    }
    try {
      window.localStorage.setItem(CLIENT_API_CONFIG_STORAGE_KEY, JSON.stringify(parsed.data));
    } catch {
      setStatusMessage(["Could not save. Allow local storage in your browser.", "无法保存，请允许浏览器使用本地存储。"]);
      return;
    }
    window.dispatchEvent(new Event("specagent-api-config-changed"));
    setIsSaved(true);
    setStatusMessage(
      parsed.data.provider === "lab_sim"
        ? ["Lab Sim is ready.", "Lab Sim 已就绪。"]
        : ["Saved. Choose Live models in a new experiment.", "已保存。新建实验时选择「调用模型」即可。"],
    );
  }

  function handleClear() {
    try {
      window.localStorage.removeItem(CLIENT_API_CONFIG_STORAGE_KEY);
    } catch {
      setStatusMessage(["Could not clear settings. Check your browser permissions.", "无法清除设置，请检查浏览器权限。"]);
      return;
    }
    window.dispatchEvent(new Event("specagent-api-config-changed"));
    setFormState(buildDefaultConfig(defaultProvider));
    setIsSaved(false);
    setStatusMessage(["Settings cleared in this browser.", "已清除此浏览器中的设置。"]);
  }

  const preset = providerPresets[formState.provider];
  return (
    <>
      <Heading title={t("API settings", "API 设置")} info={t("Choose a provider for this browser. Saving your settings makes no API calls.", "为此浏览器选择服务商。保存设置时不会调用 API。")} />
      <Panel title={t("Model provider", "模型服务商")} actions={isSaved && <Tag tone="good">{t("Saved", "已保存")}</Tag>}>
        <div className="ev-pad ev-stack">
          <div className="ev-cols">
            <label>
              {t("Provider", "服务商")}
              <Pick
                value={formState.provider}
                onPick={(key) => edit(buildDefaultConfig(key as AiProvider))}
              >
                <option value="lab_sim">{t("Lab Sim · Local", "Lab Sim · 本地")}</option>
                <option value="openai">OpenAI</option>
                <option value="siliconflow">SiliconFlow</option>
              </Pick>
            </label>
            {preset.requiresKey && (
              <label>
                {t("API key", "API 密钥")}
                <input
                  id="api-key"
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  value={formState.apiKey}
                  onChange={(e) => edit({ ...formState, apiKey: e.target.value })}
                  placeholder={preset.placeholder}
                />
              </label>
            )}
          </div>
          {formState.provider === "siliconflow" && (
            <label>
              {t("Base URL", "接口地址")}
              <input
                type="url"
                spellCheck={false}
                value={formState.baseURL ?? ""}
                onChange={(e) => edit({ ...formState, baseURL: e.target.value })}
                placeholder={providerPresets.siliconflow.baseURL}
              />
            </label>
          )}
          <p className="ev-muted">
            {t(preset.helper[0], preset.helper[1])}
            {preset.requiresKey && t(" This browser stores your key in plain text. Use a trusted device.", "密钥会以明文保存在此浏览器中，请仅在可信设备上使用。")}
          </p>
          <div className="ev-row ev-wrap">
            <Action primary onClick={handleSave}>
              {t("Save settings", "保存设置")}
            </Action>
            <Action onClick={handleClear}>{t("Clear settings", "清除设置")}</Action>
            {statusMessage && <span role="status">{t(...statusMessage)}</span>}
          </div>
        </div>
      </Panel>
    </>
  );
}
