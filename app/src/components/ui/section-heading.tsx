import type { ReactNode } from "react";
import { Kicker } from "./text";
import styles from "./section-heading.module.css";

type HeadingLevel = "h2" | "h3" | "h4";

type SectionHeadingProps = {
  eyebrow: string;
  title: ReactNode;
  titleId?: string;
  titleAs?: HeadingLevel;
  aside?: ReactNode;
  compact?: boolean;
  className?: string;
};

const headingClassNames: Record<HeadingLevel, string> = {
  h2: styles.headingH2,
  h3: styles.headingH3,
  h4: styles.headingH4,
};

export function SectionHeading({
  eyebrow,
  title,
  titleId,
  titleAs = "h2",
  aside,
  compact = false,
  className,
}: SectionHeadingProps) {
  const Heading = titleAs;

  return (
    <div className={[styles.root, compact && styles.compact, className].filter(Boolean).join(" ")}>
      <div>
        <Kicker>{eyebrow}</Kicker>
        <Heading className={[styles.heading, headingClassNames[titleAs]].join(" ")} id={titleId}>
          {title}
        </Heading>
      </div>
      {aside && <span className={styles.aside}>{aside}</span>}
    </div>
  );
}
