import { useLocale } from "@/components/locale";
import s from "./home.module.css";

// Scout is a link to a real, replayable report. All the moving parts remain
// within a single viewBox so the pointer target doesn't shift during entry.
export function Scout() {
  const { t } = useLocale();
  return (
    <a
      href="#overview"
      className={s.scout}
      aria-label={t("Scout · Open sample report", "小谱 · 查看示例报告")}
    >
      <svg
        viewBox="0 0 530 322"
        fill="none"
        stroke="#36322c"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <defs>
          <pattern
            id="pencil"
            patternUnits="userSpaceOnUse"
            width="4"
            height="5"
            patternTransform="rotate(35)"
          >
            <path d="M1 0v5" strokeWidth=".9" />
          </pattern>
          <pattern id="dots" patternUnits="userSpaceOnUse" width="5" height="5">
            <circle cx="1" cy="1" r=".7" fill="#b67448" stroke="none" />
          </pattern>
        </defs>
        <path
          d="M84 266q76-3 136 1t170 0m-306 5q55 2 103 0m178-1h76m-36-6 62-1m-419-2 25 1m59 16h55"
          strokeWidth="1.5"
        />
        <path d="m87 266 133 1-46 8-103-6z" fill="url(#pencil)" stroke="none" />
        <g className={s.sheet}>
          <path d="M78 117 177 92l46 151-111 21Z" fill="#fffdf5" />
          <path d="M81 125 177 93l45 149-106 20Z" fill="url(#pencil)" />
          <path d="M98 99q58-9 117-12l11 163-115 12Z" fill="#edd7b4" />
          <path d="m104 109 104-12 9 151-107 9Z" fill="url(#pencil)" strokeWidth="1" />
          <g transform="rotate(6 164 174)">
            <path
              d="m106 94 105 1 25 24-3 135q-66-3-127 1-4-85 0-161Z"
              fill="#fffdf6"
              strokeWidth="2.5"
            />
            <path d="m211 96-1 23h24M115 242l67-2" strokeWidth="1.5" />
            <path d="m210 119 22 1-2 8Z" stroke="none" fill="url(#pencil)" />
            <path d="m125 113 45-1m-44 7 60-1" strokeWidth="2.8" />
            {[0, 1, 2].map((n) => (
              <g key={n} transform={"translate(0 " + n * 31 + ")"}>
                <path
                  d="m124 139 14-1 1 15-15 1z"
                  fill={n !== 1 ? "#f8e8d3" : "#fffdf6"}
                  strokeWidth="1.5"
                />
                <path d="m154 142 52-1m-52 9 35-1" strokeWidth="1.7" />
                <path
                  className={s.tick}
                  pathLength="1"
                  d={n === 1 ? "m128 143 8 8m0-9-8 10" : "m127 145 5 5 11-16"}
                  stroke={n === 1 ? "#bf552f" : "#588174"}
                  strokeWidth="3.4"
                />
              </g>
            ))}
            <path d="m126 229 17-1m9 0 37-2" strokeWidth="1.6" />
          </g>
        </g>
        <g className={s.message}>
          <path
            d="M31 58q1-13 13-14l57-7q12-1 14 11l3 25q1 11-10 12l-44 5-15 14 1-12-4 1q-11 0-12-11Z"
            fill="#f3dcc0"
          />
          <path d="m42 84 5 5 55-6 12-6-19 3z" fill="url(#dots)" stroke="none" />
          <path d="M47 63q28-5 53-6M49 73l36-4" strokeWidth="2.5" />
          <path
            d="M55 115q-24 15-1 28 9 4 12-4c4-13-35 0-16 34 5 8 13 11 27 13"
            strokeDasharray="4 6"
            strokeWidth="1.7"
          />
          <path d="m69 179 10 8-12 4" strokeWidth="1.9" />
        </g>
        <g className={s.note}>
          <path
            d="M141 52q0-13 12-14l60 1q14 0 14 11l-1 16q0 10-10 10l-8 1 3 12-17-12-42-1q-12-1-11-13Z"
            fill="#fffefa"
          />
          <path d="M155 54q24-1 53 1m-52 9 31-1" />
        </g>
        <path
          d="M426 87c8-21 38-40 49-25 13 18-15 28-19 9-3-17 22-30 35-32"
          strokeWidth="1.9"
          strokeDasharray="5 7"
        />
        <path d="m484 34 11 3-6 11" strokeWidth="2" />
        <path d="M443 159q29 6 34 40m-25-49q28 7 31 32" strokeWidth="1.8" />
        <g className={s.spark} stroke="#c6633c" fill="#d47b55">
          <path d="M293 20q1 17 17 19-16 0-18 17-1-16-16-17 15-2 17-19Z" />
          <path
            d="M266 11v14m-7-7h14m206 194v15m-7-7h14M65 216l2 16m-9-7 16-2"
            fill="none"
            strokeWidth="3"
          />
        </g>
        <g className={s.friend}>
          <image href="/scout.svg" x="176" y="48" width="306" height="225" />
        </g>
        <path
          d="M419 243q13-27 22-26 8 2-1 15 11-12 16-5 4 8-22 18"
          strokeWidth="1.7"
          fill="#9db5a0"
        />
        <path d="m421 244 15-17m-4 14 15-10" strokeWidth="1" />
      </svg>
    </a>
  );
}
