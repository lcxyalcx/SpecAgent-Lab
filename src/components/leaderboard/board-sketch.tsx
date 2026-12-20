import styles from "./leaderboard.module.css";

export function BoardSketch() {
  return (
    <svg
      className={styles.sketch}
      viewBox="0 0 288 118"
      fill="none"
      stroke="#3c3730"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      aria-hidden
    >
      <defs>
        <pattern
          id="board-pencil"
          width="4"
          height="5"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(35)"
        >
          <path d="M1 0v5" strokeWidth=".8" />
        </pattern>
      </defs>
      <path d="M12 100q86 2 163 0l92 1m-207 4 61-1m119 1h20m-225-10-14 1" strokeWidth="1.3" />
      <path d="m28 100 72 2 38-3-75-3Z" fill="url(#board-pencil)" stroke="none" />
      <g className={styles.podium}>
        <path d="m41 98 1-37 34 1 1 36z" fill="#a4bfb1" />
        <path d="m77 99-1-63 38-2 1 65z" fill="#e18c66" />
        <path d="m114 98 1-27 36 1-1 27z" fill="#b2c3d9" />
        <path
          d="m42 96 5-31 2 31zM78 97l4-58 2 58zm39 0 3-22 4 22Z"
          fill="url(#board-pencil)"
          stroke="none"
        />
        <path
          d="m85 58 7-1 3-7 3 7 7 .5-5.5 5 2 7L95 66l-6 4 1-7z"
          fill="#fff1cd"
          strokeWidth="1.6"
        />
      </g>
      <path
        className={styles.flourish}
        d="M8 79c-8-39 29-23 19-11-14 8-19-22 12-31l12-4m-7-5 9 4-5 10"
        strokeDasharray="3 4"
        strokeWidth="1.5"
      />
      <path
        d="M94 21 92 7m-9 17-7-10m30 9 7-11m142 12q9-4 12-9m-10 16 14-2"
        stroke="#b84e29"
        strokeWidth="2.4"
      />
      <g className={styles.inspector}>
        <image href="/scout.svg" x="117" y="-7" width="166" height="123" />
      </g>
      <path
        d="M150 19q0 10 9 10-9 0-10 10 0-10-9-10 9 0 10-10ZM278 65v12m-6-6 12 1"
        fill="#d57d54"
        stroke="#c35b34"
        strokeWidth="1.6"
      />
    </svg>
  );
}
