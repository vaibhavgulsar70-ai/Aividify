/** Only paths on this site, so a crafted link cannot send someone elsewhere after sign-in. */
export function safeNext(value: unknown) {
  const next = typeof value === "string" ? value : "";
  if (!/^\/(?![/\\])/.test(next) || /[\\\s]/.test(next)) return "/dashboard";
  return next;
}
