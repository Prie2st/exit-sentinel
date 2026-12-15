export function Arrow({ down = false }: { down?: boolean }) {
  return (
    <svg aria-hidden width="15" height="15" viewBox="0 0 16 16"
      className="inline-block shrink-0 align-[-2px]" fill="none">
      <path d={down ? "M8 2v12m-5-5 5 5 5-5" : "M3 13 13 3M4 3h9v9"}
        stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
