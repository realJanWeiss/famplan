export default {
  extends: "stylelint-config-standard",
  files: ["src/**/*.css"],
  referenceFiles: ["src/styles.css"],
  rules: {
    // CSS Modules expose camelCase class names as JavaScript properties.
    "selector-class-pattern": null,
    // Composed class names are case-sensitive identifiers, not CSS keywords.
    "value-keyword-case": ["lower", { ignoreProperties: ["composes"] }],
    "property-no-unknown": [true, { ignoreProperties: ["composes"] }],
    "no-unknown-custom-properties": true,
    "declaration-block-no-duplicate-custom-properties": true,
  },
};
