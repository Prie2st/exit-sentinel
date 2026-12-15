function Coin({ y, delay }: { y: number; delay: number }) {
  return (
    <g transform={`translate(0 ${y})`}>
      <g className="coin" style={{ animationDelay: delay + "s" }}>
        <path d="M145 0v24a115 48 0 0 0 230 0V0Z" fill="url(#copper)" />
        <path d="M145 0v24a115 48 0 0 0 230 0V0Z" fill="url(#ink)" />
        <ellipse cx="260" rx="115" ry="48" fill="url(#gold)" />
        <ellipse cx="260" rx="102" ry="40" fill="none" stroke="#fff0bc" strokeWidth="2"/>
        <g fill="#9b3107" transform="translate(260 0) scale(1 .49) rotate(-14)">
          <path d="M-41-34H42L28-20H-55ZM-55-7H28L42 7H-41ZM-41 20H42L28 34H-55Z"/>
        </g>
      </g>
    </g>
  );
}

function Holders() {
  return [110,410,260].map((x,i) => (
    <g key={x} transform={`translate(${x} ${i === 2 ? 165 : 190}) scale(${i === 2 ? 1 : .68})`}>
      <g className="bob" style={{animationDelay: -i + "s"}}>
        <path d="M-89 94a89 89 0 0 1 178 0q-89 43-178 0" fill="url(#copper)" />
        <path d="M-89 94a89 89 0 0 1 178 0q-89 43-178 0" fill="url(#ink)" />
        <circle cy="-61" r="53" fill="url(#sphere)"/>
      </g>
    </g>
  ));
}

function Liquidity() {
  return <>
    {[0,1,2].map(n => <ellipse key={n} className="ripple" style={{animationDelay: -n + "s"}}
      cx="260" cy="258" rx="178" ry="43" fill="none" stroke="#fc651e" strokeWidth="3" />)}
    <g className="bob">
      <path id="drop" d="M260 39C244 85 182 120 182 167a78 78 0 0 0 156 0c0-47-62-82-78-128" fill="url(#sphere)" />
      <path d="M208 170q0-19 22-46" stroke="#ffedba" strokeWidth="10" strokeLinecap="round" fill="none"/>
    </g>
  </>;
}

function Supply() {
  return <g transform="translate(260 168) scale(1 .7)">
    <circle r="114" cy="38" fill="none" stroke="url(#copper)" strokeWidth="77"/>
    <circle r="114" cy="38" fill="none" stroke="url(#ink)" strokeWidth="77"/>
    <circle r="114" fill="none" stroke="#ffcd91" strokeWidth="77"/>
    <circle className="share" r="114" fill="none" stroke="#ff641a" strokeWidth="77"
      pathLength="100" strokeDasharray="64 36" transform="rotate(-90)" />
    <circle r="114" fill="none" stroke="url(#ink)" strokeWidth="77"/>
  </g>;
}

function Pressure() {
  return [185,142,157,94,58].map((height, i) =>
    <g key={height} transform={`translate(${118 + i * 71} 267)`}>
      <g className="bar" style={{animationDelay: -i * .38 + "s"}}>
        <path d={`M-28 0V-${height}l28 13v${height}Z`} fill="#ff8736"/>
        <path d={`M28 0V-${height}l-28 13v${height}Z`} fill="#b93800"/>
        <path d={`M28 0V-${height}l-28 13v${height}Z`} fill="url(#ink)"/>
        <path d={`M-28 -${height}l28-13 28 13-28 13Z`} fill="#ffca88" />
      </g>
    </g>);
}

function Lock() {
  return <g>
    <g className="shackle">
      <path d="M200 174V116a60 60 0 1 1 120 0v20" fill="none" stroke="url(#copper)" strokeWidth="29"/>
    </g>
    <rect x="153" y="152" width="214" height="136" rx="23" fill="url(#copper)"/>
    <rect x="153" y="152" width="214" height="136" rx="23" fill="url(#ink)"/>
    <rect x="153" y="152" width="192" height="126" rx="23" fill="url(#gold)"/>
    <path d="M241 220a18 18 0 1 1 16 0l5 24h-26Z" fill="#812805"/>
  </g>;
}

export function SignalArt({ index }: { index: number }) {
  return (
    <div className="signal-art" aria-hidden>
      <svg viewBox="0 0 520 340" fill="none">
        <defs>
          <linearGradient id="gold" x2=".75" y2="1">
            <stop stopColor="#ffebbb"/><stop offset=".5" stopColor="#ffb054"/><stop offset="1" stopColor="#ff6819"/>
          </linearGradient>
          <linearGradient id="copper">
            <stop stopColor="#c73b00"/><stop offset=".26" stopColor="#ff9740"/><stop offset=".55" stopColor="#ff6013"/><stop offset="1" stopColor="#992100"/>
          </linearGradient>
          <radialGradient id="sphere" cx=".29" cy=".32" r=".74">
            <stop stopColor="#ffe2a9"/><stop offset=".65" stopColor="#ff711b"/><stop offset="1" stopColor="#b33000"/>
          </radialGradient>
          <pattern id="ink" width="4" height="4" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="1" fill="#551903" opacity=".55"/>
          </pattern>
        </defs>
        <ellipse cx="260" cy="289" rx="125" ry="14" fill="url(#ink)" opacity=".38"/>
        {index === 0 && [231,188,145,102].map((y,i) => <Coin key={y} y={y} delay={-i * .31}/>)}
        {index === 1 && <Holders />}
        {index === 2 && <Liquidity />}
        {index === 3 && <Supply />}
        {index === 4 && <Pressure />}
        {index === 5 && <Lock />}
      </svg>
    </div>
  );
}
