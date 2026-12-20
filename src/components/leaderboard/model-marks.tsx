import Image from "next/image";
import styles from "./leaderboard.module.css";

// Match each side of a route independently, including repeated vendors.
const marks = [
  { match: /qwen|qwq|千问/i, label: "Qwen", file: "qwen-color" },
  { match: /deep[ -]?seek|深度求索/i, label: "DeepSeek", file: "deepseek-color" },
  { match: /zhipu|z\.ai|glm|智谱/i, label: "Zhipu", file: "zhipu-color" },
  { match: /kimi|moonshot|月之暗面/i, label: "Kimi", file: "kimi-color" },
  { match: /mini[ -]?max/i, label: "MiniMax", file: "minimax-color" },
  { match: /openai|gpt|\b(luna|sol|terra|astra)\b/i, label: "OpenAI", file: "openai" },
];

export function ModelMarks({ name }: { name: string }) {
  return (
    <span className={styles.marks} aria-hidden>
      {name.split(/\s*(?:→|->)\s*|\s+\/\s+/).map((model, i) => {
        const mark = marks.find(({ match }) => match.test(model));
        return (
          <i key={i} title={mark?.label ?? model}>
            {mark ? (
              <Image
                src={`/model-logos/${mark.file}.svg`}
                width={21}
                height={21}
                unoptimized
                alt=""
              />
            ) : (
              model[0]?.toUpperCase()
            )}
          </i>
        );
      })}
    </span>
  );
}
