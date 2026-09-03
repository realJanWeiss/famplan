import { Link } from "@tanstack/react-router";
import { Kicker } from "../ui/text";
import { PageHeader } from "./app-shell";
import styles from "./feature-placeholder.module.css";

type FeaturePlaceholderProps = {
  eyebrow: string;
  title: string;
  description: string;
  icon: string;
  relatedRoute: "/app" | "/app/products";
  relatedLabel: string;
};

export function featurePlaceholderRoute(props: FeaturePlaceholderProps) {
  return { component: () => <FeaturePlaceholder {...props} /> };
}

export function FeaturePlaceholder({
  eyebrow,
  title,
  description,
  icon,
  relatedRoute,
  relatedLabel,
}: FeaturePlaceholderProps) {
  return (
    <>
      <PageHeader eyebrow={eyebrow} title={title} description={description} />
      <section className={styles.placeholder} aria-labelledby="feature-placeholder-title">
        <div className={styles.icon} aria-hidden="true">
          {icon}
        </div>
        <div>
          <Kicker>Coming next</Kicker>
          <h2 className={styles.title} id="feature-placeholder-title">
            This space is ready for your household.
          </h2>
          <p className={styles.description}>
            The navigation is in place now, so this feature can grow into its own focused workspace
            without changing how the rest of Famplan fits together.
          </p>
          <Link className={styles.link} to={relatedRoute}>
            {relatedLabel} <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>
    </>
  );
}
