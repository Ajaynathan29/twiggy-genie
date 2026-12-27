import { useId } from "react";

export function Logo() {
  return (
    <span className="logo">
      <Mark />
      Twiggy <b>Genie</b>
    </span>
  );
}
export function Mark() {
  return (
    <svg width="40" height="40" viewBox="0 0 48 48" aria-hidden>
      <path fill="#e85d25" d="M3 24C3 3 43 2 43 24C43 35 33 43 19 40L5 45L8 35Q3 31 3 24" />
      <path d="M13 25Q22 40 33 25" fill="none" stroke="white" strokeLinecap="round" strokeWidth="3" />
      <path
        d="M38 0Q39 9 47 10Q39 11 38 20Q37 11 29 10Q37 9 38 0"
        fill="#ffb231"
        stroke="white"
        strokeWidth="1.5"
      />
    </svg>
  );
}
function Star({ x, y, r = 12 }: { x: number; y: number; r?: number }) {
  return (
    <path
      transform={`translate(${x} ${y}) scale(${r / 10})`}
      fill="#ffad23"
      d="M0-12Q1-1 10 0Q1 1 0 12Q-1 1-10 0Q-1-1 0-12"
    />
  );
}
export function Genie() {
  const id = useId();
  return (
    <svg viewBox="0 0 430 300" className="genie" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0.8" y2="1">
          <stop stopColor="#ff9149" />
          <stop offset=".54" stopColor="#ff6529" />
          <stop offset="1" stopColor="#dc4117" />
        </linearGradient>
      </defs>
      <ellipse cx="214" cy="277" rx="115" ry="10" fill="#bd5c25" opacity=".12" />
      <g fill="none" strokeLinecap="round">
        <path stroke="#f4ae72" strokeWidth="4" d="M168 93c-27-29 29-37 3-73M207 88c-23-20 22-32 7-53" />
        <path stroke="#663324" strokeWidth="8" d="M249 148L337 17M261 151L377 46" />
        <path stroke="#ffb13a" strokeWidth="9" d="M318 45l5-8M350 70l7-6" />
        <path stroke="#ed7335" strokeWidth="5" d="M85 86l-14-15m7 34-23-6M345 190l18-8m-15 22 21 4" />
      </g>
      <Star x={110} y={40} r={16} />
      <Star x={258} y={27} />
      <Star x={375} y={120} r={19} />
      <Star x={56} y={202} r={14} />
      <Star x={97} y={239} r={7} />
      <g transform="translate(35 138) rotate(-25)">
        <path d="M0 0Q43-10 42 33Q10 42 0 0" fill="#589745" />
        <path d="M1 1L42 32" stroke="#367043" strokeWidth="3" />
      </g>
      <ellipse cx="214" cy="152" rx="118" ry="41" fill="#a53217" stroke="#ff9958" strokeWidth="9" />
      <path
        d="M101 149Q78 115 118 115Q120 72 153 103Q187 77 184 148M241 145Q222 92 256 91Q277 66 291 104Q343 83 326 151"
        fill="#4e994a"
      />
      <path
        d="M110 130l41 27m143-45-24 41m46-24-24 26"
        stroke="#a2ce57"
        strokeWidth="7"
        strokeLinecap="round"
      />
      <g fill="#f34327" stroke="#d43518" strokeWidth="3">
        <circle cx="138" cy="136" r="25" />
        <circle cx="295" cy="142" r="23" />
      </g>
      <path
        d="M123 132q3-10 12-11m150 13 5-3"
        stroke="#ffa270"
        strokeWidth="6"
        strokeLinecap="round"
        fill="none"
      />
      <g stroke="#ed8b18" fill="#ffc247" strokeWidth="3">
        <path d="M143 165Q146 107 186 114Q225 77 252 116Q282 126 272 173Z" />
        {Array.from({ length: 6 }, (_, i) => (
          <path
            key={i}
            d={`M${145 + i * 16} 168q-17-63 30-53q37 12 13 58`}
            fill="none"
            stroke="#ffda68"
            strokeWidth="9"
          />
        ))}
      </g>
      <path
        d="M171 141q0-37 37-32t22 44m-32 0q-4-30 24-30t30 36"
        stroke="#e98722"
        fill="none"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path fill="#237143" d="M205 110q-42 2-44-29q39-5 44 29q-6-37 41-41q-8 42-41 41" />
      <path
        fill={`url(#${id})`}
        d="M92 149Q214 185 336 149Q327 262 213 266Q182 267 164 258L113 273Q130 248 129 236Q99 208 92 149"
      />
      <path d="M95 150Q214 185 333 150" stroke="#ffac65" strokeWidth="10" strokeLinecap="round" fill="none" />
      <path d="M118 182q5 18 19 30" stroke="#ffab62" strokeWidth="8" strokeLinecap="round" fill="none" />
      <g fill="#39241c">
        <ellipse cx="176" cy="203" rx="7" ry="10" />
        <ellipse cx="252" cy="203" rx="7" ry="10" />
      </g>
      <path d="M198 217q16 23 32 0" fill="none" stroke="#39241c" strokeWidth="6" strokeLinecap="round" />
      <g fill="#ffb18f">
        <ellipse cx="157" cy="216" rx="11" ry="6" />
        <ellipse cx="272" cy="216" rx="11" ry="6" />
      </g>
      <path d="M326 239q44-16 56-5q-15 35-56 5" fill="#7fad40" />
      <path d="M323 240l46-5" stroke="#408443" strokeWidth="3" />
    </svg>
  );
}

