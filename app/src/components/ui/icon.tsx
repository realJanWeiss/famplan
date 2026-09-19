import type { SVGProps } from "react";

const paths = {
  today: "M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1V10Z",
  meals: "M4 3v6a3 3 0 0 0 6 0V3M7 3v18M20 21V3c-4 0-5 5-5 9h5",
  shop: "M3 4h2l3 12h10l3-9H6M9 20h.01M18 20h.01",
  home: "M5 3h14v18H5V3ZM5 10h14M9 6v1M9 14v3",
  plus: "M12 5v14M5 12h14",
  check: "m5 12 4 4L19 6",
  arrow: "M5 12h14m-6-6 6 6-6 6",
  menu: "M4 6h16M4 12h16M4 18h16",
} as const;

export function Icon({ name, ...props }: SVGProps<SVGSVGElement> & { name: keyof typeof paths }) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d={paths[name]} />
    </svg>
  );
}
