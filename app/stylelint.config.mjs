export default {
  extends: "stylelint-config-recommended",
  files: ["src/**/*.css"],
  referenceFiles: ["src/styles.css"],
  rules: {
    "no-unknown-custom-properties": true,
    "declaration-block-no-duplicate-custom-properties": true,
  },
};
