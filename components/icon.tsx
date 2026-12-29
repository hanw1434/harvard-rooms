// Shared outline icons. The surrounding control always supplies the text alternative.
const paths = {
  library: "M2 8 12 3l10 5v1H2z M5 12v6m4.7-6v6m4.6-6v6M19 12v6M2 21h20",
  spark: "M10 4c0 6-2 9-8 9 6 0 8 2 8 9 0-7 2-9 8-9-6 0-8-3-8-9ZM19 2v6m-3-3h6",
  time: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2",
  people:
    "M15 20v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0ZM16 4a3.5 3.5 0 0 1 0 6.5M18 13a5 5 0 0 1 4 5v2",
  calendar: "M3 6q0-2 2-2h14q2 0 2 2v13q0 2-2 2H5q-2 0-2-2ZM3 10h18M7 2v4m10-4v4",
  map: "m2 5 7-3 6 3 7-3v17l-7 3-6-3-7 3ZM9 2v17m6-14v17",
  pin: "M20 10q0 5-8 12Q4 15 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  link: "M10 14a5 5 0 0 0 7 0l3-3a5 5 0 1 0-7-7l-2 2M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 1 0 7 7l2-2",
  next: "m9 5 7 7-7 7",
  external: "M6 18 18 6M7 6h11v11",
  filters: "M4 7h5m4 0h7M4 17h9m4 0h3M13 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm4 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z",
  center: "M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM12 1v6m0 10v6M1 12h6m10 0h6",
};

export function Icon({ name, className = "size-4" }: { name: keyof typeof paths; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
