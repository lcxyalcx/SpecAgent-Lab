import type { ReactNode } from "react";
import s from "./evaluation-header.module.css";

type Kind = "suite" | "playground" | "benchmark" | "dashboard" | "run" | "compare";

function Subject({ kind }: { kind: Kind }) {
  switch (kind) {
    case "compare":
      return (
        <g transform="rotate(-5 84 58)">
          <path d="M24 23h112l-1 73H25Z" fill="#fffdf6" />
          <path d="M24 38h112M80 38v58M34 30h25" />
          <path
            d="M34 50h30m-30 12h18m-18 12h35"
            className={s.draw}
            pathLength="1"
            stroke="#538579"
            strokeWidth="5"
          />
          <path
            d="M91 50h26M91 62h32M91 74h17"
            className={s.draw}
            pathLength="1"
            stroke="#cc6a46"
            strokeWidth="5"
          />
          <path d="M60 15h27l-6-6m6 6-6 6m23 8H77l6-6m-6 6 6 6" strokeWidth="2.2" />
        </g>
      );
    case "run":
      return (
        <g transform="rotate(-6 81 60)">
          <path d="M22 34q0-8 8-8l37 1v30l-17 1-8 7v-7H22Z" fill="#fffcf4" />
          <path d="M32 36h23m-23 9h16" />
          <path
            d="M67 42h18q7 0 7-7V18h35q8 0 8 9v48q0 7-8 7H50"
            className={s.draw}
            pathLength="1"
            stroke="#b65431"
            strokeWidth="2.5"
          />
          <path d="M69 42h56m-15-7 8 7-8 7M77 76l-9 6 9 6" />
          <rect x="83" y="10" width="19" height="17" rx="5" fill="#9ec1b3" />
          <rect x="122" y="30" width="26" height="25" rx="6" fill="#e7a27c" />
          <path d="M20 74q0-6 6-6h31v27H20zm10 6 5 5 12-11" fill="#faf2db" />
        </g>
      );
    case "suite":
      return (
        <g transform="rotate(-5 90 60)">
          <path d="M32 20Q84 18 139 20L137 94H33Z" fill="#fffcf4" />
          <path d="M33 34h104M43 26h27" />
          {[0, 1, 2].map((row) =>
            [0, 1, 2, 3].map((col) => (
              <rect
                key={row + ":" + col}
                x={42 + 23 * col}
                y={42 + 16 * row}
                width="17"
                height="11"
                rx="2"
                strokeWidth="1.2"
                fill={["#a6c7ba", "#f6d7bc", "#e18d69", "#9cb6d2", "#fff9ed"][(col + 2 * row) % 5]}
              />
            )),
          )}
        </g>
      );
    case "playground":
      return (
        <>
          <g transform="rotate(-7 79 45)">
            <path
              d="M22 30q0-10 10-10h66q10 0 10 10v22q0 9-10 9H57L40 74l1-13H32Q22 61 22 51Z"
              fill="#f1d0b5"
            />
            <path
              d="M36 35h44m-44 9q32 2 55-1"
              strokeWidth="2.4"
              className={s.draw}
              pathLength="1"
            />
          </g>
          <g transform="rotate(5 112 70)">
            <path
              d="M70 59q0-8 8-8h61q9 0 9 9v21q0 8-8 8h-8l-1 11-14-11H80q-10 0-10-9Z"
              fill="#fffdf6"
            />
            {[96, 109, 122].map((x) => (
              <circle key={x} cx={x} cy="70" r="2.8" fill="#497764" stroke="none" />
            ))}
          </g>
        </>
      );
    case "benchmark":
      return (
        <>
          <path d="m21 39 80-19 21 68-78 12Z" fill="#a0b9ce" />
          <path d="m43 21 83-9 9 78-82 8Z" fill="#f2caaa" />
          <g transform="rotate(4 105 61)">
            <path d="M61 23h70l15 14v60H61Z" fill="#fffdf6" />
            <path d="m131 23 1 15 13-1M76 34h33" />
            {[0, 1, 2].map((i) => (
              <g key={i} transform={"translate(0 " + 16 * i + ")"}>
                <path d="M74 46h9v9h-9ZM92 50l37-1" strokeWidth="1.45" />
                <path
                  d="m74 49 5 4 9-12"
                  stroke={i === 2 ? "#be592f" : "#497764"}
                  strokeWidth="2.6"
                  className={s.draw}
                  pathLength="1"
                />
              </g>
            ))}
          </g>
        </>
      );
    case "dashboard":
      return (
        <g transform="rotate(-4 95 60)">
          <path d="M28 20q54-2 119 0l-2 74H28Z" fill="#fffdf6" />
          <path
            d="M40 31v48h93m-92-29h91m-92 14 91-1"
            strokeWidth="1.2"
            strokeDasharray="3 4"
            opacity=".58"
          />
          <path
            d="m42 70 24-14 23 5 20-13 22-3"
            strokeWidth="3"
            stroke="#598679"
            className={s.draw}
            pathLength="1"
          />
          <path
            d="m42 59 24-15 23 5 20-17 22 3"
            strokeWidth="3"
            stroke="#ce673d"
            className={s.draw}
            pathLength="1"
          />
          {[
            [42, 59],
            [66, 44],
            [89, 49],
            [109, 32],
            [131, 35],
          ].map(([x, y]) => (
            <circle key={x} cx={x} cy={y} r="3.2" fill="#f6d5b7" stroke="#b45130" />
          ))}
        </g>
      );
  }
}

function Sketch({ kind }: { kind: Kind }) {
  return (
    <svg
      className={s.sketch}
      viewBox="0 0 288 118"
      fill="none"
      stroke="#3c3730"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.85"
      aria-hidden
    >
      <path d="M12 101q90-1 159 0l95-1m-232 5 61-1m115 2 32-1" strokeWidth="1.4" />
      <g className={s.symbol}>
        <Subject kind={kind} />
      </g>
      <g className={s.scout}>
        <image href="/scout.svg" x="117" y="-7" width="166" height="123" />
      </g>
      <g className={s.accent} stroke="#c35b34" strokeWidth="2">
        <path d="M161 12q0 9 9 10-8 0-9 9 0-9-9-9 9-1 9-10Z" fill="#d57d54" />
        <path d="M256 25l8-9m-3 16 15-4M12 66v12m-6-6 12 1" />
      </g>
    </svg>
  );
}

export function EvaluationHeader({
  kind,
  title,
  description,
  actions,
}: {
  kind: Kind;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className={s.header} data-evaluation={kind}>
      <div className={s.copy}>
        <h1>
          <span>
            {title}
            <svg viewBox="0 0 230 12" preserveAspectRatio="none" aria-hidden>
              <path
                d="M2 10Q110 -1 228 6Q156 2 47 11"
                pathLength="1"
                stroke="currentColor"
                strokeWidth="2.25"
                strokeLinecap="round"
                fill="none"
              />
            </svg>
          </span>
        </h1>
        {description && <div className={s.description}>{description}</div>}
      </div>
      {actions && <div className={s.actions}>{actions}</div>}
      <Sketch kind={kind} />
    </header>
  );
}
