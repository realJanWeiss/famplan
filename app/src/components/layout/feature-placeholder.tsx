import { Link } from "@tanstack/react-router";
import { PageHeader } from "./app-shell";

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
      <section className="feature-placeholder" aria-labelledby="feature-placeholder-title">
        <div className="feature-placeholder__icon" aria-hidden="true">
          {icon}
        </div>
        <div>
          <p className="card-kicker">Coming next</p>
          <h2 id="feature-placeholder-title">This space is ready for your household.</h2>
          <p>
            The navigation is in place now, so this feature can grow into its own focused workspace
            without changing how the rest of Famplan fits together.
          </p>
          <Link className="feature-placeholder__link" to={relatedRoute}>
            {relatedLabel} <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>
    </>
  );
}