export function Food({ name }: { name: string }) {
  const kind = /pav|burger|sandwich/i.test(name)
    ? "bread"
    : /dosa|roll|wrap|frankie|paratha|naan|roti|taco/i.test(name)
      ? "roll"
      : /dairy|ice cream|sweet|jamun|cake|custard|dessert|lassi|halwa|rasmalai/i.test(name)
        ? "sweet"
        : /puri|vada|idli|momo|dumpling|samosa|chaat/i.test(name)
          ? "snack"
          : /salad|greens|veggie/i.test(name)
            ? "green"
            : /noodle|pasta|chow|maggi/i.test(name)
              ? "noodle"
              : "rice";
  return (
    <svg
      className={"food " + kind}
      viewBox="0 0 100 92"
      role="img"
      aria-label="Representative food illustration"
    >
      <ellipse cx="51" cy="80" rx="34" ry="5" fill="#8b4717" opacity=".14" />
      {kind === "bread" ? (
        <g transform="rotate(-10 50 50)">
          <ellipse cx="50" cy="54" rx="45" ry="28" fill="#559780" />
          <ellipse cx="50" cy="50" rx="45" ry="28" fill="#96c7a1" />
          {[12, 39].map((x) => (
            <g key={x} transform={`translate(${x} 18)`}>
              <rect y="5" width="30" height="34" rx="9" fill="#ffedab" />
              <rect width="30" height="28" rx="10" fill="#b75118" />
              <rect width="30" height="22" rx="10" fill="#eb8528" />
              <path d="M6 9q3-5 11-5" fill="none" stroke="#ffcc72" strokeWidth="4" strokeLinecap="round" />
            </g>
          ))}
          <path d="M41 54q0 23 24 22t24-22" fill="#22685b" />
          <ellipse cx="65" cy="54" rx="24" ry="14" fill="#fff5d6" />
          <ellipse cx="65" cy="55" rx="21" ry="11" fill="#cf4521" />
          <path d="M52 50l8 3m9 4 9-6m-24 9 6-3" stroke="#83b453" strokeWidth="4" />
          <rect x="61" y="47" width="11" height="9" rx="2" fill="#ffdf62" />
        </g>
      ) : kind === "snack" || kind === "roll" ? (
        <g transform="rotate(-12 50 50)">
          <ellipse cx="50" cy="53" rx="45" ry="30" fill="#41825b" />
          <ellipse cx="50" cy="50" rx="45" ry="28" fill="#69a76c" />
          <path
            d="M9 51h82M28 36l13 15-12 15m26-35 13 20-15 18"
            fill="none"
            stroke="#92c880"
            strokeWidth="2"
          />
          {kind === "roll"
            ? [25, 45].map((y) => (
                <g key={y}>
                  <rect x="14" y={y} width="72" height="20" rx="9" fill="#c85e18" />
                  <rect x="14" y={y} width="65" height="16" rx="8" fill="#ffa635" />
                  <path d={`M26 ${y + 4}h39`} stroke="#ffda72" strokeWidth="4" strokeLinecap="round" />
                  <ellipse
                    cx="81"
                    cy={y + 10}
                    rx="6"
                    ry="9"
                    fill="#8e401a"
                    stroke="#ffcc62"
                    strokeWidth="3"
                  />
                </g>
              ))
            : [
                [30, 38],
                [57, 32],
                [48, 58],
                [75, 53],
              ].map(([x, y]) => (
                <g key={x} transform={`translate(${x} ${y})`}>
                  <circle r="15" fill="#bc5e19" />
                  <circle cy="-3" r="14" fill="#ffb532" />
                  <ellipse cy="-7" rx="8" ry="5" fill="#88421d" />
                  <path d="M-6-9l6 3 5-5" stroke="#418b44" strokeWidth="4" fill="none" />
                  <circle cx="4" cy="-6" r="3" fill="#ef4a27" />
                </g>
              ))}
        </g>
      ) : (
        <>
          {kind === "noodle" && (
            <path d="M51 48L83 5M57 51L94 15" stroke="#6e381e" strokeWidth="4" strokeLinecap="round" />
          )}
          <ellipse cx="50" cy="45" rx="40" ry="14" fill="#803f24" />
          {[
            [27, 40],
            [70, 39],
            [49, 28],
            [46, 43],
          ].map(([x, y], i) => (
            <circle
              key={x}
              cx={x}
              cy={y}
              r="16"
              fill={
                kind === "sweet"
                  ? ["#ff9c8e", "#9b5139", "#fff4ce", "#fdb6a9"][i]
                  : kind === "green"
                    ? ["#b1d755", "#509545", "#83bf51", "#5aa456"][i]
                    : ["#ffa626", "#ffc345", "#ffca52", "#ffb734"][i]
              }
            />
          ))}
          {Array.from({ length: 22 }, (_, k) => (
            <rect
              key={k}
              x={22 + ((k * 13) % 55)}
              y={25 + ((k * 7) % 23)}
              width={kind === "noodle" ? 13 : 7}
              height="4"
              rx="2"
              transform={`rotate(${((k % 3) - 1) * 21} 50 36)`}
              fill={["#fff4bd", "#e94b24", "#358044", "#fff4ad"][k % 4]}
            />
          ))}
          <path
            d="M9 44Q50 56 91 44Q85 80 50 80Q15 80 9 44"
            fill={kind === "sweet" ? "#e77580" : kind === "green" ? "#2c8268" : "#e85d25"}
          />
          <path
            d="M11 46Q50 58 89 46M19 58Q50 67 81 58"
            fill="none"
            stroke="#fff1ce"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <path d="M46 25q-19 0-21-16q21-1 21 16q3-21 24-18q-7 18-24 18" fill="#347941" />
        </>
      )}
    </svg>
  );
}

export function Basket() {
  return (
    <svg width="140" viewBox="0 0 160 126" aria-hidden>
      <ellipse cx="80" cy="109" rx="49" ry="6" fill="#f5e9dc" />
      <circle cx="80" cy="61" r="52" fill="#fff4e9" />
      <Star x={20} y={40} r={8} />
      <Star x={136} y={24} r={10} />
      <Star x={145} y={83} r={5} />
      <g
        transform="rotate(-7 80 65)"
        stroke="#ca6026"
        strokeWidth="3.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path d="M39 57l10 43h62l10-43" fill="#ffd6b4" />
        <rect x="33" y="49" width="94" height="11" rx="5" fill="#ffb577" />
        <path d="M51 52l19-29m39 29L90 23M63 71l3 17m14-17v17m17-17-3 17" fill="none" strokeWidth="5" />
      </g>
    </svg>
  );
}
