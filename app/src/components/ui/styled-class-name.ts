/** Preserve Base UI's state-dependent className API when adding shared styles. */
export function styledClassName<State>(
  baseClassName: string,
  className: string | ((state: State) => string | undefined) | undefined,
) {
  const combine = (value: string | undefined) => [baseClassName, value].filter(Boolean).join(" ");
  return typeof className === "function"
    ? (state: State) => combine(className(state))
    : combine(className);
}
