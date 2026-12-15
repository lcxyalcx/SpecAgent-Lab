"use client";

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
    label: "Lab Sim",
    placeholder: "无需填写",
    baseURL: "",
    helper: "本地模拟无需密钥，不会产生模型费用。",
    requiresKey: false,
  },
  openai: {
    label: "OpenAI",
    placeholder: "sk-...",
    baseURL: "",
    helper: "使用 OpenAI 官方接口，按实际调用计费。",
    requiresKey: true,
  },
  siliconflow: {
    label: "SiliconFlow",
    placeholder: "sk-...",
    baseURL: "https://api.siliconflow.cn/v1",
    helper: "仅使用可信的 HTTPS 端点，密钥会随请求发送到该地址。",
    requiresKey: true,
  },
} as const;

function buildDefaultConfig(provider: AiProvider): ApiProviderConfig {
  return {
    provider,
    apiKey: "",
    baseURL: provider === "siliconflow" ? providerPresets.siliconflow.baseURL : "",
  };
}

type ApiConfigCardProps = {
  defaultProvider: AiProvider;
};

export function ApiConfigCard({ defaultProvider }: ApiConfigCardProps) {
  const [formState, setFormState] = useState<ApiProviderConfig>(() =>
    buildDefaultConfig(defaultProvider),
  );
  const [isSaved, setIsSaved] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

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
      setStatusMessage("请填写有效的供应商、API Key，以及在需要时填写正确的 Base URL。");
      return;
    }

    if (parsed.data.baseURL) {
      const url = new URL(parsed.data.baseURL);
      if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
        setStatusMessage("请使用不含账号、密码、参数和片段的 HTTPS 地址。");
        return;
      }
    }
    try {
      window.localStorage.setItem(CLIENT_API_CONFIG_STORAGE_KEY, JSON.stringify(parsed.data));
    } catch {
      setStatusMessage("无法保存。请检查浏览器的本地存储权限。");
      return;
    }
    window.dispatchEvent(new Event("specagent-api-config-changed"));
    setIsSaved(true);
    setStatusMessage(
      parsed.data.provider === "lab_sim"
        ? "已切换到本地模拟。"
        : "已保存。新建实验时可选择「真实模型」。",
    );
  }

  function handleClear() {
    try {
      window.localStorage.removeItem(CLIENT_API_CONFIG_STORAGE_KEY);
    } catch {
      setStatusMessage("清除失败。请检查浏览器的本地存储权限。");
      return;
    }
    window.dispatchEvent(new Event("specagent-api-config-changed"));
    setFormState(buildDefaultConfig(defaultProvider));
    setIsSaved(false);
    setStatusMessage("已清除当前浏览器中的本地 API 配置。");
  }

  const preset = providerPresets[formState.provider];
  return (
    <>
      <Heading title="API 配置" info="选择本机使用的模型供应商。保存配置时不会调用模型。" />
      <Panel title="模型供应商" actions={isSaved && <Tag tone="good">已保存</Tag>}>
        <div className="ev-pad ev-stack">
          <div className="ev-cols">
            <label>
              供应商
              <Pick
                value={formState.provider}
                onPick={(key) => edit(buildDefaultConfig(key as AiProvider))}
              >
                <option value="lab_sim">Lab Sim · 本地模拟</option>
                <option value="openai">OpenAI</option>
                <option value="siliconflow">SiliconFlow</option>
              </Pick>
            </label>
            {preset.requiresKey && (
              <label>
                API Key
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
              Base URL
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
            {preset.helper}
            {preset.requiresKey && " 密钥会明文保存在此浏览器的本地存储中，请仅在可信设备上使用。"}
          </p>
          <div className="ev-row ev-wrap">
            <Action primary onClick={handleSave}>
              保存本地配置
            </Action>
            <Action onClick={handleClear}>清除配置</Action>
            {statusMessage && <span role="status">{statusMessage}</span>}
          </div>
        </div>
      </Panel>
    </>
  );
}
